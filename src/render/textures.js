// 第87章：高精細テクスチャ（端末性能に合わせて解像度を自動選択するプロシージャル生成）
import * as THREE from '../../vendor/three.module.js';
import { valueNoise } from '../core/rng.js';

export function textureSizeFor(quality) {
  return { low: 512, medium: 1024, high: 2048, ultra: 4096 }[quality] ?? 1024;
}

// 土・砂・岩の細かな凹凸を表す詳細テクスチャ（タイル可能な多周波ノイズ）
export function makeDetailTexture(size, seed = 1) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  const g = c.getContext('2d'); const img = g.createImageData(size, size); const d = img.data;
  const period = 16;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    let v = 0, amp = 0.5, f = period / size, tot = 0;
    for (let o = 0; o < 6; o++) {
      const p = period * (1 << o);
      const nx = (x * f) % p, ny = (y * f) % p;
      v += amp * tileNoise(nx, ny, p, seed + o); tot += amp; amp *= 0.55; f *= 2;
    }
    v = v / tot;
    const grain = (valueNoise(x * 0.9, y * 0.9, seed + 99) - 0.5) * 0.25; // 砂粒レベル
    const k = Math.max(0, Math.min(255, (0.72 + (v - 0.5) * 0.6 + grain) * 255));
    const i = (y * size + x) * 4; d[i] = d[i + 1] = d[i + 2] = k; d[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
function tileNoise(x, y, p, seed) {
  const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
  const h = (a, b) => valueNoise(((a % p) + p) % p, ((b % p) + p) % p, seed);
  const s = (t) => t * t * (3 - 2 * t);
  const a = h(ix, iy), b = h(ix + 1, iy), c = h(ix, iy + 1), d = h(ix + 1, iy + 1);
  return a + (b - a) * s(fx) + (c - a) * s(fy) + (a - b - c + d) * s(fx) * s(fy);
}
// 樹皮（縦方向の繊維と割れ）
export function makeBarkTexture(size = 512) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  const g = c.getContext('2d'); const img = g.createImageData(size, size); const d = img.data;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const fiber = valueNoise(x * 0.25, y * 0.02, 7) * 0.6 + valueNoise(x * 0.9, y * 0.08, 8) * 0.4;
    const crack = Math.pow(1 - Math.abs(valueNoise(x * 0.06, y * 0.012, 9) * 2 - 1), 8);
    const k = (0.55 + fiber * 0.45 - crack * 0.5) * 255;
    const i = (y * size + x) * 4; d[i] = k * 0.62; d[i + 1] = k * 0.5; d[i + 2] = k * 0.38; d[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
// 雲（風で流れる）
export function makeCloudTexture(size = 512) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  const g = c.getContext('2d'); const img = g.createImageData(size, size); const d = img.data;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    let v = 0, a = 0.5, f = 8 / size;
    for (let o = 0; o < 5; o++) { v += a * tileNoise(x * f, y * f, 8 * (1 << o), 50 + o); a *= 0.5; f *= 2; }
    const i = (y * size + x) * 4; d[i] = d[i + 1] = d[i + 2] = 255; d[i + 3] = Math.max(0, Math.min(255, (v - 0.42) * 900));
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}
// 木目（年輪の縞と繊維）
export function makeWoodTexture(size = 512) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  const g = c.getContext('2d'); const img = g.createImageData(size, size); const d = img.data;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const warp = valueNoise(x * 0.01, y * 0.004, 21) * 18;
    const ring = Math.sin((y + warp) * 0.35) * 0.5 + 0.5;
    const fiber = valueNoise(x * 0.4, y * 0.02, 22);
    const k = 0.75 + ring * 0.15 + (fiber - 0.5) * 0.15;
    const i = (y * size + x) * 4; d[i] = d[i + 1] = d[i + 2] = Math.max(0, Math.min(255, k * 255)); d[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
