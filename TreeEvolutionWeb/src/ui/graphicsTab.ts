// Settings → Graphics tab (user 2026-12-20): presets Low / Medium / High / Ultra / Custom on top, then a slider or
// toggle for every graphics setting with its number beside it. Any change makes the mode Custom (unless it lands on
// a preset again); a preset button sets every value. World detail (Low / Medium / High build) restarts the game; the
// rest applies at once. Values and presets: config/graphicsSettings.ts.
import {
  GRAPHICS_MODES,
  GRAPHICS_PRESETS,
  GraphicsLimits as L,
  graphicsMode,
  type GraphicsPreset,
  type GraphicsSettings,
} from '../config/graphicsSettings';
import type { QualityLevel } from '../config/webTuning';
import { el, onTap } from './dom';

type Key = keyof GraphicsSettings;
type Range = { min: number; max: number; step: number };

const pct = (v: number) => `${Math.round(v * 100)}%`;

export class GraphicsTab {
  private g: GraphicsSettings;
  private modeBtns: HTMLButtonElement[] = [];
  private baseBtns: HTMLButtonElement[] = [];
  private refreshers: (() => void)[] = [];
  private baseNote: HTMLElement;
  private savedBase: QualityLevel;

  /** onChange gets the whole new settings after every change. */
  constructor(body: HTMLElement, initial: GraphicsSettings, private onChange: (g: GraphicsSettings) => void) {
    this.g = { ...initial };
    this.savedBase = initial.base;
    body.id = 'settings-graphics';

    const modeRow = el('div', 's-row', body);
    el('div', 's-label', modeRow, 'Preset');
    const seg = el('div', 'seg', modeRow);
    seg.id = 'gfx-mode';
    for (const [m, label] of GRAPHICS_MODES) {
      const b = el('button', '', seg, label);
      b.dataset.mode = m;
      if (m !== 'custom') onTap(b, () => this.set({ ...GRAPHICS_PRESETS[m as GraphicsPreset] }));
      this.modeBtns.push(b);
    }

    this.heading(body, 'Screen');
    const baseRow = el('div', 's-row', body);
    const baseLabel = el('div', 's-label', baseRow);
    el('div', '', baseLabel, 'World detail');
    this.baseNote = el('div', 's-note', baseLabel, 'Edge smoothing, view distance · restarts');
    const bseg = el('div', 'seg', baseRow);
    bseg.id = 'gfx-base';
    for (const [q, label] of [['low', 'Low'], ['medium', 'Med'], ['high', 'High']] as [QualityLevel, string][]) {
      const b = el('button', '', bseg, label);
      b.dataset.q = q;
      onTap(b, () => this.change('base', q));
      this.baseBtns.push(b);
    }
    this.slider(body, 'resolution', 'Resolution', 'Pixels per screen point · lower is faster', L.resolution, (v) => `${v.toFixed(2)}x`);
    const caps = L.fpsCaps;
    this.slider(body, 'fpsCap', 'Frame rate limit', 'Lower saves battery', { min: 0, max: caps.length - 1, step: 1 }, (i) => (caps[i] === 0 ? 'Max' : `${caps[i]}`), {
      toSlider: (v) => Math.max(0, (caps as readonly number[]).indexOf(v)),
      fromSlider: (i) => caps[i],
    }, 'gfx-fps');
    this.slider(body, 'viewDistance', 'View distance', 'How far the land and fog reach · shorter is faster', L.viewDistance, pct, undefined, 'gfx-view');
    this.toggle(body, 'autoQuality', 'Auto quality', 'Lowers settings when the game slows down');

    this.heading(body, 'Shadows');
    this.toggle(body, 'shadows', 'Shadows', 'Off is faster');
    const sizes = L.shadowSizes;
    this.slider(body, 'shadowSize', 'Shadow detail', 'Sharper shadow edges', { min: 0, max: sizes.length - 1, step: 1 }, (i) => `${sizes[i]}`, {
      toSlider: (v) => Math.max(0, (sizes as readonly number[]).indexOf(v)),
      fromSlider: (i) => sizes[i],
    });
    this.toggle(body, 'leafShadows', 'Leaf-shaped shadows', 'Off: leaf cards cast square shadows');

    this.heading(body, 'Effects');
    this.toggle(body, 'postFx', 'Screen effects', 'Bloom and everything below · off is fastest', 'settings-postfx');
    this.slider(body, 'bloomStrength', 'Bloom', 'Glow around bright things', L.bloomStrength, pct);
    this.toggle(body, 'colorGrade', 'Colour grade', 'Soft, painted colours');
    this.toggle(body, 'ambientOcclusion', 'Ambient occlusion', 'Soft contact shadows');
    this.toggle(body, 'godRays', 'God rays', 'Light shafts from the sun');
    this.toggle(body, 'depthOfField', 'Depth of field', 'Blurs the far distance');
    this.slider(body, 'dofStrength', 'Depth of field strength', 'How soft the distance gets', L.dofStrength, pct);

    this.heading(body, 'Nature');
    this.slider(body, 'grass', 'Grass density', 'Fewer blades is faster', L.grass, pct, undefined, 'settings-grass');
    this.toggle(body, 'leafBlur', 'Leaf blur', 'Softens the leaf pictures');
    this.slider(body, 'leafBlurAmount', 'Leaf blur amount', 'From 1% (crisp) to 100% (very soft)', L.leafBlurAmount, pct, undefined, 'gfx-leafblur');
    this.slider(body, 'flowers', 'Flowers & plants', 'Ground flowers and small plants · fewer is faster', L.flowers, pct, undefined, 'gfx-flowers');
    this.slider(body, 'effects', 'Effect particles', 'Sparks, dust and bursts from actions · 25% keeps the effects readable', L.effects, pct, undefined, 'gfx-effects');
    this.slider(body, 'glowMotes', 'Fireflies & glow', 'Fireflies and glowing motes in the areas · fewer is faster', L.glowMotes, pct, undefined, 'gfx-glow');
    this.slider(body, 'leafFall', 'Falling leaves', 'Leaves, petals and spores in the wild areas · 0% is none', L.leafFall, pct, undefined, 'gfx-leaffall');

    this.heading(body, 'Sky');
    this.slider(body, 'clouds', 'Clouds', '0% is a clear sky', L.clouds, pct, undefined, 'gfx-clouds');
    this.toggle(body, 'areaMist', 'Area mist', 'Thick mist in misty places like Mistveil Ridge', 'gfx-mist');
    this.refresh();
  }

  /** Shows these settings (the panel opening). */
  show(g: GraphicsSettings): void {
    this.g = { ...g };
    this.refresh();
  }

  private heading(body: HTMLElement, text: string): void {
    el('div', 'gfx-head', body, text);
  }

  private change<K extends Key>(k: K, v: GraphicsSettings[K]): void {
    this.set({ ...this.g, [k]: v });
  }

  private set(g: GraphicsSettings): void {
    this.g = g;
    this.refresh();
    this.onChange({ ...g });
  }

  private refresh(): void {
    const mode = graphicsMode(this.g);
    for (const b of this.modeBtns) b.classList.toggle('on', b.dataset.mode === mode);
    for (const b of this.baseBtns) b.classList.toggle('on', b.dataset.q === this.g.base);
    this.baseNote.textContent = this.g.base === this.savedBase ? 'Edge smoothing, view distance · restarts' : 'Restarting…';
    for (const r of this.refreshers) r();
  }

  private toggle(body: HTMLElement, k: Key, label: string, note: string, id?: string): void {
    const row = el('div', 's-row', body);
    const lab = el('div', 's-label', row);
    el('div', '', lab, label);
    el('div', 's-note', lab, note);
    const t = el('button', 'toggle', row);
    t.dataset.key = k;
    if (id) t.id = id;
    t.setAttribute('aria-label', label);
    onTap(t, () => this.change(k, !this.g[k] as never));
    this.refreshers.push(() => t.classList.toggle('on', !!this.g[k]));
  }

  private slider(
    body: HTMLElement,
    k: Key,
    label: string,
    note: string,
    r: Range,
    fmt: (v: number) => string,
    map?: { toSlider: (v: number) => number; fromSlider: (s: number) => number },
    id?: string,
  ): void {
    const row = el('div', 's-row', body);
    const lab = el('div', 's-label', row);
    el('div', '', lab, label);
    el('div', 's-note', lab, note);
    const s = el('input', 's-slider hit', row);
    s.type = 'range';
    s.min = String(r.min);
    s.max = String(r.max);
    s.step = String(r.step);
    s.dataset.key = k;
    if (id) s.id = id;
    s.setAttribute('aria-label', label);
    const value = el('div', 's-value', row);
    s.addEventListener('input', () => {
      const raw = Number(s.value);
      value.textContent = fmt(raw);
      this.change(k, (map ? map.fromSlider(raw) : raw) as never);
    });
    this.refreshers.push(() => {
      const v = this.g[k] as number;
      const sv = map ? map.toSlider(v) : v;
      s.value = String(sv);
      value.textContent = fmt(sv);
    });
  }
}
