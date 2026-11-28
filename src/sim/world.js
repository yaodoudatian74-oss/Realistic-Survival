// 第93章：ワールド生成 / 第47章：地層 / 第54章：鉱脈 / 第85章：地下水脈
import { fbm, ridged, valueNoise, mulberry32, clamp } from '../core/rng.js';
import { ROCKS, ORES_EXT, rockFor } from './catalog.js';

export const SIZE = 256;          // セル数（一辺）
export const CELL = 2;            // 1セル = 2m（ワールド 512m 四方）
export const CHUNK = 32;          // チャンク一辺のセル数
export const BIOMES = ['森', '砂漠', '氷山', '平原'];
export const BIOME = { FOREST: 0, DESERT: 1, ICE: 2, PLAINS: 3 };
export const SOIL = { HUMUS: 0, LOAM: 1, CLAY: 2, SAND: 3, GRAVEL: 4, ROCK: 5 };
export const SOIL_NAMES = ['腐葉土', 'ローム', '粘土', '砂', '砂利', '岩盤'];
export const ORES = ['なし', '鉄鉱石', '銅鉱石', '石炭', '石英', '岩塩', 'スズ石', '閃亜鉛鉱', '方鉛鉱', '石墨', 'リン灰石', '硝石'];
// 土質パラメータ：透水性(m/s相当係数)、柔らかさ（足跡の深さ）、保水力
export const SOIL_PROPS = [
  { perm: 0.60, soft: 0.8, retention: 0.8, material: 'soil' },
  { perm: 0.40, soft: 0.6, retention: 0.6, material: 'soil' },
  { perm: 0.05, soft: 0.5, retention: 0.95, material: 'clay' },
  { perm: 0.95, soft: 0.9, retention: 0.15, material: 'sand' },
  { perm: 0.90, soft: 0.2, retention: 0.1, material: 'gravel' },
  { perm: 0.01, soft: 0.0, retention: 0.02, material: 'stone' },
];
// バイオームの年平均気温（海抜0m、℃）、季節振幅、日較差
export const BIOME_CLIMATE = [
  { base: 12, seasonal: 10, diurnal: 7, humidity: 0.7 },
  { base: 26, seasonal: 8, diurnal: 22, humidity: 0.12 },
  { base: -6, seasonal: 9, diurnal: 6, humidity: 0.5 },
  { base: 15, seasonal: 11, diurnal: 9, humidity: 0.5 },
];

export const idx = (x, y) => y * SIZE + x;

export function generateWorld(seed) {
  const N = SIZE * SIZE;
  const w = {
    seed,
    height: new Float32Array(N),
    baseHeight: null,
    biome: new Uint8Array(N),
    biomeWeight: new Float32Array(N * 4),
    topSoil: new Uint8Array(N),
    layers: new Float32Array(N * 3), // 表土厚, 粘土厚, 砂利厚（その下は岩盤）
    ore: new Uint8Array(N),
    oreDepth: new Float32Array(N),
    groundwater: new Float32Array(N), // 地下水位（地表からの深さ m）
    cave: new Uint8Array(N),          // 地下洞窟の有無（地下層マスク）
    rock: new Uint8Array(N),          // 地域の岩盤の岩石の種類（第54章）
    springs: [],
  };
  const s = seed >>> 0;
  // 気温場・湿潤場を生成し、順位（パーセンタイル）に変換して4バイオームの面積を安定させる
  const rawT = new Float32Array(N), rawW = new Float32Array(N);
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
    rawT[idx(x, y)] = fbm(x / SIZE * 2.2, y / SIZE * 2.2, s + 11, 4);
    rawW[idx(x, y)] = fbm(x / SIZE * 2.2 + 5, y / SIZE * 2.2 + 9, s + 23, 4);
  }
  const pT = percentile(rawT), pW = percentile(rawW);
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const i = idx(x, y);
      const nx = x / SIZE, ny = y / SIZE;
      const temp = pT[i], wet = pW[i];
      const wts = [
        Math.max(0, wet - 0.5) * 3 * (temp > 0.25 ? 1 : 0.3),
        Math.max(0, temp - 0.62) * 5 * Math.max(0, 0.6 - wet) * 5,
        Math.max(0, 0.24 - temp) * 9,
        0.3,
      ];
      const sum = wts.reduce((a, b) => a + b, 0);
      let best = 0;
      for (let b = 0; b < 4; b++) {
        w.biomeWeight[i * 4 + b] = wts[b] / sum;
        if (wts[b] > wts[best]) best = b;
      }
      w.biome[i] = best;
      // 地形：起伏 + 山脈（氷山域で強く）
      const bw = (b) => w.biomeWeight[i * 4 + b];
      const hills = fbm(nx * 4, ny * 4, s + 101, 6) * 18;
      const mountain = ridged(nx * 3, ny * 3, s + 202, 6) * (90 * bw(2) + 25 * bw(0) + 8 * bw(3));
      const dunes = (Math.sin((nx * 40 + fbm(nx * 3, ny * 3, s + 303, 3) * 6)) * 0.5 + 0.5) * 4 * bw(1);
      w.height[i] = 6 + hills + mountain + dunes;
      // 表土
      const b = best;
      w.topSoil[i] = b === BIOME.FOREST ? SOIL.HUMUS : b === BIOME.DESERT ? SOIL.SAND : b === BIOME.ICE ? SOIL.GRAVEL : SOIL.LOAM;
      const lv = fbm(nx * 8, ny * 8, s + 404, 3);
      w.layers[i * 3] = 0.3 + lv * (b === BIOME.DESERT ? 4 : 1.2);
      w.layers[i * 3 + 1] = 0.5 + fbm(nx * 6, ny * 6, s + 505, 3) * 2.5;
      w.layers[i * 3 + 2] = 0.5 + fbm(nx * 6, ny * 6, s + 606, 3) * 3;
      // 鉱脈：ノイズ閾値で帯状に
      const oreN = ridged(nx * 10, ny * 10, s + 707, 3);
      if (oreN > 0.62) {
        w.ore[i] = 1 + Math.floor(valueNoise(nx * 5, ny * 5, s + 808) * 4) % 4;
        w.oreDepth[i] = 2 + valueNoise(nx * 13, ny * 13, s + 909) * 6;
        if (best === BIOME.DESERT && valueNoise(nx * 9, ny * 9, s + 1212) > 0.45) w.ore[i] = 5; // 砂漠の岩塩層
        else { const k = valueNoise(nx * 11, ny * 11, s + 1313); if (k > 0.55) { const cand = ORES_EXT.map((o, j) => [o, j]).filter(([o]) => o[5].includes('FDIP'[best])); if (cand.length) w.ore[i] = 6 + cand[Math.floor((k - 0.55) / 0.45 * cand.length) % cand.length][1]; } }
      }
      w.groundwater[i] = 2 + (1 - wet) * 12;
      w.cave[i] = ridged(nx * 7, ny * 7, s + 1111, 3) > 0.7 ? 1 : 0;
      { const id = rockFor('FDIP'[best], valueNoise(nx * 3, ny * 3, s + 1414)); w.rock[i] = ROCKS.findIndex((r) => r[0] === id); }
    }
  }
  thermalErosion(w.height, 20);
  carveRivers(w, mulberry32(s ^ 0xabcdef));
  w.baseHeight = Float32Array.from(w.height);
  return w;
}

function percentile(a) {
  const order = Array.from(a.keys()).sort((p, q) => a[p] - a[q]);
  const out = new Float32Array(a.length);
  for (let r = 0; r < order.length; r++) out[order[r]] = r / (order.length - 1);
  return out;
}

// 第93章：地形の侵食（熱的侵食：安息角を超えた斜面が崩れる）
export function thermalErosion(h, iterations = 10, talus = 1.6) {
  const N = SIZE;
  for (let it = 0; it < iterations; it++) {
    for (let y = 1; y < N - 1; y++) {
      for (let x = 1; x < N - 1; x++) {
        const i = idx(x, y);
        let maxD = 0, mi = -1;
        for (const j of [i - 1, i + 1, i - N, i + N]) {
          const d = h[i] - h[j];
          if (d > maxD) { maxD = d; mi = j; }
        }
        if (maxD > talus) {
          const move = (maxD - talus) * 0.25;
          h[i] -= move; h[mi] += move;
        }
      }
    }
  }
}

// 第93章：河川網。高所の泉から最急降下で谷を刻む
function carveRivers(w, rnd) {
  const h = w.height;
  const count = 6;
  for (let r = 0; r < count; r++) {
    let bx = 0, by = 0, bh = -1;
    for (let k = 0; k < 40; k++) {
      const x = 8 + Math.floor(rnd() * (SIZE - 16)), y = 8 + Math.floor(rnd() * (SIZE - 16));
      if (w.biome[idx(x, y)] === BIOME.DESERT) continue;
      if (h[idx(x, y)] > bh) { bh = h[idx(x, y)]; bx = x; by = y; }
    }
    if (bh < 0) continue;
    w.springs.push({ x: bx, y: by, rate: 0.004 + rnd() * 0.004 });
    let x = bx, y = by;
    for (let step = 0; step < 600; step++) {
      const i = idx(x, y);
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const xx = x + dx, yy = y + dy;
        if (xx < 0 || yy < 0 || xx >= SIZE || yy >= SIZE) continue;
        const d = Math.abs(dx) + Math.abs(dy);
        h[idx(xx, yy)] -= d === 0 ? 1.2 : 0.6;
      }
      let nx = x, ny = y, nh = Infinity;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) {
        const xx = x + dx, yy = y + dy;
        if (xx < 1 || yy < 1 || xx >= SIZE - 1 || yy >= SIZE - 1) { nh = -1; break; }
        const hh = h[idx(xx, yy)] + rnd() * 0.3;
        if (hh < nh) { nh = hh; nx = xx; ny = yy; }
      }
      if (nh === -1) break;
      if (nh > h[i]) h[idx(nx, ny)] = h[i] - 0.05; // 窪地は掘り抜いて流路を確保
      x = nx; y = ny;
    }
  }
}

// 第93章：高度による気温変化（気温減率 6.5℃/km）
export function airTemperature(w, i, time, weather) {
  const c = blendClimate(w, i);
  const seasonal = -Math.cos(2 * Math.PI * (time.yearFrac - 0.1)) * c.seasonal * 0.9; // 夏に最大
  const diurnal = -Math.cos(2 * Math.PI * ((time.hour - 3) / 24)) * c.diurnal / 2;
  const lapse = -0.0065 * Math.max(0, w.height[i]);
  const cloud = weather ? -weather.cloudCover * c.diurnal * 0.25 : 0;
  return c.base + seasonal + diurnal + lapse + cloud;
}

export function blendClimate(w, i) {
  let base = 0, seasonal = 0, diurnal = 0, humidity = 0;
  for (let b = 0; b < 4; b++) {
    const k = w.biomeWeight[i * 4 + b];
    base += BIOME_CLIMATE[b].base * k;
    seasonal += BIOME_CLIMATE[b].seasonal * k;
    diurnal += BIOME_CLIMATE[b].diurnal * k;
    humidity += BIOME_CLIMATE[b].humidity * k;
  }
  return { base, seasonal, diurnal, humidity };
}

export function sampleHeight(w, wx, wy) {
  const fx = clamp(wx / CELL, 0, SIZE - 1.001), fy = clamp(wy / CELL, 0, SIZE - 1.001);
  const x = Math.floor(fx), y = Math.floor(fy), tx = fx - x, ty = fy - y;
  const h = w.height;
  const a = h[idx(x, y)], b = h[idx(x + 1, y)], c = h[idx(x, y + 1)], d = h[idx(x + 1, y + 1)];
  return a * (1 - tx) * (1 - ty) + b * tx * (1 - ty) + c * (1 - tx) * ty + d * tx * ty;
}

// 掘削：現在の深さに応じた地層から素材を返す
export function layerAt(w, i) {
  const dug = w.baseHeight[i] - w.height[i];
  const t = w.layers[i * 3], c = w.layers[i * 3 + 1], g = w.layers[i * 3 + 2];
  if (w.ore[i] && dug >= w.oreDepth[i] && dug < w.oreDepth[i] + 1.5) return { soil: SOIL.ROCK, ore: w.ore[i] };
  if (dug < t) return { soil: w.topSoil[i], ore: 0 };
  if (dug < t + c) return { soil: SOIL.CLAY, ore: 0 };
  if (dug < t + c + g) return { soil: SOIL.GRAVEL, ore: 0 };
  return { soil: SOIL.ROCK, ore: 0 };
}
