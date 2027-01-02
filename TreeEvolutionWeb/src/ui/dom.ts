// Tiny DOM helpers for the HUD.
export function el<K extends keyof HTMLElementTagNameMap>(tag: K, className = '', parent?: HTMLElement, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (className) e.className = className;
  if (text !== undefined) e.textContent = text;
  parent?.appendChild(e);
  return e;
}

/** Fires on release like a native button, but reacts instantly on touch (no 300 ms delay) and
 *  shows a pressed state. The 3D canvas never sees these touches. */
export function onTap(target: HTMLElement, handler: () => void): void {
  target.classList.add('hit');
  target.addEventListener('pointerdown', (e) => {
    e.stopPropagation();
    target.classList.add('pressed');
  });
  const clear = () => target.classList.remove('pressed');
  target.addEventListener('pointerleave', clear);
  target.addEventListener('pointercancel', clear);
  target.addEventListener('pointerup', (e) => {
    e.stopPropagation();
    if (!target.classList.contains('pressed')) return;
    clear();
    handler();
  });
}

export function setText(e: HTMLElement, text: string): void {
  if (e.textContent !== text) e.textContent = text;
}
