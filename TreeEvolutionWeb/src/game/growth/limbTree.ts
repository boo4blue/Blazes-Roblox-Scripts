// Parent / child order of limbs (a split makes two sub-limbs under the limb that split): how deep a limb
// is, and every limb listed with its sub-limbs right under it (the Roots & Branches list).

export interface TreeNode {
  parent: TreeNode | null;
}

/** 0 for a limb on the trunk, 1 for a sub-limb of it, … */
export function limbDepth(l: TreeNode): number {
  let d = 0;
  for (let p = l.parent; p; p = p.parent) d++;
  return d;
}

/** Limbs in list order with each limb's sub-limbs right after it (depth first); keeps the given order among siblings. */
export function treeOrder<T extends TreeNode>(limbs: T[]): T[] {
  const set = new Set<TreeNode>(limbs);
  const kids = new Map<TreeNode | null, T[]>();
  for (const l of limbs) {
    const p = l.parent && set.has(l.parent) ? l.parent : null;
    const list = kids.get(p) ?? [];
    list.push(l);
    kids.set(p, list);
  }
  const out: T[] = [];
  const walk = (p: TreeNode | null) => {
    for (const c of kids.get(p) ?? []) {
      out.push(c);
      walk(c);
    }
  };
  walk(null);
  return out;
}
