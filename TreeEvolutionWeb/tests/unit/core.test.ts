// Port of TreeEvolution/Tests/Native/CoreTests.cpp for the gameplay modules ported to TypeScript
// (gesture, time scale, resources, action rules, look math, HUD layout). The geometry modules run
// as WebAssembly compiled from the same C++ and are covered by tests/unit/wasm.test.ts.
import { describe, expect, it } from 'vitest';
import { GestureClassifier } from '../../src/core/gestureClassifier';
import { TimeScaleStack, MIN_TIME_SCALE } from '../../src/core/timeScaleStack';
import { ResourceLedger, ResourcePool, zeroAmounts } from '../../src/core/resourceLedger';
import { actionBlockReasonText, defaultRuleInput, evaluateActionRule } from '../../src/core/actionRules';
import { angleDeltaDeg, dragToLookDegrees, normalizeAngleDeg, smoothingAlpha } from '../../src/core/lookMath';
import { computeHudLayout, contains, HudMetrics, interactionPanelHeight, intersects, placeFloatingPanel } from '../../src/core/hudLayout';

const params = { tapSlopFraction: 0.018, tapMaxSeconds: 0.35, lookZoneStartFraction: 0.35 };

describe('gesture', () => {
  it('quick tap produces tap', () => {
    const g = new GestureClassifier(params);
    g.touchBegan(0, 1500, 500, 0, 2400, 1080);
    expect(g.touchMoved(0, 1503, 502).type).toBe('none');
    const e = g.touchEnded(0, 1504, 503, 0.12);
    expect(e).toEqual({ type: 'tap', x: 1504, y: 503 });
    expect(g.activeTouchCount()).toBe(0);
  });
  it('long press is not a tap', () => {
    const g = new GestureClassifier(params);
    g.touchBegan(0, 1500, 500, 0, 2400, 1080);
    expect(g.touchEnded(0, 1500, 500, 0.9).type).toBe('none');
  });
  it('drag in look zone rotates without a jump and is not a tap', () => {
    const g = new GestureClassifier(params);
    g.touchBegan(1, 1500, 500, 0, 2400, 1080);
    expect(g.touchMoved(1, 1560, 500)).toEqual({ type: 'look', dx: 0, dy: 0 });
    expect(g.touchMoved(1, 1600, 480)).toEqual({ type: 'look', dx: 40, dy: -20 });
    expect(g.isLookActive()).toBe(true);
    expect(g.touchEnded(1, 1600, 480, 0.1).type).toBe('none');
    expect(g.isLookActive()).toBe(false);
  });
  it('drag on the left side does not look', () => {
    const g = new GestureClassifier(params);
    g.touchBegan(0, 200, 500, 0, 2400, 1080);
    expect(g.touchMoved(0, 400, 500).type).toBe('none');
    expect(g.touchEnded(0, 400, 500, 0.1).type).toBe('none');
  });
  it('second finger cannot steal look', () => {
    const g = new GestureClassifier(params);
    g.touchBegan(0, 1500, 500, 0, 2400, 1080);
    g.touchMoved(0, 1600, 500);
    g.touchBegan(1, 1800, 600, 0.03, 2400, 1080);
    expect(g.touchMoved(1, 1900, 600).type).toBe('none');
    expect(g.touchMoved(0, 1610, 500).type).toBe('look');
    g.cancelAll();
    expect(g.activeTouchCount()).toBe(0);
    expect(g.isLookActive()).toBe(false);
  });
  it('slop scales with screen', () => {
    const g = new GestureClassifier(params);
    g.touchBegan(0, 1500, 500, 0, 2732, 2048);
    expect(g.touchEnded(0, 1515, 500, 0.1).type).toBe('tap');
    g.touchBegan(0, 500, 300, 0, 800, 480);
    g.touchMoved(0, 515, 300);
    expect(g.touchEnded(0, 515, 300, 0.1).type).toBe('none');
  });
  it('unknown ids ignored', () => {
    const g = new GestureClassifier(params);
    expect(g.touchEnded(3, 0, 0, 0).type).toBe('none');
    expect(g.touchMoved(3, 0, 0).type).toBe('none');
  });
});

describe('time scale', () => {
  const run = (s: TimeScaleStack, n: number, dt: number, restore: number) => {
    for (let i = 0; i < n; i++) s.tick(dt, restore);
  };
  it('eases to slowest and back', () => {
    const s = new TimeScaleStack();
    expect(s.getCurrent()).toBe(1);
    const a = s.push(0.25, 0.15);
    const b = s.push(0.5, 0.15);
    expect(s.getTarget()).toBeCloseTo(0.25, 6);
    run(s, 120, 1 / 60, 0.2);
    expect(s.getCurrent()).toBeCloseTo(0.25, 4);
    expect(s.release(a)).toBe(true);
    expect(s.release(a)).toBe(false);
    run(s, 120, 1 / 60, 0.2);
    expect(s.getCurrent()).toBeCloseTo(0.5, 4);
    s.release(b);
    run(s, 120, 1 / 60, 0.2);
    expect(s.getCurrent()).toBeCloseTo(1, 4);
    expect(s.requestCount()).toBe(0);
  });
  it('blend is frame-rate independent', () => {
    const a = new TimeScaleStack();
    const b = new TimeScaleStack();
    a.push(0.2, 0.3);
    b.push(0.2, 0.3);
    run(a, 30, 1 / 30, 0.3);
    run(b, 120, 1 / 120, 0.3);
    expect(Math.abs(a.getCurrent() - b.getCurrent())).toBeLessThan(0.01);
    expect(a.getCurrent()).toBeLessThan(0.4);
  });
  it('clamps and ignores zero delta', () => {
    const s = new TimeScaleStack();
    s.push(0, 0);
    s.tick(0.016, 0.2);
    expect(s.getCurrent()).toBeCloseTo(MIN_TIME_SCALE, 6);
    s.releaseAll();
    s.tick(0, 0.2);
    expect(s.getCurrent()).toBeCloseTo(MIN_TIME_SCALE, 6);
  });
});

describe('resources', () => {
  it('ledger add clamps and spend is atomic', () => {
    const l = new ResourceLedger();
    l.setCapacity('Water', 100);
    l.setValue('Water', 90);
    expect(l.add('Water', 25)).toBeCloseTo(10, 5);
    expect(l.getValue('Water')).toBeCloseTo(100, 5);
    expect(l.add('Water', 5)).toBe(0);
    expect(l.add('Water', -5)).toBe(0);
    l.setValue('Mana', 3);
    const cost = { ...zeroAmounts(), Water: 10, Mana: 5 };
    expect(l.canAfford(cost)).toBe(false);
    expect(l.spend(cost)).toBe(false);
    expect(l.getValue('Water')).toBeCloseTo(100, 5);
    l.setValue('Mana', 5);
    expect(l.spend(cost)).toBe(true);
    expect(l.getValue('Water')).toBeCloseTo(90, 5);
    expect(l.getValue('Mana')).toBeCloseTo(0, 5);
  });
  it('pool take, regen, depletion', () => {
    const p = new ResourcePool();
    expect(p.depletionFraction()).toBe(0);
    p.configure('Mana', 40, 1, 2);
    expect(p.take('Mana', 15)).toBeCloseTo(15, 5);
    expect(p.take('Water', 15)).toBe(0);
    expect(p.depletionFraction()).toBeCloseTo(15 / 40, 5);
    p.tick(5);
    expect(p.getAmount('Mana')).toBeCloseTo(35, 4);
    p.tick(100);
    expect(p.getAmount('Mana')).toBeCloseTo(40, 4);
  });
});

describe('action rules', () => {
  it('covers all branches', () => {
    const base = defaultRuleInput();
    expect(evaluateActionRule(base).state).toBe('available');
    expect(evaluateActionRule({ ...base, listedOnObject: false }).state).toBe('hidden');
    expect(evaluateActionRule({ ...base, hasRequiredAbility: false, hideWhenUnavailable: true }).state).toBe('locked');
    const far = { ...base, requiresReach: true, inReach: false };
    expect(evaluateActionRule(far)).toEqual({ state: 'unavailable', reason: 'outOfReach' });
    expect(evaluateActionRule({ ...far, hideWhenUnavailable: true }).state).toBe('hidden');
    const empty = { ...base, collectsResources: true, collectableAmount: 0, storageRoom: 50 };
    expect(evaluateActionRule(empty).reason).toBe('depleted');
    expect(evaluateActionRule({ ...empty, collectableAmount: 10, storageRoom: 0 }).reason).toBe('storageFull');
    expect(evaluateActionRule({ ...base, canAffordCost: false }).reason).toBe('cannotAfford');
    expect(evaluateActionRule({ ...base, alreadyDone: true }).reason).toBe('alreadyDone');
    expect(evaluateActionRule({ ...far, targetValid: false }).reason).toBe('targetGone');
    expect(actionBlockReasonText('outOfReach').length).toBeGreaterThan(0);
  });
});

describe('look math', () => {
  it('is resolution independent and inverts', () => {
    const p = { degreesPerScreenHeight: 110, sensitivity: 1, invertY: false };
    const phone = dragToLookDegrees(108, -54, 1080, p);
    const tablet = dragToLookDegrees(204.8, -102.4, 2048, p);
    expect(phone[0]).toBeCloseTo(tablet[0], 3);
    expect(phone[1]).toBeCloseTo(tablet[1], 3);
    expect(phone[0]).toBeGreaterThan(0);
    expect(phone[1]).toBeGreaterThan(0);
    expect(dragToLookDegrees(0, -54, 1080, { ...p, invertY: true })[1]).toBeLessThan(0);
    expect(dragToLookDegrees(108, 0, 1080, { ...p, sensitivity: 2 })[0]).toBeCloseTo(phone[0] * 2, 3);
    expect(dragToLookDegrees(10, 0, 0, p)[0]).toBe(0);
    expect(normalizeAngleDeg(370)).toBeCloseTo(10, 4);
    expect(normalizeAngleDeg(-190)).toBeCloseTo(170, 4);
    expect(angleDeltaDeg(170, -170)).toBeCloseTo(20, 4);
    expect(smoothingAlpha(0, 0.1)).toBe(0);
    expect(smoothingAlpha(0.1, 0)).toBe(1);
  });
});

describe('HUD layout', () => {
  const screens: [string, number, number][] = [
    ['4:3 tablet', 4 / 3, 0],
    ['16:10 tablet', 1.6, 0],
    ['16:9 phone', 16 / 9, 0],
    ['19:9 Note 10', 2280 / 1080, 0],
    ['19.5:9 notch', 19.5 / 9, 122],
    ['20:9 punch-hole', 20 / 9, 60],
    ['21:9 phone', 21 / 9, 0],
  ];
  for (const [name, aspect, inset] of screens) {
    it(`panel never overlaps HUD on ${name}`, () => {
      const vw = 1080 * aspect;
      const vh = 1080;
      const l = computeHudLayout(vw, vh, { left: inset, right: inset, top: 0, bottom: inset > 0 ? 40 : 0 });
      expect(contains(l.safe, l.resourcePanel)).toBe(true);
      expect(contains(l.safe, l.topButtons)).toBe(true);
      expect(contains(l.safe, l.toast)).toBe(true);
      expect(intersects(l.resourcePanel, l.topButtons)).toBe(false);
      expect(intersects(l.toast, l.resourcePanel)).toBe(false);
      expect(intersects(l.toast, l.topButtons)).toBe(false);
      expect(l.toast.w).toBeGreaterThanOrEqual(400);
      for (let actions = 1; actions <= 6; actions++) {
        const w = HudMetrics.panelWidth;
        const h = interactionPanelHeight(actions);
        expect(w).toBeLessThanOrEqual(l.panelArea.w);
        expect(h).toBeLessThanOrEqual(l.panelArea.h);
        for (let ax = 0; ax <= vw; ax += vw / 12) {
          for (let ay = 0; ay <= vh; ay += vh / 8) {
            const r = placeFloatingPanel(ax, ay, w, h, l.panelArea, HudMetrics.panelAnchorGap);
            expect(contains(l.panelArea, r)).toBe(true);
            expect(intersects(r, l.resourcePanel)).toBe(false);
            expect(intersects(r, l.topButtons)).toBe(false);
            expect(intersects(r, l.toast)).toBe(false);
          }
        }
      }
      const anchorX = l.safe.x + l.safe.w * 0.3;
      const r = placeFloatingPanel(anchorX, 600, HudMetrics.panelWidth, interactionPanelHeight(4), l.panelArea, HudMetrics.panelAnchorGap);
      expect(r.x).toBeGreaterThanOrEqual(anchorX);
    });
  }
});
