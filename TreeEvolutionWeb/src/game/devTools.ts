// Dev tools (Settings › Dev): give yourself resources and points, unlock powers / skills, set the Tier,
// skip days, change the selected creature, push the Spirit Servant along, and spawn + place objects.
// This file only lists the rows and what each one does; the panel is ui/devPanel.ts and the actual
// game changes go through DevHost (app.ts). Default numbers live in data/devTuning.json.
import raw from '../data/devTuning.json';
import type { ResourceId } from '../core/resourceLedger';

export interface DevTuning {
  Defaults: { Resource: number; Evolution: number; Essence: number; Tier: number; Days: number; CreatureLevel: number; SpiritLevels: number; SpawnLevel: number };
  Limits: { MaxAmount: number; MaxLevel: number; MaxDays: number };
  Spawn: { BannerSeconds: number };
}
export const DEV: DevTuning = raw as DevTuning;

export interface DevHost {
  resourceNames(): { id: ResourceId; name: string }[];
  giveResource(id: ResourceId, n: number): string;
  fillResources(): string;
  giveEvolution(n: number): string;
  giveEssence(n: number): string;
  learnAllPowers(): string;
  learnAllSkills(): string;
  setTier(n: number): string;
  advanceDays(n: number): string;
  /** The creature / object selected when Settings opened. */
  befriendSelected(): string;
  setSelectedLevel(n: number): string;
  healSelected(): string;
  summonSpirit(): string;
  spiritLevels(n: number): string;
  finishServant(): string;
  spawnKinds(): { id: string; name: string }[];
  /** Closes Settings and waits for a tap on the ground. */
  spawn(kind: string, level: number): string;
}

/** One row: a label, an optional number box and a button. run() returns the toast text. */
export interface DevRow {
  id: string;
  label: string;
  button: string;
  amount?: { value: number; min: number; max: number; step: number };
  /** A list to pick from (spawn kinds). */
  choices?: { id: string; name: string }[];
  run(n: number, choice: string): string;
}

export interface DevSection {
  title: string;
  rows: DevRow[];
}

const clampTo = (n: number, min: number, max: number) => (Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : min);

export function devSections(h: DevHost): DevSection[] {
  const D = DEV.Defaults;
  const L = DEV.Limits;
  const amount = (value: number, max = L.MaxAmount, min = 0, step = 1) => ({ value, min, max, step });
  return [
    {
      title: 'Resources & points',
      rows: [
        ...h.resourceNames().map<DevRow>((r) => ({ id: `res-${r.id}`, label: r.name, button: 'Give', amount: amount(D.Resource), run: (n) => h.giveResource(r.id, clampTo(n, 0, L.MaxAmount)) })),
        { id: 'res-fill', label: 'All resources', button: 'Fill', run: () => h.fillResources() },
        { id: 'evolution', label: 'Evolution points', button: 'Give', amount: amount(D.Evolution), run: (n) => h.giveEvolution(clampTo(n, 0, L.MaxAmount)) },
        { id: 'essence', label: 'Life Essence', button: 'Give', amount: amount(D.Essence), run: (n) => h.giveEssence(clampTo(n, 0, L.MaxAmount)) },
      ],
    },
    {
      title: 'Unlocks',
      rows: [
        { id: 'powers', label: 'All beast powers (Spirit Servant too)', button: 'Unlock', run: () => h.learnAllPowers() },
        { id: 'skills', label: 'All tree skills', button: 'Learn', run: () => h.learnAllSkills() },
        { id: 'tier', label: 'Tree Tier', button: 'Set', amount: amount(D.Tier, L.MaxLevel), run: (n) => h.setTier(Math.round(clampTo(n, 0, L.MaxLevel))) },
        { id: 'days', label: 'Skip days', button: 'Skip', amount: amount(D.Days, L.MaxDays, 0, 0.25), run: (n) => h.advanceDays(clampTo(n, 0, L.MaxDays)) },
      ],
    },
    {
      title: 'Selected creature (select it, then open Settings)',
      rows: [
        { id: 'befriend', label: 'Make it a friend', button: 'Befriend', run: () => h.befriendSelected() },
        { id: 'level', label: 'Set its level', button: 'Set', amount: amount(D.CreatureLevel, L.MaxLevel, 1), run: (n) => h.setSelectedLevel(Math.round(clampTo(n, 1, L.MaxLevel))) },
        { id: 'heal', label: 'Full health', button: 'Heal', run: () => h.healSelected() },
      ],
    },
    {
      title: 'Spirit Servant',
      rows: [
        { id: 'spirit-summon', label: 'Summon her (free)', button: 'Summon', run: () => h.summonSpirit() },
        { id: 'spirit-levels', label: 'Spirit levels', button: 'Give', amount: amount(D.SpiritLevels, L.MaxLevel, 1), run: (n) => h.spiritLevels(Math.round(clampTo(n, 1, L.MaxLevel))) },
        { id: 'spirit-servant', label: 'Body she is in becomes her servant now', button: 'Finish', run: () => h.finishServant() },
      ],
    },
    {
      title: 'Spawn & place',
      rows: [
        {
          id: 'spawn',
          label: 'Level (creatures)',
          button: 'Spawn',
          amount: amount(D.SpawnLevel, L.MaxLevel, 1),
          choices: h.spawnKinds(),
          run: (n, choice) => h.spawn(choice, Math.round(clampTo(n, 1, L.MaxLevel))),
        },
      ],
    },
  ];
}

/** A spawn candidate: an object of the chosen kind, where it is and whether it may be moved. */
export interface SpawnCandidate<T> {
  item: T;
  kind: string;
  /** Gone right now (eaten, dead, regrowing). */
  gone: boolean;
  /** A friend, the spirit's body or the body you possess: never taken. */
  locked: boolean;
  x: number;
  z: number;
}

/** Which existing object becomes the spawned one: a gone one first, else the one farthest from the spot. */
export function pickSpawn<T>(list: SpawnCandidate<T>[], kind: string, x: number, z: number): T | null {
  let best: SpawnCandidate<T> | null = null;
  let bestD2 = -1;
  for (const c of list) {
    if (c.kind !== kind || c.locked) continue;
    const d2 = (c.x - x) ** 2 + (c.z - z) ** 2;
    const better = !best || (c.gone && !best.gone) || (c.gone === best.gone && d2 > bestD2);
    if (better) {
      best = c;
      bestD2 = d2;
    }
  }
  return best?.item ?? null;
}
