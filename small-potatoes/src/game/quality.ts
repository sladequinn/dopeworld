import type { Post } from '../core/post';
import type { Daylight } from '../world/daylight';
import type { Scenery } from '../world/scenery';
import type { Sky } from '../world/sky';
import type { Quality } from './state';

interface Tier {
  dpr: number;
  scale: number;
  samples: number;
  shadow: number;
  grass: number;
  puffs: number;
}
const TIERS: Tier[] = [
  { dpr: 1, scale: 0.5, samples: 0, shadow: 1024, grass: 0.22, puffs: 0.35 },
  { dpr: 1, scale: 0.7, samples: 0, shadow: 1024, grass: 0.35, puffs: 0.5 },
  { dpr: 1, scale: 1, samples: 2, shadow: 1536, grass: 0.55, puffs: 0.7 },
  { dpr: 1.25, scale: 1, samples: 4, shadow: 2048, grass: 0.8, puffs: 0.85 },
  { dpr: 1.75, scale: 1, samples: 4, shadow: 2048, grass: 1, puffs: 1 },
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

  constructor(private gl: { setSize(w: number, h: number, s: boolean): void }, private post: Post, private light: Daylight, private sky: Sky, private scenery: Scenery) {}

  set(mode: Quality) {
    this.mode = mode;
    this.ceiling = TIERS.length - 1;
    this.apply(mode === 'auto' ? 3 : FIXED[mode]);
  }
  apply(i: number) {
    this.tier = i;
    const t = TIERS[i]!;
    this.settle = 2.5;
    this.acc = this.n = this.calm = 0;
    this.post.scale = t.scale;
    this.post.samples = t.samples;
    this.light.setShadowSize(t.shadow);
    this.scenery.setDensity(t.grass);
    this.sky.setPuffs(t.puffs);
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
    if (this.mode !== 'auto' || dt > 0.5) return;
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
