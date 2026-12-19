// Quest tuning (web only): the main quest chain, the pool of daily quests and the on-screen popup
// timings. Numbers live in questTuning.json.
import raw from './questTuning.json';
import { RESOURCE_IDS, type ResourceId } from '../core/resourceLedger';
import { BEAST, type PowerId } from './beastTypes';

/**
 * kill (Target = creature definition id), absorb (Target = resource), grow (Target = root / branch,
 * Count in metres), deliver, upgrade, dawn, skill (uses), tier (reach Count), rebirth, brew (Life
 * Essence brewed), befriend (creatures made friendly).
 */
export type QuestObjectiveType = 'kill' | 'absorb' | 'grow' | 'deliver' | 'upgrade' | 'dawn' | 'skill' | 'tier' | 'rebirth' | 'brew' | 'befriend';

export interface QuestReward {
  Evolution: number;
  Resources: { Resource: ResourceId; Amount: number }[];
  /** Step 6: a beast power learned for free (beastTuning.json). */
  Power?: PowerId;
}

export interface QuestDef {
  Id: string;
  Title: string;
  Description: string;
  Objective: { Type: QuestObjectiveType; Target: string; Count: number };
  Reward: QuestReward;
  /** Daily only: offered only once a skill is learned. */
  NeedsSkill?: boolean;
}

export interface QuestTuning {
  Popup: { NewSeconds: number; ProgressSeconds: number; CompleteSeconds: number; ProgressMinIntervalSeconds: number };
  DailyCount: number;
  /** Root / branch growth is reported to quests in steps of at least this many metres. */
  GrowReportMetres: number;
  Main: QuestDef[];
  Daily: QuestDef[];
  /** Main quest ids in the order older saves counted them (saves before quests were stored by id). */
  LegacyMainOrder: string[];
}

const TYPES: QuestObjectiveType[] = ['kill', 'absorb', 'grow', 'deliver', 'upgrade', 'dawn', 'skill', 'tier', 'rebirth', 'brew', 'befriend'];

export function validateQuestTuning(q: QuestTuning): QuestTuning {
  const fail = (msg: string) => {
    throw new Error(`questTuning.json: ${msg}`);
  };
  const ids = new Set<string>();
  for (const d of [...q.Main, ...q.Daily]) {
    if (ids.has(d.Id)) fail(`duplicate quest id ${d.Id}`);
    ids.add(d.Id);
    if (!TYPES.includes(d.Objective.Type)) fail(`${d.Id}: unknown objective ${d.Objective.Type}`);
    if (!(d.Objective.Count > 0)) fail(`${d.Id}: Count must be > 0`);
    if (d.Objective.Type === 'absorb' && !RESOURCE_IDS.includes(d.Objective.Target as ResourceId)) fail(`${d.Id}: absorb Target must be a resource`);
    if (d.Objective.Type === 'grow' && d.Objective.Target !== 'root' && d.Objective.Target !== 'branch') fail(`${d.Id}: grow Target must be root or branch`);
    if (d.Objective.Type === 'kill' && !d.Objective.Target) fail(`${d.Id}: kill needs a Target`);
    if (!(d.Reward.Evolution >= 0)) fail(`${d.Id}: Reward.Evolution must be >= 0`);
    for (const r of d.Reward.Resources) if (!RESOURCE_IDS.includes(r.Resource) || !(r.Amount > 0)) fail(`${d.Id}: bad reward resource`);
    if (d.Reward.Power !== undefined && !BEAST.Powers.some((p) => p.Id === d.Reward.Power)) fail(`${d.Id}: unknown reward power ${d.Reward.Power}`);
  }
  for (const id of q.LegacyMainOrder ?? []) if (!q.Main.some((d) => d.Id === id)) fail(`LegacyMainOrder: unknown main quest ${id}`);
  if (!q.Main.length) fail('Main is empty');
  if (!(q.GrowReportMetres > 0)) fail('GrowReportMetres must be > 0');
  if (!(q.DailyCount >= 0) || q.DailyCount > q.Daily.length) fail('DailyCount out of range');
  const p = q.Popup;
  if (!(p.NewSeconds > 0 && p.ProgressSeconds > 0 && p.CompleteSeconds > 0 && p.ProgressMinIntervalSeconds >= 0)) fail('Popup seconds must be > 0');
  return q;
}

export const QUESTS: QuestTuning = validateQuestTuning(raw as QuestTuning);
