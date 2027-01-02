// What the HUD Vision side menu shows (phase B): a title line and tabs. Every target has Info, Actions, Skills
// and Quests. A target can add its own tabs after Actions (VisionExtraTabs): the villager adds Talk now; shop and
// trading NPCs (New Hope City, phase D) add Shop / Trade the same way. Button ids are routed by the app:
// 'skill:<id>' (the player's skill at this target), 'gift:<id>', 'talk:next'. Pure data, no DOM.

export interface VisionRow {
  label: string;
  value: string;
}

export interface VisionButton {
  id: string;
  label: string;
  detail: string;
  enabled: boolean;
}

export interface VisionTab {
  id: string;
  label: string;
  rows?: VisionRow[];
  buttons?: VisionButton[];
  note?: string; // a line of text (shown under rows, above buttons)
}

export interface VisionView {
  title: string;
  subtitle: string;
  tabs: VisionTab[];
}

/** A target's own extra tabs (Talk, Shop, Trade, ...), placed after Actions. */
export type VisionExtraTabs = VisionTab[];

export interface SkillLine {
  name: string;
  detail: string;
}

export interface CreatureFacts {
  name: string;
  level: number; // 0 = no levels
  tier: number;
  health: number;
  maxHealth: number;
  attitude: string; // 'Your friend', 'Wild', 'Angry at you', ...
  distance: number; // m from the player
  skills: SkillLine[];
  quests: string[];
}

export interface VillagerFacts {
  name: string;
  status: string; // 'Waiting near the tree', 'Joined', ...
  trust: number;
  trustToJoin: number;
  joined: boolean;
  level: number;
  health: number;
  maxHealth: number;
  distance: number;
  skills: SkillLine[];
  quests: string[];
}

const f1 = (n: number): string => (Math.round(n * 10) / 10).toString();
const m = (n: number): string => `${n.toFixed(1)} m`;

function skillsTab(list: SkillLine[]): VisionTab {
  return list.length ? { id: 'skills', label: 'Skills', rows: list.map((s) => ({ label: s.name, value: s.detail })) } : { id: 'skills', label: 'Skills', note: 'No skills seen yet' };
}

function questsTab(list: string[]): VisionTab {
  return list.length ? { id: 'quests', label: 'Quests', rows: list.map((q, i) => ({ label: `${i + 1}`, value: q })) } : { id: 'quests', label: 'Quests', note: 'No quests yet' };
}

function actionsTab(buttons: VisionButton[]): VisionTab {
  return buttons.length ? { id: 'actions', label: 'Actions', buttons } : { id: 'actions', label: 'Actions', note: 'Nothing you can do right now' };
}

export function creatureView(f: CreatureFacts, actions: VisionButton[], extra: VisionExtraTabs = []): VisionView {
  const info: VisionTab = {
    id: 'info',
    label: 'Info',
    rows: [
      ...(f.level > 0 ? [{ label: 'Level', value: `${f.level}` }, { label: 'Tier', value: `${f.tier}` }] : []),
      { label: 'Health', value: `${f1(f.health)} / ${f1(f.maxHealth)}` },
      { label: 'Attitude', value: f.attitude },
      { label: 'Distance', value: m(f.distance) },
    ],
  };
  const sub = f.level > 0 ? `Lv ${f.level} · Tier ${f.tier} · ${m(f.distance)}` : m(f.distance);
  return { title: f.name, subtitle: sub, tabs: [info, actionsTab(actions), ...extra, skillsTab(f.skills), questsTab(f.quests)] };
}

export function villagerView(f: VillagerFacts, actions: VisionButton[], extra: VisionExtraTabs = []): VisionView {
  const info: VisionTab = {
    id: 'info',
    label: 'Info',
    rows: [
      { label: 'Status', value: f.status },
      { label: 'Trust', value: f.joined ? 'Joined' : `${f1(f.trust)} / ${f1(f.trustToJoin)}` },
      { label: 'Level', value: `${f.level}` },
      { label: 'Health', value: `${f1(f.health)} / ${f1(f.maxHealth)}` },
      { label: 'Distance', value: m(f.distance) },
    ],
  };
  return { title: f.name, subtitle: `Villager · Lv ${f.level} · ${m(f.distance)}`, tabs: [info, actionsTab(actions), ...extra, skillsTab(f.skills), questsTab(f.quests)] };
}

/** The Talk tab: the current line and a button for the next one. */
export function talkTab(name: string, lines: readonly string[], index: number): VisionTab {
  const n = lines.length;
  const i = ((index % n) + n) % n;
  return {
    id: 'talk',
    label: 'Talk',
    note: index < 0 ? `Say something to ${name}.` : `${name}: “${lines[i]}”`,
    buttons: [{ id: 'talk:next', label: index < 0 ? 'Talk' : 'Keep talking', detail: index < 0 ? `${n} things to say` : `${i + 1} / ${n}`, enabled: true }],
  };
}
