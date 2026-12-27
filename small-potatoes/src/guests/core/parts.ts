import * as THREE from 'three';
import { Part, ball, lathe, tube, type ColorIn, type V3 } from './geo';
import { noise3 } from './noise';

/** Hand-thrown clay bowl, opening upward, base at the origin. */
export function bowlGeo(r = 0.095, clay: ColorIn = '#a4512f'): THREE.BufferGeometry {
  return new Part()
    .add(
      lathe(
        [
          [0.0, 0.004],
          [r * 0.5, 0.0],
          [r * 0.62, r * 0.1],
          [r * 0.95, r * 0.42],
          [r * 1.04, r * 0.82],
          [r * 0.97, r * 0.85],
          [r * 0.86, r * 0.45],
          [r * 0.4, r * 0.2],
          [0.0, r * 0.18],
        ],
        { segs: 22, warp: (a, v) => 0.02 * Math.sin(a * 3 + v * 5) },
      ),
      { color: clay, grain: 'stone', rough: 0.6 },
    )
    .add(new THREE.TorusGeometry(r * 0.99, r * 0.045, 6, 24), {
      color: '#f0dcb0',
      rot: [Math.PI / 2, 0, 0],
      pos: [0, r * 0.7, 0],
      rough: 0.6,
    })
    .build();
}

/** What is in the bowl: broth or sauce with chunks of tuber and a sprig. */
export function fillingGeo(r = 0.095, sauce: ColorIn = '#e8a52c', chunks: ColorIn[] = ['#f2d27a', '#8a4a9c', '#e07a3a']): THREE.BufferGeometry {
  const p = new Part().add(ball(r * 0.93, 16), { color: sauce, scale: [1, 0.22, 1], rough: 0.35 });
  for (let i = 0; i < 9; i++) {
    const a = i * 2.4;
    const q = r * (0.15 + 0.6 * ((i * 0.37) % 1));
    p.add(ball(r * (0.2 + 0.07 * (i % 3)), 8), {
      color: chunks[i % chunks.length],
      pos: [Math.cos(a) * q, r * 0.2, Math.sin(a) * q],
      scale: [1.2, 0.8, 1],
      rot: [0, a, 0],
      rough: 0.5,
    });
  }
  for (let i = 0; i < 4; i++)
    p.add(ball(r * 0.12, 6), { color: '#4c8a33', pos: [r * 0.12 * i - r * 0.2, r * 0.36, r * 0.1 * (i % 2)], scale: [1.4, 0.3, 0.8], rot: [0, i, 0.3] });
  return p.build();
}

export function spoonGeo(): THREE.BufferGeometry {
  return new Part()
    .add(tube([[0, 0, 0], [0, 0.008, 0.06], [0, 0.0, 0.13]], (t) => 0.008 - t * 0.002, { segs: 6 }), { color: '#8a5a33', grain: 'wood' })
    .add(ball(0.022, 10), { color: '#8a5a33', grain: 'wood', scale: [0.8, 0.4, 1.15], pos: [0, -0.002, 0.145] })
    .build();
}

/** Open eyes, and the closed happy arc that replaces them. Each pair is one mesh, centred between the eyes. */
export function beadEyes(sep: number, r: number, o: { color?: ColorIn; glow?: number; tall?: number; toe?: number; shine?: number } = {}): THREE.BufferGeometry {
  const p = new Part();
  for (const s of [-1, 1]) {
    p.add(ball(r, 14), {
      color: o.color ?? '#1b1216',
      glow: o.glow ?? 0,
      rough: 0.18,
      scale: [1, o.tall ?? 1.25, 0.55],
      pos: [s * sep, 0, 0],
      rot: [0, s * (o.toe ?? 0.25), 0],
    });
    const k = o.shine ?? 1;
    p.add(ball(r * 0.3 * k, 8), { color: '#fffaf0', glow: 0.9, pos: [s * sep + r * 0.3, r * 0.45, r * 0.46], scale: [1, 1, 0.5] });
    p.add(ball(r * 0.15 * k, 6), { color: '#fffaf0', glow: 0.6, pos: [s * sep - r * 0.3, -r * 0.35, r * 0.48], scale: [1, 1, 0.5] });
  }
  return p.build();
}

export function arcEyes(sep: number, r: number, color: ColorIn = '#1b1216', glow = 0): THREE.BufferGeometry {
  const p = new Part();
  for (const s of [-1, 1])
    p.add(
      tube([[-r * 1.15, -r * 0.35, 0], [-r * 0.6, r * 0.35, r * 0.2], [0, r * 0.6, r * 0.28], [r * 0.6, r * 0.35, r * 0.2], [r * 1.15, -r * 0.35, 0]], r * 0.22, { segs: 6, rows: 12 }),
      { color, glow, pos: [s * sep, 0, 0], rough: 0.4 },
    );
  return p.build();
}

/** A lumpy rounded stone. */
export function stoneGeo(r: V3, seed: number, colors: [ColorIn, ColorIn, ColorIn?], lichen = 0.25, detail = 10): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(1, detail);
  const pos = g.getAttribute('position');
  const v = new THREE.Vector3();
  const s = seed * 13.7;
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    let k = 1 + 0.16 * noise3(v.x * 1.4 + s, v.y * 1.4, v.z * 1.4) + 0.05 * noise3(v.x * 4 + s, v.y * 4, v.z * 4);
    // Flatten a few faces so it reads as split rock, not a balloon.
    for (let f = 0; f < 6; f++) {
      const a = f * 2.4 + s;
      const y = Math.sin(f * 1.7 + s) * 0.7;
      const c = Math.sqrt(1 - y * y);
      const d = (v.x * Math.cos(a) * c + v.y * y + v.z * Math.sin(a) * c) * k;
      if (d > 0.84) k *= 1 - (d - 0.84) * 0.75;
    }
    pos.setXYZ(i, v.x * k * r[0], v.y * k * r[1], v.z * k * r[2]);
  }
  g.deleteAttribute('uv');
  g.deleteAttribute('normal');
  const w = weld(g);
  const a = new THREE.Color(colors[0]);
  const b = new THREE.Color(colors[1]);
  const l = new THREE.Color(colors[2] ?? '#b9b46a');
  return new Part()
    .add(w, {
      grain: 'stone',
      rough: 0.92,
      tint: (p, n, c) => {
        c.copy(a).lerp(b, 0.5 + 0.5 * noise3(p.x * 5 + s, p.y * 5, p.z * 5));
        const q = noise3(p.x * 8 + s * 2, p.y * 8, p.z * 8);
        if (q > 1 - lichen * 2 && n.y > -0.2) c.lerp(l, 0.8);
      },
    })
    .build();
}

/** Merge coincident vertices and give them smooth normals. */
export function weld(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const pos = g.getAttribute('position');
  const map = new Map<string, number>();
  const out: number[] = [];
  const idx: number[] = [];
  const n = g.index ? g.index.count : pos.count;
  for (let i = 0; i < n; i++) {
    const v = g.index ? g.index.getX(i) : i;
    const x = pos.getX(v);
    const y = pos.getY(v);
    const z = pos.getZ(v);
    const key = `${Math.round(x * 2e4)},${Math.round(y * 2e4)},${Math.round(z * 2e4)}`;
    let k = map.get(key);
    if (k === undefined) {
      k = out.length / 3;
      map.set(key, k);
      out.push(x, y, z);
    }
    idx.push(k);
  }
  const w = new THREE.BufferGeometry();
  w.setAttribute('position', new THREE.Float32BufferAttribute(out, 3));
  w.setIndex(idx);
  w.computeVertexNormals();
  return w;
}

/** Rows of hanging yarn, for shaggy bodies and fringes. */
export function fringe(
  p: Part,
  o: {
    count: number;
    at: (i: number, r: () => number) => { p: V3; dir: V3; len: number; color: ColorIn };
    width: number;
    rand: () => number;
    sway?: number;
    segs?: number;
  },
): void {
  for (let i = 0; i < o.count; i++) {
    const s = o.at(i, o.rand);
    const [x, y, z] = s.p;
    const [dx, dy, dz] = s.dir;
    const L = s.len;
    const c = (o.rand() - 0.5) * 0.25 * L;
    p.add(
      tube(
        [
          [x, y, z],
          [x + dx * L * 0.4 + c * 0.4, y + dy * L * 0.4 - L * 0.05, z + dz * L * 0.4],
          [x + dx * L * 0.62 + c, y + dy * L * 0.62 - L * 0.38, z + dz * L * 0.62 + c * 0.5],
        ],
        (t) => o.width * (1 - 0.75 * t * t),
        { segs: o.segs ?? 5, rows: 4 },
      ),
      { color: s.color, grain: 'wool', rough: 0.95, swayFn: (q) => (o.sway ?? 0) * Math.min(1, Math.hypot(q.x - x, q.y - y, q.z - z) / L) },
    );
  }
}
