import { describe, expect, it } from 'vitest';
import { TREE_PARTS, partOf, validateTreeParts } from '../../src/data/treePartsTypes';
import { UPGRADES } from '../../src/data/upgradeTypes';

describe('tree picture parts', () => {
  it('puts every upgrade on exactly one part, and only real upgrades', () => {
    const ids = UPGRADES.map((u) => u.Id);
    for (const id of ids) expect(partOf(id), id).toBeDefined();
    const listed = TREE_PARTS.Parts.flatMap((p) => p.Upgrades);
    expect(new Set(listed).size).toBe(listed.length);
    for (const id of listed) expect(ids, id).toContain(id);
  });

  it('puts the new branch / leaf upgrades on their parts', () => {
    expect(partOf('long_boughs')).toBe('branches');
    expect(partOf('forked_growth')).toBe('subbranches');
    expect(partOf('lush_canopy')).toBe('leaves');
    expect(partOf('deep_roots')).toBe('roots');
  });

  it('rejects an upgrade on two parts', () => {
    expect(() => validateTreeParts({ Parts: [{ Id: 'roots', Name: 'R', Description: '', Upgrades: ['a'] }, { Id: 'trunk', Name: 'T', Description: '', Upgrades: ['a'] }] })).toThrow(/two parts/);
  });
});
