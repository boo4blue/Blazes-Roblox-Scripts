import { describe, expect, it } from 'vitest';
import { ITEMS, validateItemTuning, type ItemTuning } from '../../src/data/itemTypes';
import { Inventory } from '../../src/game/items/inventory';
import { itemButtons, useItemButton } from '../../src/game/items/itemActions';
import { WorldItems } from '../../src/game/items/worldItems';
import { HudVision, type VisionRef } from '../../src/game/vision/hudVision';
import { creatureView, talkTab } from '../../src/game/vision/visionTargets';

const fresh = () => {
  const inv = new Inventory(ITEMS);
  inv.restore(undefined);
  return inv;
};

describe('inventory', () => {
  it('a new human has the glasses in the bag, 4 hand slots and 20 bag slots', () => {
    const inv = fresh();
    expect(inv.hand).toHaveLength(4);
    expect(inv.bag).toHaveLength(20);
    expect(inv.bag[0]).toBe('hud_vision');
    expect(inv.held()).toBeNull();
  });

  it('dragging into a hand slot selects it; dragging onto a filled slot swaps', () => {
    const inv = fresh();
    expect(inv.move({ area: 'bag', index: 0 }, { area: 'hand', index: 2 })).toBe(true);
    expect(inv.selected).toBe(2);
    expect(inv.held()).toBe('hud_vision');
    expect(inv.move({ area: 'bag', index: 5 }, { area: 'hand', index: 0 })).toBe(false); // empty source
    inv.bag[3] = 'hud_vision';
    inv.move({ area: 'hand', index: 2 }, { area: 'bag', index: 3 });
    expect(inv.hand[2]).toBe('hud_vision');
    expect(inv.bag[3]).toBe('hud_vision');
  });

  it('picking up goes to the selected hand slot, then other hands, then the bag', () => {
    const inv = new Inventory(ITEMS);
    inv.select(1);
    expect(inv.add('hud_vision')).toEqual({ area: 'hand', index: 1 });
    expect(inv.add('hud_vision')).toEqual({ area: 'hand', index: 0 });
    inv.add('hud_vision');
    inv.add('hud_vision');
    expect(inv.add('hud_vision')).toEqual({ area: 'bag', index: 0 });
    for (let i = 1; i < 20; i++) inv.add('hud_vision');
    expect(inv.add('hud_vision')).toBeNull();
    expect(inv.count()).toBe(24);
  });

  it('wearing frees the slot; taking off goes into your hand; save round-trips', () => {
    const inv = fresh();
    expect(inv.wear({ area: 'bag', index: 0 })).toBe('');
    expect(inv.worn).toBe('hud_vision');
    expect(inv.bag[0]).toBeNull();
    expect(inv.takeOff()).toBe('');
    expect(inv.worn).toBeNull();
    expect(inv.hand[inv.selected]).toBe('hud_vision');
    inv.wear({ area: 'hand', index: inv.selected });
    const back = new Inventory(ITEMS);
    back.restore(JSON.parse(JSON.stringify(inv.toSave())));
    expect(back.worn).toBe('hud_vision');
    expect(back.count()).toBe(1);
  });

  it('dragging off the worn slot: into an empty slot', () => {
    const inv = fresh();
    inv.wear({ area: 'bag', index: 0 });
    expect(inv.takeOffTo({ area: 'hand', index: 3 })).toBe('');
    expect(inv.hand[3]).toBe('hud_vision');
    expect(inv.selected).toBe(3);
  });

  it('restore ignores unknown items and bad slot indexes', () => {
    const inv = new Inventory(ITEMS);
    inv.restore({ hand: ['bogus' as never, null, null, null], bag: [], worn: 'nope' as never, selected: 9 });
    expect(inv.count()).toBe(0);
    expect(inv.selected).toBe(0);
  });
});

describe('item buttons', () => {
  it('glasses: Put On + Drop in a slot, Take Off + Drop when worn; Drop lands in the world', () => {
    const inv = fresh();
    const world = new WorldItems();
    const host = { dropToWorld: (item: 'hud_vision') => (world.drop(item, 1, 2), true) };
    const at = { area: 'bag' as const, index: 0 };
    expect(itemButtons(ITEMS, inv, at).map((b) => b.id)).toEqual(['wear', 'drop']);
    expect(useItemButton(ITEMS, inv, at, 'wear', host)).toBe('Wearing HUD Vision');
    expect(itemButtons(ITEMS, inv, 'worn').map((b) => b.id)).toEqual(['takeoff', 'drop']);
    expect(useItemButton(ITEMS, inv, 'worn', 'drop', host)).toBe('Dropped HUD Vision');
    expect(inv.count()).toBe(0);
    expect(world.nearest(1.5, 2, 1)?.item).toBe('hud_vision');
    expect(world.nearest(5, 5, 1)).toBeNull();
  });

  it('a failed drop puts the item back where it was', () => {
    const inv = fresh();
    expect(useItemButton(ITEMS, inv, { area: 'bag', index: 0 }, 'drop', { dropToWorld: () => false })).toBe('No body to drop it from');
    expect(inv.bag[0]).toBe('hud_vision');
  });
});

describe('HUD Vision targeting', () => {
  const V = ITEMS.Vision;
  const hare: VisionRef = { kind: 'creature', index: 4 };
  const fox: VisionRef = { kind: 'creature', index: 7 };
  const near = () => 3;

  it('looking for LookSeconds opens the menu; less does not', () => {
    const v = new HudVision(V);
    v.update(V.LookSeconds * 0.5, true, hare, near);
    expect(v.target).toBeNull();
    v.update(V.LookSeconds * 0.6, true, hare, near);
    expect(v.target).toEqual(hare);
    expect(v.byTap).toBe(false);
  });

  it('a tapped menu is not replaced by looking elsewhere; a looked one is', () => {
    const v = new HudVision(V);
    v.tap(hare);
    v.update(V.LookSeconds * 2, true, fox, near);
    expect(v.target).toEqual(hare);
    v.close();
    v.update(V.LookSeconds * 2, true, hare, near); // looked-at menu for the hare
    expect(v.target).toEqual(hare);
    v.close();
    v.update(V.LookSeconds * 2, true, hare, near);
    expect(v.target).toBeNull(); // closed with ×: no reopening while still looking at it
    v.update(0.01, true, null, near);
    v.update(V.LookSeconds * 2, true, fox, near);
    expect(v.target).toEqual(fox);
    v.update(0.01, true, hare, near);
    v.update(V.LookSeconds * 2, true, hare, near);
    expect(v.target).toEqual(hare);
  });

  it('closes past MaxDistance, when the target is gone or the glasses come off', () => {
    const v = new HudVision(V);
    v.tap(hare);
    v.update(0.1, true, null, () => V.MaxDistance + 1);
    expect(v.target).toBeNull();
    v.tap(hare);
    v.update(0.1, true, null, () => null);
    expect(v.target).toBeNull();
    v.tap(hare);
    v.minimize();
    expect(v.minimized).toBe(true);
    v.update(0.1, false, null, near);
    expect(v.target).toBeNull();
    expect(v.minimized).toBe(false);
  });
});

describe('vision tabs', () => {
  it('creatures get Info, Actions, Skills, Quests; extra tabs sit after Actions', () => {
    const view = creatureView(
      { name: 'Hare', level: 3, tier: 0, health: 5, maxHealth: 10, attitude: 'Wild', distance: 4.2, skills: [], quests: [] },
      [{ id: 'skill:strike', label: 'Strike', detail: '', enabled: true }],
      [talkTab('Hare', ['Hi'], -1)],
    );
    expect(view.tabs.map((t) => t.id)).toEqual(['info', 'actions', 'talk', 'skills', 'quests']);
    expect(view.subtitle).toBe('Lv 3 · Tier 0 · 4.2 m');
    expect(view.tabs[3].note).toBe('No skills seen yet');
  });

  it('Talk cycles through the lines', () => {
    expect(talkTab('Aren', ['a', 'b'], 0).note).toBe('Aren: “a”');
    expect(talkTab('Aren', ['a', 'b'], 3).note).toBe('Aren: “b”');
    expect(talkTab('Aren', ['a', 'b'], 1).buttons?.[0].detail).toBe('2 / 2');
  });
});

describe('item tuning', () => {
  it('rejects bad numbers and unknown start items', () => {
    const bad = (patch: Partial<ItemTuning>) => () => validateItemTuning({ ...structuredClone(ITEMS), ...patch } as ItemTuning);
    expect(bad({ HandSlots: 0 })).toThrow(/HandSlots/);
    expect(bad({ StartItems: ['x' as never] })).toThrow(/StartItems/);
    expect(bad({ Vision: { ...ITEMS.Vision, LookSeconds: 0 } })).toThrow(/LookSeconds/);
  });
});
