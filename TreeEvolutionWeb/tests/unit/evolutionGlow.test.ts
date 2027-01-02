import { describe, expect, it } from 'vitest';
import { EvolutionGlowLook as T } from '../../src/config/webTuning';
import { EvolutionGlow, glowRadius, glowSize, glowState } from '../../src/world/fx/evolutionGlow';

describe('evolution glow', () => {
  it('climbs from the roots to the crown, then bursts and ends', () => {
    expect(glowState(0).front).toBe(0);
    let last = -1;
    for (let e = 0; e <= T.riseSeconds; e += 0.1) {
      const s = glowState(e);
      expect(s.front).toBeGreaterThanOrEqual(last);
      expect(s.burst).toBe(0);
      last = s.front;
    }
    expect(glowState(T.riseSeconds).front).toBeCloseTo(1, 5);
    const mid = glowState(T.riseSeconds + T.burstSeconds / 2);
    expect(mid.burst).toBeCloseTo(0.5, 5);
    expect(mid.alpha).toBeGreaterThan(0);
    expect(mid.alpha).toBeLessThan(1);
    expect(glowState(T.riseSeconds + T.burstSeconds).done).toBe(true);
  });

  it('is bright once started and fully faded at the end', () => {
    expect(glowState(T.riseSeconds * 0.5).alpha).toBe(1);
    expect(glowState(T.riseSeconds + T.burstSeconds - 1e-4).alpha).toBeLessThan(0.01);
  });

  it('is widest at mid height and scales with the tree', () => {
    expect(glowRadius(0.5, 4)).toBeGreaterThan(glowRadius(0, 4));
    expect(glowRadius(0.5, 4)).toBeGreaterThan(glowRadius(1, 4));
    expect(glowRadius(0.5, 8)).toBeCloseTo(2 * glowRadius(0.5, 4), 6);
    expect(glowSize(T.ringSize, 0.1)).toBe(T.minSize);
    expect(glowSize(T.ringSize, 1000)).toBe(T.ringSize[1]);
  });

  it('shows while playing and hides itself when done', () => {
    const g = new EvolutionGlow();
    expect(g.points.visible).toBe(false);
    g.play(3);
    expect(g.playing).toBe(true);
    expect(g.points.visible).toBe(true);
    g.update(T.riseSeconds);
    const pos = g.points.geometry.getAttribute('position');
    expect(pos.getY(0)).toBeCloseTo(3, 4); // the ring is at the crown
    g.update(T.burstSeconds + 0.01);
    expect(g.playing).toBe(false);
    expect(g.points.visible).toBe(false);
  });
});
