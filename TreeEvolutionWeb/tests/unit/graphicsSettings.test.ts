import { describe, expect, it } from 'vitest';
import { viewDistanceMetres, cloudCoverWith, frameDue, GRAPHICS_PRESETS, GraphicsLimits, graphicsMode, leafBlurBias, needsFullChain, resolveGraphics } from '../../src/config/graphicsSettings';

describe('graphics settings', () => {
  it('every preset is recognised as itself, and leaf blur defaults to on at 15%', () => {
    for (const [name, g] of Object.entries(GRAPHICS_PRESETS)) {
      expect(graphicsMode(g)).toBe(name);
      expect(g.leafBlur).toBe(true);
      expect(g.leafBlurAmount).toBeCloseTo(0.15);
    }
  });
  it('any change from a preset is custom', () => {
    expect(graphicsMode({ ...GRAPHICS_PRESETS.high, bloomStrength: 0.5 })).toBe('custom');
    expect(graphicsMode({ ...GRAPHICS_PRESETS.ultra, shadowSize: 2048, resolution: 1.5 })).toBe('high');
  });
  it('an old save without graphics starts from its quality, keeping its bloom switch and grass', () => {
    const g = resolveGraphics(undefined, { quality: 'low', postFx: false, grassDensity: 0.4 });
    expect(g.base).toBe('low');
    expect(g.postFx).toBe(false);
    expect(g.grass).toBeCloseTo(0.4);
    expect(resolveGraphics(undefined).base).toBe('medium');
  });
  it('clamps and repairs saved values', () => {
    const g = resolveGraphics({ base: 'nope' as never, resolution: 9, shadowSize: 777, leafBlurAmount: -1, shadows: 'x' as never }, { quality: 'high' });
    expect(g.base).toBe('high');
    expect(g.resolution).toBe(GraphicsLimits.resolution.max);
    expect(g.shadowSize).toBe(GRAPHICS_PRESETS.high.shadowSize);
    expect(g.leafBlurAmount).toBe(GraphicsLimits.leafBlurAmount.min);
    expect(g.shadows).toBe(true);
  });
  it('leaf blur bias and the depth chain follow the switches', () => {
    expect(leafBlurBias({ leafBlur: false, leafBlurAmount: 1 })).toBe(0);
    expect(leafBlurBias({ leafBlur: true, leafBlurAmount: 1 })).toBe(GraphicsLimits.leafBlurMaxBias);
    expect(needsFullChain(GRAPHICS_PRESETS.medium)).toBe(false);
    expect(needsFullChain(GRAPHICS_PRESETS.high)).toBe(true);
  });
  it('frame rate cap: 0 draws every frame, 30 skips every other 60 Hz frame', () => {
    expect(frameDue(1, 0)).toBe(true);
    expect(frameDue(16.7, 30)).toBe(false);
    expect(frameDue(33.4, 30)).toBe(true);
    expect(frameDue(16.7, 60)).toBe(true);
  });
  it('repairs a bad fps cap and keeps leaf shadows', () => {
    const g = resolveGraphics({ fpsCap: 50, leafShadows: false }, { quality: 'medium' });
    expect(g.fpsCap).toBe(GRAPHICS_PRESETS.medium.fpsCap);
    expect(g.leafShadows).toBe(false);
  });
  it('clouds and area mist: defaults, repair and the cover maths', () => {
    expect(GRAPHICS_PRESETS.low.clouds).toBe(1);
    expect(GRAPHICS_PRESETS.ultra.areaMist).toBe(true);
    const g = resolveGraphics({ clouds: 5, areaMist: 'no' as never }, { quality: 'medium' });
    expect(g.clouds).toBe(GraphicsLimits.clouds.max);
    expect(g.areaMist).toBe(true);
    expect(resolveGraphics({ clouds: 0, areaMist: false }).clouds).toBe(0);
    expect(cloudCoverWith(0.42, 0)).toBe(0);
    expect(cloudCoverWith(0.42, 1)).toBeCloseTo(0.42);
    expect(cloudCoverWith(0.7, 2)).toBe(1);
  });
  it('falling leaves: default 100%, clamped', () => {
    expect(GRAPHICS_PRESETS.medium.leafFall).toBe(1);
    expect(resolveGraphics({ leafFall: -3 }).leafFall).toBe(0);
    expect(resolveGraphics({ leafFall: 9 }).leafFall).toBe(GraphicsLimits.leafFall.max);
  });
  it('flowers & plants: default 100%, clamped to 0..1', () => {
    expect(GRAPHICS_PRESETS.low.flowers).toBe(1);
    expect(resolveGraphics({ flowers: 4 }).flowers).toBe(1);
    expect(resolveGraphics({ flowers: -1 }).flowers).toBe(0);
  });
  it('view distance: default 100%, clamped, metres from the base', () => {
    expect(GRAPHICS_PRESETS.ultra.viewDistance).toBe(1);
    expect(resolveGraphics({ viewDistance: 0.1 }).viewDistance).toBe(GraphicsLimits.viewDistance.min);
    expect(viewDistanceMetres(560, { viewDistance: 1.5 })).toBe(840);
    expect(viewDistanceMetres(560, { viewDistance: 1 })).toBe(560);
  });
  it('fireflies & glow: default 100%, clamped to 0..1', () => {
    expect(GRAPHICS_PRESETS.medium.glowMotes).toBe(1);
    expect(resolveGraphics({ glowMotes: 3 }).glowMotes).toBe(1);
    expect(resolveGraphics({ glowMotes: -2 }).glowMotes).toBe(0);
  });
  it('effect particles: default 100%, clamped to 25..100%', () => {
    expect(GRAPHICS_PRESETS.high.effects).toBe(1);
    expect(resolveGraphics({ effects: 0 }).effects).toBe(0.25);
    expect(resolveGraphics({ effects: 5 }).effects).toBe(1);
  });
});
