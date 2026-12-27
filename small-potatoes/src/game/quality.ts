import type { Post } from '../core/post';
import type { Daylight } from '../world/daylight';
import type { Scenery } from '../world/scenery';
import type { Sky } from '../world/sky';
import { coatDetail } from '../cast';
import type { Quality } from './state';

interface Tier {
  dpr: number;
  scale: number;
  samples: number;
  shadow: number;
  grass: number;
  puffs: number;
  /** Layers of animal fur, and how close the finer animal meshes appear. */
  fur: number;
  reach: number;
  /** Shadows are redrawn every this many frames. */
  shade: number;
}
const TIERS: Tier[] = [
  { dpr: 1, scale: 0.5, samples: 0, shadow: 1024, grass: 0.22, puffs: 0.35, fur: 0, reach: 0.4, shade: 3 },
  { dpr: 1, scale: 0.7, samples: 0, shadow: 1024, grass: 0.35, puffs: 0.5, fur: 0.2, reach: 0.6, shade: 2 },
  { dpr: 1, scale: 1, samples: 2, shadow: 1536, grass: 0.55, puffs: 0.7, fur: 0.5, reach: 0.8, shade: 1 },
  { dpr: 1.25, scale: 1, samples: 4, shadow: 2048, grass: 0.8, puffs: 0.85, fur: 0.8, reach: 1, shade: 1 },
  { dpr: 1.75, scale: 1, samples: 4, shadow: 2048, grass: 1, puffs: 1, fur: 1, reach: 1.2, shade: 1 },
];
const FIXED: Record<Exclude<Quality, 'auto'>, number> = { low: 1, medium: 2, high: 4 };

/** Applies a quality tier, and on auto steps down (never flapping back up) until frames are smooth. */
export class QualityControl {
  tier = 3;
  private mode: Quality = 'auto';
  private acc = 0;
  private n = 0;
  private ceiling = TIERS.length - 1;
  private calm = 0;
  private settle = 3;
  private crawl = 0;
  private tick = 0;

  constructor(private gl: { setSize(w: number, h: number, s: boolean): void; shadowMap: { autoUpdate: boolean; needsUpdate: boolean } }, private post: Post, private light: Daylight, private sky: Sky, private scenery: Scenery) {}

  set(mode: Quality) {
    this.mode = mode;
    this.ceiling = TIERS.length - 1;
    this.apply(mode === 'auto' ? 3 : FIXED[mode]);
  }
  apply(i: number) {
    this.tier = i;
    const t = TIERS[i]!;
    this.settle = 2.5;
    this.crawl = 0;
    this.gl.shadowMap.needsUpdate = true;
    this.acc = this.n = this.calm = 0;
    this.post.scale = t.scale;
    this.post.samples = t.samples;
    this.light.setShadowSize(t.shadow);
    this.scenery.setDensity(t.grass);
    this.sky.setPuffs(t.puffs);
    coatDetail.fur = t.fur;
    coatDetail.reach = t.reach;
    coatDetail.hard.value = t.samples ? 0 : 1;
    this.resize();
  }
  resize() {
    const d = Math.min(devicePixelRatio || 1, TIERS[this.tier]!.dpr);
    const w = Math.max(16, Math.round(innerWidth * d));
    const h = Math.max(16, Math.round(innerHeight * d));
    this.gl.setSize(w, h, false);
    this.post.resize(w, h);
  }
  /** Feed real frame times. */
  frame(dt: number) {
    const every = TIERS[this.tier]!.shade;
    this.gl.shadowMap.autoUpdate = every === 1;
    if (every > 1 && ++this.tick % every === 0) this.gl.shadowMap.needsUpdate = true;
    if (this.mode !== 'auto') return;
    // One long frame is a hitch or a hidden tab. A run of them is a machine that needs the lightest settings now.
    if (dt > 0.25) {
      if (++this.crawl >= 6 && this.tier > 0) {
        this.ceiling = 0;
        this.apply(0);
      }
      return;
    }
    this.crawl = Math.max(0, this.crawl - 0.25);
    if ((this.settle -= dt) > 0) return;
    this.acc += dt;
    this.n++;
    if (this.acc < 2) return;
    const ms = (this.acc / this.n) * 1000;
    this.acc = this.n = 0;
    if (ms > 19.5 && this.tier > 0) {
      this.ceiling = this.tier - 1;
      this.apply(this.tier - 1);
    } else if (ms < 17.2 && this.tier < this.ceiling && ++this.calm > 5) this.apply(this.tier + 1);
  }
}
