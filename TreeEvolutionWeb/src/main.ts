// Entry point: loading screen, WebAssembly core, data validation, then the game.
import './ui/style.css';
import tuningJson from './data/tuning.json';
import wasmUrl from './wasm/tree_core.wasm?url';
import { DataStore } from './data/dataStore';
import { areaLifeObjects } from './data/areaLifeTypes';
import type { Tuning } from './data/types';
import { TreeCoreWasm } from './wasm/coreBridge';
import { initIcons } from './ui/icons';
import { Overlays } from './ui/overlays';
import { MainMenu } from './ui/mainMenu';
import { TreeGame } from './app';

const nextFrame = () => new Promise<void>((r) => requestAnimationFrame(() => r()));

async function boot(): Promise<void> {
  const overlays = new Overlays(document.body);
  try {
    const base = tuningJson as unknown as Tuning;
    // Web-only animals of the open world's areas (data/areaLifeTypes.ts) join the core's objects.
    const data = new DataStore({ ...base, Objects: [...base.Objects, ...areaLifeObjects()] });
    const problems = data.validate();
    if (problems.length) throw new Error(`Tuning data is invalid: ${problems[0]}`);
    overlays.progress(0.1, 'Loading the tree core...');
    const res = await fetch(wasmUrl);
    if (!res.ok) throw new Error(`Could not load the game core (${res.status})`);
    const core = await TreeCoreWasm.load(await res.arrayBuffer());
    initIcons(core);
    overlays.progress(0.35, 'Growing the forest...');
    await nextFrame(); // let the loading screen paint before the heavy generation
    const canvas = document.getElementById('scene') as HTMLCanvasElement;
    const game = new TreeGame(canvas, document.body, core, data);
    overlays.progress(0.9, 'Compiling shaders...');
    await nextFrame();
    game.start();
    (window as unknown as { __tree?: TreeGame }).__tree = game;
    // Main menu: the Tree or a Human (one save). "Tap to start" keeps the saved choice; a button starts at once.
    let menu: MainMenu | null = null;
    const start = overlays.ready(() => {
      menu?.element.remove();
      const c = menu?.choice;
      if (c?.role === 'human' && c.gender) game.playAs('human', c.gender);
      else if (c) game.playAs('tree');
    });
    menu = new MainMenu(overlays.element, game.savedRole(), start);
  } catch (e) {
    console.error(e);
    overlays.error(e instanceof Error ? e.message : String(e));
  }
}

boot();
