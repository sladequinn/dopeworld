import * as THREE from 'three';
import { installAtmosphere } from './world/atmosphere';

installAtmosphere();

/** Hooks for screenshots and testing: `__sp.manual = true` stops the clock, `__sp.advance(s)` steps it. */
interface Debug {
  manual: boolean;
  advance(seconds: number, step?: number): Promise<void>;
  game: unknown;
}

async function boot() {
  const canvas = document.getElementById('view') as HTMLCanvasElement;
  const ui = document.getElementById('ui') as HTMLElement;
  let gl: THREE.WebGLRenderer;
  try {
    gl = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  } catch {
    ui.innerHTML = '<div class="load">This kitchen needs WebGL 2, which this browser has switched off.</div>';
    return;
  }
  const { Game } = await import('./game/game');
  const game = new Game(gl, canvas, ui);
  const dbg: Debug = {
    manual: false,
    game,
    async advance(seconds, step = 1 / 30) {
      for (let t = 0; t < seconds - 1e-6; t += step) {
        game.update(Math.min(step, seconds - t));
        // Animals and guests are driven by promises, which only settle between steps.
        await new Promise((r) => queueMicrotask(() => queueMicrotask(() => r(0))));
      }
      game.render();
    },
  };
  (window as unknown as { __sp: Debug }).__sp = dbg;
  game.update(1 / 60);
  game.render();
  game.ui.loaded();
  let last = performance.now();
  const loop = (now: number) => {
    requestAnimationFrame(loop);
    const real = Math.max(0, now - last) / 1000;
    last = now;
    if (dbg.manual) return;
    // Slow frames are split so walking and particles stay correct on modest machines.
    let left = Math.min(real, 0.25);
    while (left > 0.0005) {
      const d = Math.min(left, 0.05);
      game.update(d);
      left -= d;
    }
    game.measured(real, game.render());
  };
  requestAnimationFrame(loop);
}
void boot();
