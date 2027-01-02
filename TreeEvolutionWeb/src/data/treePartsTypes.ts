// The drawn tree in Tree Status > Upgrades (user 2026-12-06: "add a drawn tree image and you can click the different
// parts of the tree and it highlights the part on the tree and pop ups the tab for the skills for the part of the tree
// and a back button"). Which upgrades each part opens lives in treePartsTuning.json; the drawing is ui/treePicture.ts.
import raw from './treePartsTuning.json';

export type TreePartId = 'roots' | 'trunk' | 'branches' | 'subbranches' | 'leaves' | 'vines';
export const TREE_PART_IDS: TreePartId[] = ['roots', 'trunk', 'branches', 'subbranches', 'leaves', 'vines'];

export interface TreePartDef {
  Id: TreePartId;
  Name: string;
  Description: string;
  /** Upgrade ids (upgradeTuning.json), in the order they are listed. */
  Upgrades: string[];
}

export interface TreePartsTuning {
  Parts: TreePartDef[];
}

export function validateTreeParts(t: TreePartsTuning): TreePartsTuning {
  const seen = new Set<string>();
  for (const p of t.Parts) {
    if (!TREE_PART_IDS.includes(p.Id)) throw new Error(`treePartsTuning: unknown part ${p.Id}`);
    for (const u of p.Upgrades) {
      if (seen.has(u)) throw new Error(`treePartsTuning: ${u} is on two parts`);
      seen.add(u);
    }
  }
  return t;
}

export const TREE_PARTS: TreePartsTuning = validateTreeParts(raw as TreePartsTuning);

/** The part an upgrade belongs to (undefined = on no part; the Upgrades tab lists those under the Trunk). */
export function partOf(upgradeId: string, t: TreePartsTuning = TREE_PARTS): TreePartId | undefined {
  return t.Parts.find((p) => p.Upgrades.includes(upgradeId))?.Id;
}
