// 第98章：シミュレーション最適化（近距離=高精度 / 中距離=簡易 / 遠距離=統計的）
import { SIZE, CHUNK } from './world.js';

export const CHUNKS = SIZE / CHUNK;
export const TIER = { NEAR: 0, MID: 1, FAR: 2 };
export const TIER_INTERVAL = [1, 4, 16];

export class LODScheduler {
  constructor() {
    this.acc = new Float64Array(CHUNKS * CHUNKS); // 未処理のゲーム時間
    this.tick = 0;
    this.cellsCache = [];
    for (let c = 0; c < CHUNKS * CHUNKS; c++) {
      const cx = c % CHUNKS, cy = (c / CHUNKS) | 0, cells = [];
      for (let y = 0; y < CHUNK; y++) for (let x = 0; x < CHUNK; x++) cells.push((cy * CHUNK + y) * SIZE + cx * CHUNK + x);
      this.cellsCache.push(Int32Array.from(cells));
    }
  }
  tierOf(chunk, pcx, pcy) {
    const cx = chunk % CHUNKS, cy = (chunk / CHUNKS) | 0;
    const d = Math.max(Math.abs(cx - pcx), Math.abs(cy - pcy));
    return d <= 1 ? TIER.NEAR : d <= 3 ? TIER.MID : TIER.FAR;
  }
  // 各チャンクに時間を積み、間隔に達したものだけ返す
  collect(dt, playerCellX, playerCellY) {
    this.tick++;
    const pcx = Math.floor(playerCellX / CHUNK), pcy = Math.floor(playerCellY / CHUNK);
    const out = [];
    for (let c = 0; c < this.acc.length; c++) {
      this.acc[c] += dt;
      const tier = this.tierOf(c, pcx, pcy);
      if ((this.tick + c) % TIER_INTERVAL[tier] === 0) { out.push({ chunk: c, tier, dt: this.acc[c], cells: this.cellsCache[c] }); this.acc[c] = 0; }
    }
    return out;
  }
  chunkOfPos(x, z, cell) { return Math.floor(z / cell / CHUNK) * CHUNKS + Math.floor(x / cell / CHUNK); }
}
