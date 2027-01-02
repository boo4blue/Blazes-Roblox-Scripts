// Quest popup on the main screen (right side, under the top buttons): shows for a while when a quest
// appears, when it progresses and when it is done (reward included). Tapping it opens the Quests tab.
// New / done notices queue; a progress update replaces a progress notice already on screen, and a
// new / done notice cuts a progress notice short (progress is the least important).
import type { DataStore } from '../data/dataStore';
import type { QuestTuning } from '../data/questTypes';
import { formatProgress, type QuestNoticeKind, type QuestView } from '../game/quests';
import { HudMetrics } from '../core/hudLayout';
import { el, onTap, setText } from './dom';
import { rewardText } from './questsTab';

const POPUP_W = 440; // UI units
const FADE_SECONDS = 0.35;

interface Notice {
  kind: QuestNoticeKind;
  q: QuestView;
}

export class QuestPopup {
  readonly element: HTMLElement;
  private head: HTMLElement;
  private title: HTMLElement;
  private line: HTMLElement;
  private fill: HTMLElement;
  private queue: Notice[] = [];
  private current: Notice | null = null;
  private remaining = 0;
  private lastProgress = -Infinity;
  private now = 0;

  constructor(parent: HTMLElement, private data: DataStore, private t: QuestTuning, onOpen: () => void) {
    this.element = el('button', 'panel hit', parent);
    this.element.id = 'quest-popup';
    this.element.setAttribute('aria-label', 'Open quests');
    this.element.style.width = `${POPUP_W}px`;
    onTap(this.element, onOpen);
    this.head = el('div', 'qp-head', this.element);
    this.title = el('div', 'qp-title', this.element);
    this.line = el('div', 'qp-line', this.element);
    const bar = el('div', 'st-bar qp-bar', this.element);
    this.fill = el('div', 'st-bar-fill', bar);
    this.element.style.display = 'none';
  }

  place(safe: { x: number; y: number; w: number }): void {
    const m = HudMetrics.margin;
    this.element.style.left = `${safe.x + safe.w - m - POPUP_W}px`;
    this.element.style.top = `${safe.y + m + HudMetrics.topButtonSize + HudMetrics.gap}px`;
  }

  push(kind: QuestNoticeKind, q: QuestView): void {
    const n = { kind, q: { ...q } };
    if (kind === 'progress') {
      // Throttle: progress on the same quest updates the visible notice instead of queueing.
      if (this.current?.q.def.Id === q.def.Id && this.current.kind === 'progress') {
        this.current = n;
        this.remaining = Math.max(this.remaining, this.t.Popup.ProgressSeconds);
        this.render();
        return;
      }
      if (this.now - this.lastProgress < this.t.Popup.ProgressMinIntervalSeconds && this.current) return;
      this.lastProgress = this.now;
      this.queue = this.queue.filter((x) => !(x.kind === 'progress' && x.q.def.Id === q.def.Id));
    } else {
      this.queue = this.queue.filter((x) => !(x.kind === 'progress' && x.q.def.Id === q.def.Id));
      if (this.current?.kind === 'progress') this.remaining = 0; // the next update shows the new notice
    }
    this.queue.push(n);
  }

  /** Drops everything on screen and queued (tests). */
  clear(): void {
    this.queue = [];
    this.current = null;
    this.remaining = 0;
    this.element.style.display = 'none';
  }

  private seconds(kind: QuestNoticeKind): number {
    const p = this.t.Popup;
    return kind === 'new' ? p.NewSeconds : kind === 'complete' ? p.CompleteSeconds : p.ProgressSeconds;
  }

  private render(): void {
    const n = this.current!;
    const q = n.q;
    const label = q.kind === 'main' ? 'Main quest' : 'Daily quest';
    setText(this.head, n.kind === 'new' ? `New ${label.toLowerCase()}` : n.kind === 'complete' ? `${label} complete!` : label);
    setText(this.title, q.def.Title);
    const line =
      n.kind === 'complete'
        ? rewardText(this.data, q.def).replace('Reward:', 'Got')
        : n.kind === 'new' && q.kind === 'daily' && !q.accepted
          ? `${q.def.Description} — tap to accept`
          : `${q.def.Description} ${formatProgress(q)}`;
    setText(this.line, line);
    this.fill.style.width = `${Math.min(q.progress / q.count, 1) * 100}%`;
    this.element.classList.toggle('complete', n.kind === 'complete');
  }

  /** Real time. `visible` is false while a modal sheet covers the screen (notices wait). */
  update(realDt: number, visible: boolean): void {
    this.now += realDt;
    if (!visible) {
      this.element.style.display = 'none';
      return;
    }
    if (this.remaining <= 0 && this.queue.length) {
      this.current = this.queue.shift()!;
      this.remaining = this.seconds(this.current.kind);
      this.render();
    }
    if (!this.current) return;
    this.remaining -= realDt;
    if (this.remaining <= 0) {
      this.current = null;
      this.element.style.display = 'none';
      return;
    }
    const life = this.seconds(this.current.kind);
    const fadeIn = Math.min((life - this.remaining) / FADE_SECONDS, 1);
    const fadeOut = Math.min(this.remaining / FADE_SECONDS, 1);
    this.element.style.display = '';
    this.element.style.opacity = String(Math.max(0, Math.min(fadeIn, fadeOut)));
  }

  /** What is on screen now (tests). */
  get showing(): string {
    return this.current ? `${this.current.kind}:${this.current.q.def.Id}` : '';
  }
}
