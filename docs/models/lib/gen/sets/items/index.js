// Item set: every group file exports { group, models }.
import * as weapons from './weapons.js';
import * as armour from './armour.js';
import * as tools from './tools.js';
import * as potions from './potions.js';
import * as food from './food.js';
import * as materials from './materials.js';
import * as loot from './loot.js';
import * as furniture from './furniture.js';
export const GROUPS = [weapons, armour, tools, potions, food, materials, loot, furniture].map(({ group, models }) => ({ group, models }));
