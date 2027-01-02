// HUD root (port of UTreeHUDWidget): scales the HTML overlay so the short side is 1080 UI units,
// lays out the resource column, top buttons and toast with the shared HudLayout rules, and floats
// the interaction panel beside the selected object.
import * as THREE from 'three';
import { computeHudLayout, HudMetrics, interactionPanelHeight, placeFloatingPanel, type HudLayout } from '../core/hudLayout';
import { Ui } from '../config/webTuning';
import { el, onTap } from './dom';
import { createIcon } from './icons';

const PANEL_OPEN_SCALE = 0.94; // the panel grows from this scale when opening

export class HudRoot {
  readonly element: HTMLElement;
  readonly topButtons: HTMLElement;
  readonly xrayButton: HTMLButtonElement;
  readonly viewButton: HTMLButtonElement;
  readonly settingsButton: HTMLButtonElement;
  scale = 1;
  widthUnits = 1;
  heightUnits = Ui.unitsShortSide;
  layout!: HudLayout;
  private probe: HTMLElement;

  constructor(parent: HTMLElement, onView: () => void, onSettings: () => void, onXray: () => void) {
    this.element = el('div', '', parent);
    this.element.id = 'hud';
    this.probe = el('div', '', parent);
    this.probe.id = 'safe-probe';
    this.topButtons = el('div', '', this.element);
    this.topButtons.style.position = 'absolute';
    this.topButtons.style.display = 'flex';
    this.topButtons.style.gap = `${HudMetrics.gap}px`;
    const make = (icon: 'View' | 'Settings', label: string, handler: () => void) => {
      const b = el('button', 'round', this.topButtons);
      b.style.width = b.style.height = `${HudMetrics.topButtonSize}px`;
      b.setAttribute('aria-label', label);
      b.appendChild(createIcon(icon, 52));
      onTap(b, handler);
      return b;
    };
    // X-ray (connected underground phase 4): no line icon for it in the shared set, so a word.
    this.xrayButton = el('button', 'round xray', this.topButtons);
    this.xrayButton.style.width = this.xrayButton.style.height = `${HudMetrics.topButtonSize}px`;
    this.xrayButton.setAttribute('aria-label', 'X-ray: see the dug spaces through the ground');
    this.xrayButton.setAttribute('aria-pressed', 'false');
    this.xrayButton.textContent = 'X-ray';
    onTap(this.xrayButton, onXray);
    this.viewButton = make('View', 'Toggle canopy view', onView);
    this.settingsButton = make('Settings', 'Settings', onSettings);
  }

  /** Call on resize: scale and static layout. */
  resize(viewW: number, viewH: number): void {
    this.scale = Math.min(viewW, viewH) / Ui.unitsShortSide;
    this.widthUnits = viewW / this.scale;
    this.heightUnits = viewH / this.scale;
    const e = this.element;
    e.style.width = `${this.widthUnits}px`;
    e.style.height = `${this.heightUnits}px`;
    e.style.transform = `scale(${this.scale})`;
    const cs = getComputedStyle(this.probe);
    const inset = (v: string) => (parseFloat(v) || 0) / this.scale;
    this.layout = computeHudLayout(this.widthUnits, this.heightUnits, {
      left: inset(cs.paddingLeft),
      top: inset(cs.paddingTop),
      right: inset(cs.paddingRight),
      bottom: inset(cs.paddingBottom),
    });
  }

  placeStatic(resourcePanel: HTMLElement, toast: { place(cx: number, top: number, maxW: number): void }): void {
    const L = this.layout;
    resourcePanel.style.left = `${L.resourcePanel.x}px`;
    resourcePanel.style.top = `${L.resourcePanel.y}px`;
    resourcePanel.style.width = `${L.resourcePanel.w}px`;
    this.topButtons.style.left = `${L.topButtons.x}px`;
    this.topButtons.style.top = `${L.topButtons.y}px`;
    // Like the Unreal toast (auto-sized), it may grow past toastMaxWidth into the free top band.
    const free = L.topButtons.x - HudMetrics.gap - (L.resourcePanel.x + L.resourcePanel.w + HudMetrics.gap);
    toast.place(L.toast.x + L.toast.w * 0.5, L.toast.y, Math.max(free, L.toast.w));
  }

  /**
   * Floats the panel next to the object (right side preferred), clamped to the free HUD area.
   * openAlpha 0..1 drives the open animation (real time).
   */
  placePanel(panel: HTMLElement, actionCount: number, camera: THREE.PerspectiveCamera, focus: THREE.Vector3, selectRadius: number, openAlpha: number): void {
    const L = this.layout;
    let ax = L.panelArea.x;
    let ay = L.panelArea.y + L.panelArea.h * 0.5;
    let gap: number = HudMetrics.panelAnchorGap;
    const p = focus.clone().project(camera);
    if (p.z < 1) {
      ax = (p.x * 0.5 + 0.5) * this.widthUnits;
      ay = (-p.y * 0.5 + 0.5) * this.heightUnits;
      // Measure the gap from the object's on-screen edge, not its centre.
      const rightDir = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0);
      const edge = focus.clone().addScaledVector(rightDir, selectRadius).project(camera);
      const ex = (edge.x * 0.5 + 0.5) * this.widthUnits;
      gap += Math.min(Math.abs(ex - ax), Ui.maxAnchorEdgeOffset);
    }
    // A card with more buttons than fit (a friendly creature) scrolls instead of running off the screen.
    panel.style.maxHeight = `${L.panelArea.h}px`;
    const w = panel.offsetWidth || HudMetrics.panelWidth;
    const h = Math.min(panel.offsetHeight || interactionPanelHeight(actionCount), L.panelArea.h);
    const r = placeFloatingPanel(ax, ay, w, h, L.panelArea, gap);
    const eased = 1 - Math.pow(1 - openAlpha, 2);
    panel.style.left = `${r.x}px`;
    panel.style.top = `${r.y}px`;
    panel.style.opacity = String(eased);
    panel.style.transform = `scale(${PANEL_OPEN_SCALE + (1 - PANEL_OPEN_SCALE) * eased})`;
  }
}
