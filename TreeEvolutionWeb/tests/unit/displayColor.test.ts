import { describe, expect, it } from 'vitest';
import { displayToScene, sceneToDisplay } from '../../src/render/displayColor';

describe('display colour round trip (post chain keeps unmanaged shader colours)', () => {
  it('OutputPass of the inverse gives the display colour back', () => {
    const samples: [number, number, number][] = [[0.42, 0.62, 0.86], [0.8, 0.85, 0.9], [0.05, 0.08, 0.12], [0.3, 0.6, 0.2], [0.9, 0.7, 0.3]];
    for (const c of samples) {
      const back = sceneToDisplay(displayToScene(c));
      for (let i = 0; i < 3; i++) expect(back[i]).toBeCloseTo(c[i], 3);
    }
  });
});
