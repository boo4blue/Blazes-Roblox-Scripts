// Loading screen, rotate-your-phone overlay and fullscreen / landscape lock on first tap.
import { el } from './dom';

export class Overlays {
  private loading: HTMLElement;
  private bar: HTMLElement;
  private status: HTMLElement;
  private rotate: HTMLElement;

  constructor(parent: HTMLElement) {
    this.loading = el('div', 'overlay show', parent);
    el('h1', '', this.loading, 'Tree Evolution');
    this.status = el('p', '', this.loading, 'Growing the forest...');
    this.bar = el('div', '', el('div', 'bar', this.loading));

    this.rotate = el('div', 'overlay', parent);
    this.rotate.innerHTML =
      '<svg class="rotate-phone" viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round">' +
      '<rect x="14" y="4" width="20" height="40" rx="4"/><line x1="21" y1="38" x2="27" y2="38"/></svg>';
    el('h1', '', this.rotate, 'Turn your phone sideways');
    el('p', '', this.rotate, 'Tree Evolution plays in landscape.');
    window.addEventListener('resize', () => this.updateRotate());
    this.updateRotate();
  }

  progress(fraction: number, text?: string): void {
    this.bar.style.width = `${Math.round(Math.min(Math.max(fraction, 0), 1) * 100)}%`;
    if (text) this.status.textContent = text;
  }

  error(message: string): void {
    this.status.textContent = message;
    this.status.className = 'err';
  }

  /** The loading / start screen (the main menu adds its role buttons here). */
  get element(): HTMLElement {
    return this.loading;
  }

  /** Waits for a tap ("Tap to start"): browsers only allow fullscreen from a user gesture. Returns a function that
   *  starts at once (a main-menu button's own tap). */
  ready(onStart: () => void): () => void {
    this.progress(1, 'Ready');
    const prompt = el('p', 'big', this.loading, 'Tap to start');
    let started = false;
    const start = () => {
      if (started) return;
      started = true;
      this.loading.removeEventListener('pointerup', start);
      prompt.remove();
      this.loading.classList.remove('show');
      requestLandscapeFullscreen();
      onStart();
    };
    this.loading.addEventListener('pointerup', start);
    return start;
  }

  private updateRotate(): void {
    this.rotate.classList.toggle('show', window.innerHeight > window.innerWidth);
  }
}

function requestLandscapeFullscreen(): void {
  const doc = document.documentElement as HTMLElement & { webkitRequestFullscreen?: () => void };
  const lock = () => {
    const o = screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> };
    o?.lock?.('landscape').catch(() => {});
  };
  try {
    if (doc.requestFullscreen) doc.requestFullscreen({ navigationUI: 'hide' }).then(lock, () => {});
    else doc.webkitRequestFullscreen?.();
  } catch {
    /* not supported (e.g. iPhone Safari): the game still runs in the browser window */
  }
}
