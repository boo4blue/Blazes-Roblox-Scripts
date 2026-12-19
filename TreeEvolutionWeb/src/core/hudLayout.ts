// Port of Core/HudLayout.cpp. UI units: the short side of the screen is always 1080 units, so on
// a landscape phone only the width changes with the aspect ratio.

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface SafeInsets {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export const UI_UNITS_SHORT_SIDE = 1080;

export const HudMetrics = {
  margin: 28,
  gap: 16,
  resourcePanelWidth: 400,
  resourceRowHeight: 66,
  resourcePanelPadding: 18,
  topButtonSize: 116,
  topButtonCount: 3, // X-ray, View, Settings (web: X-ray added by connected underground phase 4)
  toastHeight: 92,
  toastMaxWidth: 760,
  panelWidth: 860,
  panelPadding: 28,
  panelHeaderHeight: 112,
  panelBodyHeight: 104,
  panelSectionGap: 14,
  actionCellHeight: 132,
  actionCellGap: 12,
  actionColumns: 2,
  panelAnchorGap: 48,
  closeButtonSize: 104,
} as const;

export interface HudLayout {
  safe: Rect;
  resourcePanel: Rect;
  topButtons: Rect;
  toast: Rect;
  panelArea: Rect;
}

export const right = (r: Rect) => r.x + r.w;
export const bottom = (r: Rect) => r.y + r.h;

export function intersects(a: Rect, b: Rect): boolean {
  return a.x < right(b) && b.x < right(a) && a.y < bottom(b) && b.y < bottom(a);
}

export function contains(outer: Rect, inner: Rect, eps = 0.01): boolean {
  return inner.x >= outer.x - eps && inner.y >= outer.y - eps && right(inner) <= right(outer) + eps && bottom(inner) <= bottom(outer) + eps;
}

export function computeHudLayout(viewportW: number, viewportH: number, insets: SafeInsets): HudLayout {
  const m = HudMetrics;
  const safe: Rect = {
    x: insets.left,
    y: insets.top,
    w: Math.max(viewportW - insets.left - insets.right, 0),
    h: Math.max(viewportH - insets.top - insets.bottom, 0),
  };
  const resourceH = m.resourcePanelPadding * 2 + m.resourceRowHeight * 4;
  const resourcePanel: Rect = { x: safe.x + m.margin, y: safe.y + m.margin, w: m.resourcePanelWidth, h: resourceH };
  const buttonsW = m.topButtonSize * m.topButtonCount + m.gap * (m.topButtonCount - 1);
  const topButtons: Rect = { x: right(safe) - m.margin - buttonsW, y: safe.y + m.margin, w: buttonsW, h: m.topButtonSize };
  const toastLeft = right(resourcePanel) + m.gap;
  const toastRight = topButtons.x - m.gap;
  const toastW = Math.min(m.toastMaxWidth, Math.max(toastRight - toastLeft, 0));
  const toastCenter = (toastLeft + toastRight) * 0.5;
  const toast: Rect = { x: toastCenter - toastW * 0.5, y: safe.y + m.margin, w: toastW, h: m.toastHeight };
  // The panel stays right of the resource column and below the top band.
  const panelTop = safe.y + m.margin + Math.max(m.topButtonSize, m.toastHeight) + m.gap;
  const panelLeft = right(resourcePanel) + m.gap;
  const panelArea: Rect = {
    x: panelLeft,
    y: panelTop,
    w: Math.max(right(safe) - m.margin - panelLeft, 0),
    h: Math.max(bottom(safe) - m.margin - panelTop, 0),
  };
  return { safe, resourcePanel, topButtons, toast, panelArea };
}

export function interactionPanelHeight(actionCount: number): number {
  const m = HudMetrics;
  const rows = actionCount <= 0 ? 0 : Math.ceil(actionCount / m.actionColumns);
  const grid = rows > 0 ? rows * m.actionCellHeight + (rows - 1) * m.actionCellGap : 0;
  return m.panelPadding * 2 + m.panelHeaderHeight + m.panelSectionGap + m.panelBodyHeight + m.panelSectionGap + grid;
}

/** Prefers the right side of the anchor, then the left, then clamps inside allowed. */
export function placeFloatingPanel(anchorX: number, anchorY: number, w: number, h: number, allowed: Rect, gap: number): Rect {
  const rightX = anchorX + gap;
  const leftX = anchorX - gap - w;
  let x: number;
  if (rightX + w <= right(allowed)) x = Math.max(rightX, allowed.x);
  else if (leftX >= allowed.x) x = Math.min(leftX, right(allowed) - w);
  else x = right(allowed) - anchorX >= anchorX - allowed.x ? rightX : leftX;
  let y = anchorY - h * 0.5;
  x = Math.max(allowed.x, Math.min(x, right(allowed) - w));
  y = Math.max(allowed.y, Math.min(y, bottom(allowed) - h));
  return { x, y, w, h };
}
