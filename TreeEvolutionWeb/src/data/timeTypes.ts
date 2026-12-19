// Fight slow-mo tuning (web only; game/bulletTime.ts). Numbers live in timeTuning.json; this file types and checks them.
import raw from './timeTuning.json';

export interface FightTimeTuning {
  WorldScale: number; // world speed during a fight (0..1)
  HoldSeconds: number; // real s the slow-mo lasts after the last blow
  EaseSeconds: number; // real s to ease into it
  MinFoeScale: number; // slowest a creature fighting you moves (fraction of real time)
  MaxFoeScale: number; // fastest
  FoeMemorySeconds: number; // real s a creature you hit (or that hit you) counts as fighting you
}

export interface TimeTuning {
  Fight: FightTimeTuning;
}

export function validateTimeTuning(t: TimeTuning): TimeTuning {
  const f = t.Fight;
  const ok =
    f && f.WorldScale > 0 && f.WorldScale <= 1 && f.HoldSeconds > 0 && f.EaseSeconds >= 0 && f.MinFoeScale > 0 && f.MaxFoeScale >= f.MinFoeScale && f.MaxFoeScale <= 1 && f.FoeMemorySeconds > 0;
  if (!ok) throw new Error('timeTuning.json Fight: need 0 < WorldScale ≤ 1, HoldSeconds > 0, 0 < MinFoeScale ≤ MaxFoeScale ≤ 1, FoeMemorySeconds > 0');
  return t;
}

export const TIME: TimeTuning = validateTimeTuning(raw as TimeTuning);
