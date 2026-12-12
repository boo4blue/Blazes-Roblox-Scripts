import { describe, expect, it } from 'vitest';
import { AreaBannerWatch } from '../../src/game/areaBanner';
import { WORLD } from '../../src/data/worldTypes';

const T = { EnterSeconds: 1, RepeatSeconds: 10, FadeInSeconds: 0.5, ShowSeconds: 2, FadeOutSeconds: 1, TopFraction: 0.2 };

/** Feeds `id` for `secs` in 0.1 s steps; returns every announced id. */
function feed(w: AreaBannerWatch, id: string | null, secs: number): string[] {
  const out: string[] = [];
  for (let t = 0; t < secs - 1e-9; t += 0.1) {
    const a = w.update(id, 0.1);
    if (a) out.push(a);
  }
  return out;
}

describe('area banners', () => {
  it('announces an area once the camera has stayed in it for EnterSeconds', () => {
    const w = new AreaBannerWatch(T);
    expect(feed(w, 'mire', 0.8)).toEqual([]);
    expect(feed(w, 'mire', 0.5)).toEqual(['mire']);
    expect(feed(w, 'mire', 5)).toEqual([]);
    expect(w.area).toBe('mire');
  });

  it('ignores a short dip across a border', () => {
    const w = new AreaBannerWatch(T);
    feed(w, null, 2);
    expect(feed(w, 'glowdeep', 0.5)).toEqual([]);
    expect(feed(w, null, 0.5)).toEqual([]);
    expect(w.area).toBeNull();
  });

  it('never announces the plain forest, and waits RepeatSeconds before the same area again', () => {
    const w = new AreaBannerWatch(T);
    expect(feed(w, 'mire', 2)).toEqual(['mire']);
    expect(feed(w, null, 2)).toEqual([]);
    expect(feed(w, 'mire', 2)).toEqual([]); // 4 s after the first: too soon
    expect(feed(w, 'silkhollow', 2)).toEqual(['silkhollow']); // another area: at once
    expect(feed(w, null, 6)).toEqual([]);
    expect(feed(w, 'mire', 2)).toEqual(['mire']); // > 10 s later
  });

  it('ships valid banner tuning', () => {
    expect(WORLD.Banner.EnterSeconds).toBeGreaterThan(0);
    expect(WORLD.Banner.RepeatSeconds).toBeGreaterThan(WORLD.Banner.FadeInSeconds + WORLD.Banner.ShowSeconds);
  });
});
