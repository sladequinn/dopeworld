import * as THREE from 'three';

/**
 * One atlas holds every woven or printed surface. Each strip spans the full width so it can repeat
 * around a body; patterns are drawn on a coarse grid of "stitches" so they read as weaving.
 */
const W = 1024;
const H = 1664;
const LAYOUT = [
  ['white', 48],
  ['lliclla', 160],
  ['poncho', 160],
  ['hem', 64],
  ['chumpi', 160],
  ['scarf', 64],
  ['chullo', 128],
  ['kerchief', 96],
  ['shell', 160],
  ['denim', 96],
  ['blanket', 128],
  ['flyer', 336],
] as const;
export type StripName = (typeof LAYOUT)[number][0];

const pixels = {} as Record<StripName, [number, number]>;
export const STRIPS = {} as Record<StripName, [number, number]>;
{
  let y = 0;
  for (const [name, h] of LAYOUT) {
    pixels[name] = [y, h];
    STRIPS[name] = [1 - (y + h - 1.5) / H, 1 - (y + 1.5) / H];
    y += h + 4;
  }
}
export const WHITE_UV: [number, number] = [0.5, (STRIPS.white[0] + STRIPS.white[1]) / 2];

export const DYE = {
  cochineal: '#b3203a',
  wine: '#6d1530',
  magenta: '#d8337f',
  marigold: '#f2a51f',
  turquoise: '#1fb0a8',
  teal: '#0f6f78',
  cream: '#f3e6c8',
  indigo: '#2b2f6b',
  moss: '#5d8a3a',
  black: '#231a20',
  brown: '#6b4630',
  alpaca: '#a87c52',
};

type Motif = (x: number, y: number, n: number) => number;
// Motifs work on a tile n stitches wide; the return value picks a color.
const MOTIF: Record<string, Motif> = {
  diamond: (x, y, n) => {
    const d = Math.abs((x % n) - n / 2 + 0.5) + Math.abs(y - n / 2 + 0.5);
    return d < n * 0.14 ? 2 : d < n * 0.3 ? 0 : d < n * 0.46 ? 1 : 0;
  },
  zigzag: (x, y, n) => {
    const t = Math.abs((x % n) - n / 2);
    return Math.abs(t - y * 0.5 - 0.5) < 1.2 ? 1 : Math.abs(t - y * 0.5 - 0.5 + n / 4) < 1 ? 2 : 0;
  },
  steps: (x, y, n) => {
    const t = Math.floor(Math.abs((x % n) - n / 2 + 0.5) / 2) * 2;
    return y < n - 2 - t * 1.6 ? 1 : y < n + 1 - t * 1.6 ? 2 : 0;
  },
  hook: (x, y, n) => {
    const q = x % n;
    const m = n - 1;
    const on =
      (y === 1 && q > 1 && q < m - 1) ||
      (q === 2 && y > 0 && y < n / 2) ||
      (y === Math.floor(n / 2) && q > 1 && q < m - 1) ||
      (q === m - 2 && y >= n / 2 && y < m) ||
      (y === m - 1 && q > 1 && q < m - 1);
    return on ? 1 : 0;
  },
  comb: (x, y, n) => (y < n * 0.35 || x % 4 < 2 ? 1 : 0),
  dots: (x, y) => ((x + (y >> 1) * 2) % 4 < 2 && y % 2 === 0 ? 1 : 0),
  plain: () => 0,
};

let atlas: THREE.CanvasTexture | undefined;

export function textileAtlas(): THREE.CanvasTexture {
  if (atlas) return atlas;
  const cv = document.createElement('canvas');
  cv.width = W;
  cv.height = H;
  const g = cv.getContext('2d', { willReadFrequently: true })!;
  const px = (c: string, x: number, y: number, w: number, h: number) => {
    g.fillStyle = c;
    g.fillRect(x, y, w, h);
  };
  const S = 4;

  /** Bands stacked down a strip (or across it, when `across`). */
  const weave = (
    strip: StripName,
    bands: [motif: string, stitches: number, colors: string[]][],
    across = false,
  ) => {
    const [y0, h] = pixels[strip];
    let o = 0;
    const span = across ? W / S : h / S;
    let bi = 0;
    while (o < span) {
      const [m, n, cols] = bands[bi++ % bands.length]!;
      const f = MOTIF[m]!;
      const len = across ? h / S : W / S;
      const tile = m === 'plain' ? n : Math.max(4, n);
      const fit = across ? tile : W / S / Math.round(W / S / tile);
      for (let i = 0; i < len; i++)
        for (let j = 0; j < n && o + j < span; j++) {
          const c = cols[f(Math.floor((i * tile) / fit), j, tile)] ?? cols[0]!;
          if (across) px(c, (o + j) * S, y0 + i * S, S, S);
          else px(c, i * S, y0 + (o + j) * S, S, S);
        }
      o += n;
    }
    // Yarn shading: every stitch gets a lit and a shaded edge.
    for (let i = 0; i < W / S; i++)
      for (let j = 0; j < h / S; j++) {
        const v = ((i * 7919 + j * 104729) % 97) / 97;
        px(v > 0.5 ? `rgba(255,240,215,${(v - 0.5) * 0.22})` : `rgba(20,5,20,${(0.5 - v) * 0.3})`, i * S, y0 + j * S, S, S);
        px('rgba(20,5,20,.16)', i * S, y0 + j * S + S - 1, S, 1);
        if ((i + j) % 2) px('rgba(255,245,225,.10)', i * S, y0 + j * S, S - 1, 1);
      }
  };

  const { cochineal, wine, magenta, marigold, turquoise, teal, cream, indigo, moss, black, brown, alpaca } = DYE;
  px('#ffffff', 0, pixels.white[0], W, pixels.white[1] + 4);
  weave('lliclla', [
    ['plain', 2, [marigold]],
    ['diamond', 11, [cochineal, cream, marigold]],
    ['plain', 1, [cream]],
    ['plain', 4, [magenta]],
    ['zigzag', 8, [indigo, turquoise, cream]],
    ['plain', 3, [magenta]],
    ['plain', 1, [marigold]],
  ]);
  weave(
    'poncho',
    [
      ['plain', 9, [wine]],
      ['plain', 1, [cream]],
      ['plain', 2, [marigold]],
      ['diamond', 12, [black, cream, cochineal]],
      ['plain', 2, [marigold]],
      ['plain', 1, [cream]],
      ['plain', 9, [wine]],
      ['plain', 2, [alpaca]],
      ['plain', 5, [brown]],
      ['plain', 2, [alpaca]],
    ],
    true,
  );
  weave('hem', [
    ['plain', 1, [marigold]],
    ['steps', 9, [indigo, turquoise, cream]],
    ['plain', 2, [magenta]],
    ['dots', 2, [cream, cochineal]],
    ['plain', 2, [marigold]],
  ]);
  weave('chumpi', [
    ['plain', 2, [cream]],
    ['comb', 4, [teal, turquoise]],
    ['plain', 1, [marigold]],
    ['zigzag', 9, [cochineal, marigold, cream]],
    ['plain', 1, [cream]],
    ['diamond', 14, [teal, turquoise, marigold]],
    ['plain', 1, [cream]],
    ['zigzag', 9, [cochineal, marigold, cream]],
  ]);
  weave('scarf', [
    ['plain', 3, [cochineal]],
    ['dots', 2, [cochineal, cream]],
    ['plain', 3, [cochineal]],
    ['plain', 1, [marigold]],
  ]);
  weave('chullo', [
    ['plain', 3, [cochineal]],
    ['steps', 9, [cochineal, marigold, cream]],
    ['plain', 1, [cream]],
    ['hook', 9, [turquoise, cream]],
    ['plain', 1, [cream]],
    ['diamond', 9, [cochineal, marigold, cream]],
  ]);
  weave('kerchief', [
    ['plain', 2, [cream]],
    ['plain', 3, [turquoise]],
    ['hook', 9, [magenta, cream]],
    ['plain', 3, [turquoise]],
    ['plain', 2, [marigold]],
    ['plain', 5, [magenta]],
  ]);
  weave('blanket', [
    ['plain', 4, [cream]],
    ['plain', 2, [brown]],
    ['zigzag', 8, [alpaca, cream, brown]],
    ['plain', 2, [brown]],
    ['plain', 4, [cream]],
    ['plain', 2, [moss]],
    ['diamond', 10, [cream, brown, cochineal]],
  ]);

  shell(g, ...pixels.shell);
  denim(g, ...pixels.denim);
  flyer(g, ...pixels.flyer);

  atlas = new THREE.CanvasTexture(cv);
  atlas.colorSpace = THREE.SRGBColorSpace;
  atlas.wrapS = THREE.RepeatWrapping;
  atlas.wrapT = THREE.ClampToEdgeWrapping;
  atlas.anisotropy = 8;
  return atlas;
}

/** A 1990s windbreaker: colour-blocked nylon with squiggles and confetti. */
function shell(g: CanvasRenderingContext2D, y: number, h: number): void {
  g.save();
  g.beginPath();
  g.rect(0, y, W, h);
  g.clip();
  g.fillStyle = '#12a6a4';
  g.fillRect(0, y, W, h);
  for (let i = 0; i < 2; i++) {
    const x = i * 512;
    g.fillStyle = '#5b2a9d';
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + 512, y);
    g.lineTo(x + 512, y + h * 0.3);
    g.lineTo(x + 384, y + h * 0.48);
    g.lineTo(x + 256, y + h * 0.3);
    g.lineTo(x + 128, y + h * 0.48);
    g.lineTo(x, y + h * 0.3);
    g.fill();
    g.strokeStyle = '#ff3d9a';
    g.lineWidth = 13;
    g.beginPath();
    g.moveTo(x, y + h * 0.36);
    for (const [a, b] of [[128, 0.54], [256, 0.36], [384, 0.54], [512, 0.36]] as const) g.lineTo(x + a, y + h * b);
    g.stroke();
  }
  const C = ['#ffe14a', '#ff3d9a', '#ffffff', '#5b2a9d'];
  for (let i = 0; i < 46; i++) {
    const x = (i * 197) % W;
    const yy = y + h * (0.62 + 0.32 * (((i * 53) % 29) / 29));
    g.fillStyle = g.strokeStyle = C[i % 4]!;
    g.lineWidth = 5;
    g.beginPath();
    if (i % 3 === 0) {
      g.moveTo(x, yy);
      for (let k = 1; k < 5; k++) g.lineTo(x + k * 8, yy + (k % 2 ? -9 : 3));
      g.stroke();
    } else if (i % 3 === 1) {
      g.arc(x, yy, 6, 0, 7);
      g.fill();
    } else {
      g.moveTo(x, yy + 7);
      g.lineTo(x + 8, yy - 7);
      g.lineTo(x + 16, yy + 7);
      g.fill();
    }
  }
  g.restore();
}

function denim(g: CanvasRenderingContext2D, y: number, h: number): void {
  g.save();
  g.beginPath();
  g.rect(0, y, W, h);
  g.clip();
  g.fillStyle = '#7fa3cc';
  g.fillRect(0, y, W, h);
  for (let i = 0; i < 900; i++) {
    const x = (i * 389) % W;
    const yy = y + ((i * 211) % h);
    g.fillStyle = i % 3 ? `rgba(226,238,250,${0.1 + (i % 7) * 0.05})` : 'rgba(50,85,140,.28)';
    g.beginPath();
    g.ellipse(x, yy, 6 + (i % 11), 3 + (i % 5), i, 0, 7);
    g.fill();
  }
  g.restore();
}

/** Front page in the left half, coupons on the back in the right half. */
function flyer(g: CanvasRenderingContext2D, y: number, h: number): void {
  g.save();
  g.translate(0, y);
  g.fillStyle = '#fff6da';
  g.fillRect(0, 0, W, h + 4);
  g.textAlign = 'center';
  g.fillStyle = '#d4202c';
  g.fillRect(0, 0, 512, 66);
  g.fillStyle = '#fff';
  g.font = '900 46px Arial, Helvetica, sans-serif';
  g.fillText('VALUE BARN', 256, 50);
  g.fillStyle = '#1b3f8f';
  g.font = 'bold 20px Arial, Helvetica, sans-serif';
  g.fillText('PRICES GOOD NOV. 13 - 24, 1994', 256, 92);

  g.save();
  g.translate(140, 208);
  g.rotate(-0.42);
  g.fillStyle = '#b4541c';
  g.beginPath();
  g.moveTo(-128, 6);
  g.bezierCurveTo(-80, -70, 40, -76, 128, -4);
  g.bezierCurveTo(60, 62, -60, 72, -128, 6);
  g.fill();
  g.fillStyle = '#e8873a';
  g.beginPath();
  g.ellipse(-8, -14, 78, 26, 0.02, 0, 7);
  g.fill();
  g.strokeStyle = '#8c3d12';
  g.lineWidth = 4;
  for (const [a, b] of [[-60, 14], [0, 26], [50, 8], [-20, -30]] as const) {
    g.beginPath();
    g.moveTo(a, b);
    g.lineTo(a + 22, b + 3);
    g.stroke();
  }
  g.restore();

  g.fillStyle = '#ffd91a';
  g.beginPath();
  for (let i = 0; i < 28; i++) {
    const r = i % 2 ? 92 : 120;
    const a = (i / 28) * Math.PI * 2;
    g.lineTo(382 + Math.cos(a) * r, 214 + Math.sin(a) * r * 0.92);
  }
  g.fill();
  g.fillStyle = '#d4202c';
  g.font = '900 62px Arial Black, Arial, sans-serif';
  g.fillText('YAMS', 382, 212);
  g.font = '900 42px Arial, Helvetica, sans-serif';
  g.fillText('39¢ lb', 382, 256);
  g.fillStyle = '#1b3f8f';
  g.font = 'italic bold 22px Arial, Helvetica, sans-serif';
  g.fillText('"They\'re yams!"', 128, 322);

  g.font = 'bold 26px Arial, Helvetica, sans-serif';
  const ads: [string, string, string][] = [
    ['CREAMED CORN', '3 / $1', '#f4d35e'],
    ['MARSHMALLOWS', '79¢', '#f7b7cf'],
    ['CAN O\' GRAVY', '2 / $1', '#cba16f'],
    ['LITE MAYO', '$1.99', '#a9d6e5'],
  ];
  ads.forEach(([a, b, c], i) => {
    const x = 540 + (i % 2) * 236;
    const yy = 22 + (i >> 1) * 152;
    g.fillStyle = c;
    g.fillRect(x, yy, 220, 134);
    g.strokeStyle = '#444';
    g.lineWidth = 3;
    g.setLineDash([10, 7]);
    g.strokeRect(x, yy, 220, 134);
    g.fillStyle = '#222';
    g.font = 'bold 23px Arial, Helvetica, sans-serif';
    g.fillText(a, x + 110, yy + 42);
    g.fillStyle = '#d4202c';
    g.font = '900 46px Arial, Helvetica, sans-serif';
    g.fillText(b, x + 110, yy + 100);
  });
  g.restore();
}
