import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import tuningJson from '../../src/data/tuning.json';
import { DataStore } from '../../src/data/dataStore';
import type { Tuning } from '../../src/data/types';
import { PROP_DEFINITION_IDS } from '../../src/wasm/coreBridge';

describe('tuning data', () => {
  it('is identical to the Unreal project file (single source of truth)', () => {
    const ue = JSON.parse(readFileSync(new URL('../../../TreeEvolution/Content/Data/TreeTuning.json', import.meta.url), 'utf8'));
    expect(tuningJson).toEqual(ue);
  });
  it('validates and defines every generated prop', () => {
    const store = new DataStore(tuningJson as unknown as Tuning);
    expect(store.validate()).toEqual([]);
    for (const id of Object.values(PROP_DEFINITION_IDS)) expect(store.findObject(id)).toBeDefined();
  });
});
