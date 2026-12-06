// Port of Core/LookMath.cpp: resolution-independent drag -> degrees, angle helpers, smoothing.

export interface LookParams {
  degreesPerScreenHeight: number; // dragging one full screen height turns this many degrees
  sensitivity: number;
  invertY: boolean;
}

/** Swipe right = look right, swipe up = look up (unless inverted). Returns [yawDeg, pitchDeg]. */
export function dragToLookDegrees(dx: number, dy: number, viewportHeight: number, p: LookParams): [number, number] {
  if (viewportHeight <= 1) return [0, 0];
  const scale = (p.degreesPerScreenHeight * p.sensitivity) / viewportHeight;
  // Screen Y grows downward: moving the finger up (negative dy) looks up (positive pitch).
  return [dx * scale, -dy * scale * (p.invertY ? -1 : 1)];
}

/** Wraps to (-180, 180]. */
export function normalizeAngleDeg(deg: number): number {
  let a = deg % 360;
  if (a <= -180) a += 360;
  else if (a > 180) a -= 360;
  return a;
}

export function angleDeltaDeg(from: number, to: number): number {
  return normalizeAngleDeg(to - from);
}

/** Frame-rate independent exponential smoothing factor for a time constant (seconds). */
export function smoothingAlpha(dt: number, timeConstant: number): number {
  if (timeConstant <= 0) return 1;
  return 1 - Math.exp(-Math.max(dt, 0) / timeConstant);
}
