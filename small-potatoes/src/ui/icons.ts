import * as THREE from 'three';
import { HERBS, TUBERS } from '../content';
import { leafMat, plantGeo } from '../world/plants';
import { faceMat, skinMat, tuberGeo } from '../world/tubers';

/** Small pictures of every ingredient, rendered from the same models the game uses. */
export function renderIcons(gl: THREE.WebGLRenderer): Map<string, string> {
  const S = 128;
  const rt = new THREE.WebGLRenderTarget(S, S, { samples: 4 });
  const scene = new THREE.Scene();
  const key = new THREE.DirectionalLight(0xfff0d8, 4.2);
  key.position.set(-1, 2, 2);
  const cam = new THREE.PerspectiveCamera(24, 1, 0.01, 10);
  scene.add(key, new THREE.HemisphereLight(0xcfe2ff, 0x8a6a4a, 2.1));
  const out = new Map<string, string>();
  const px = new Uint8Array(S * S * 4);
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = S;
  const g = canvas.getContext('2d')!;
  const snap = (id: string, o: THREE.Object3D, r: number, y = 0) => {
    scene.add(o);
    cam.position.set(0, y + r * 1.6, r * 5.4);
    cam.lookAt(0, y, 0);
    gl.setRenderTarget(rt);
    gl.setClearColor(0, 0);
    gl.clear();
    gl.render(scene, cam);
    gl.readRenderTargetPixels(rt, 0, 0, S, S, px);
    const img = g.createImageData(S, S);
    for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
      const a = ((S - 1 - j) * S + i) * 4;
      const b = (j * S + i) * 4;
      const al = px[a + 3]! / 255;
      for (let k = 0; k < 3; k++) img.data[b + k] = 255 * Math.min(1, (al ? px[a + k]! / 255 / al : 0) ** (1 / 2.2));
      img.data[b + 3] = px[a + 3]!;
    }
    g.putImageData(img, 0, 0);
    out.set(id, canvas.toDataURL());
    scene.remove(o);
  };
  for (const t of TUBERS) {
    const o = new THREE.Group();
    const k = 0.2 / Math.max(t.shape.len, t.shape.w * 1.4);
    const a = new THREE.Mesh(tuberGeo(t, 0, 1, 0.9), skinMat);
    a.position.set(-0.02, 0.035, -0.05);
    a.rotation.set(0.2, 0.45, 0.32);
    const b = new THREE.Mesh(tuberGeo(t, 0, 0.5, 0.9), [skinMat, faceMat(t)]);
    b.rotation.set(0, -0.95, 0.12);
    b.position.set(0.045, -0.055, 0.07);
    o.add(a, b);
    o.scale.setScalar(k);
    snap(t.id, o, 0.135);
  }
  for (const h of HERBS) snap(h.id, new THREE.Mesh(plantGeo(h.plant, h.leaf, h.flower, 5, true), leafMat), 0.33, 0.2);
  gl.setRenderTarget(null);
  rt.dispose();
  return out;
}
