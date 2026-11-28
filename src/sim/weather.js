// 第51章：空気と風 / 第52章：雪と氷 / 第53章：砂漠 / 第82章：空 / 第83章：自然災害
import { SIZE, idx, BIOME, airTemperature } from './world.js';
import { clamp, mulberry32 } from '../core/rng.js';

export class Weather {
  constructor(world, seed = 1) {
    const N = SIZE * SIZE;
    this.world = world;
    this.rnd = mulberry32(seed ^ 0x5eed);
    this.pressure = 1013;   // hPa
    this.humidity = 0.55;   // 0..1 相対湿度（広域）
    this.cloudCover = 0.3;
    this.windDir = 0.8;     // rad（風が吹いていく方向）
    this.windSpeed = 3;     // m/s
    this.precip = 0;        // 0..1 降水強度（1 ≒ 20mm/h）
    this.sinceRain = 99;    // 時間
    this.snowSWE = new Float32Array(N);     // 積雪水量(m)
    this.snowDensity = new Float32Array(N).fill(100); // kg/m3
    this.events = [];
    this.fog = 0; this.rainbow = false; this.aurora = 0; this.sandstorm = false; this.lightningFlash = 0;
  }
  airTemp(time, i) { return airTemperature(this.world, i, time, this); }
  // 地形による風の遮蔽・加速（風上が高いと弱まり、尾根で強まる）
  localWind(i) {
    const x = i % SIZE, y = (i / SIZE) | 0;
    const ux = Math.round(x - Math.cos(this.windDir) * 6), uy = Math.round(y - Math.sin(this.windDir) * 6);
    if (ux < 0 || uy < 0 || ux >= SIZE || uy >= SIZE) return this.windSpeed;
    const dh = this.world.height[idx(ux, uy)] - this.world.height[i];
    const f = dh > 0 ? clamp(1 - dh / 15, 0.2, 1) : clamp(1 + -dh / 60, 1, 1.6);
    return this.windSpeed * f;
  }
  // 斜面の上昇気流（+）/下降気流（-）m/s
  verticalAir(i) {
    const x = i % SIZE, y = (i / SIZE) | 0;
    const dx = Math.cos(this.windDir), dy = Math.sin(this.windDir);
    const xa = clamp(Math.round(x + dx * 2), 0, SIZE - 1), ya = clamp(Math.round(y + dy * 2), 0, SIZE - 1);
    const slope = (this.world.height[idx(xa, ya)] - this.world.height[i]) / 4;
    return this.windSpeed * slope;
  }
  snowDepth(i) { return this.snowSWE[i] * 1000 / this.snowDensity[i]; }
  // 屋根の積雪荷重 N/m2（第57章 建築で使用）
  snowLoad(i) { return this.snowSWE[i] * 1000 * 9.81; }
  snowSpeedFactor(i) { const d = this.snowDepth(i); return clamp(1 - d * 1.2 * (1 - (this.snowDensity[i] - 100) / 500), 0.35, 1); }

  step(dt, time, ctx) {
    const hours = dt / 3600, days = dt / 86400, r = this.rnd;
    const s = ctx.settings;
    // 気圧：平均回帰ランダムウォーク（低気圧で雲と降水）
    this.pressure += (1013 - this.pressure) * 0.02 * hours + (r() - 0.5) * 2.2 * Math.sqrt(hours);
    this.pressure = clamp(this.pressure, 975, 1040);
    const low = clamp((1010 - this.pressure) / 25, 0, 1);
    this.humidity = clamp(this.humidity + ((0.45 + low * 0.5) - this.humidity) * 0.1 * hours, 0.05, 1);
    this.cloudCover += ((low * 0.9 + this.humidity * 0.3) - this.cloudCover) * 0.3 * Math.min(1, hours);
    this.cloudCover = clamp(this.cloudCover, 0, 1);
    const targetP = this.cloudCover > 0.65 ? (this.cloudCover - 0.65) / 0.35 : 0;
    this.precip += (targetP - this.precip) * Math.min(1, hours * 0.8);
    if (!s.disasters.heavyRain) this.precip = Math.min(this.precip, 0.5);
    this.sinceRain = this.precip > 0.05 ? 0 : this.sinceRain + hours;
    // 風：気圧傾度に比例 + ゆらぎ
    this.windDir += (r() - 0.5) * 0.2 * Math.sqrt(hours);
    let targetWind = 2 + low * 12 + Math.abs(this.pressure - 1013) * 0.1;
    if (!s.disasters.strongWind) targetWind = Math.min(targetWind, 10);
    this.windSpeed += (targetWind - this.windSpeed) * Math.min(1, hours * 0.5) + (r() - 0.5) * Math.sqrt(hours);
    this.windSpeed = clamp(this.windSpeed, 0, 30);

    // 降水・積雪・融雪（局所気温で雨/雪を判定）
    const rainM = this.precip * 0.02 * hours; // m（1で20mm/h）
    let melt = 0;
    const N = SIZE * SIZE;
    for (let i = 0; i < N; i++) {
      const T = ctx.airTemp(i);
      if (rainM > 0) {
        if (T < 1) { this.snowSWE[i] += rainM; this.snowDensity[i] = (this.snowDensity[i] * (this.snowSWE[i] - rainM) + 90 * rainM) / Math.max(1e-6, this.snowSWE[i]); }
        else ctx.water.depth[i] += rainM * 0.5, ctx.soil.addWater(i, rainM * 0.5);
      }
      if (this.snowSWE[i] > 0) {
        // 圧密：時間とともに密度上昇（最大 450）
        this.snowDensity[i] = Math.min(450, this.snowDensity[i] + 25 * days);
        if (T > 0) { // 度日法：3mm/℃/日
          const m = Math.min(this.snowSWE[i], 0.003 * T * days * (1 + this.precip));
          this.snowSWE[i] -= m; ctx.water.depth[i] += m; melt += m;
        }
        if (this.snowSWE[i] <= 1e-6) { this.snowSWE[i] = 0; this.snowDensity[i] = 100; }
      }
    }
    // 雪解け水・大雨による河川の増水（洪水）
    const boost = 1 + this.precip * 3 + melt * 50;
    ctx.water.springBoost = s.disasters.flood ? boost : Math.min(boost, 2);

    // 空の現象
    const sun = time.sunPosition();
    const hour = time.hour;
    this.fog = clamp((this.humidity - 0.7) * 3 * (hour > 4 && hour < 9 ? 1 : 0.2) * (this.windSpeed < 4 ? 1 : 0.2), 0, 1);
    this.rainbow = this.sinceRain > 0 && this.sinceRain < 0.6 && sun.altitude > 0.02 && sun.altitude < 0.7 && this.cloudCover < 0.7;
    const iceShare = ctx.playerBiomeWeight ? ctx.playerBiomeWeight[BIOME.ICE] : 0;
    this.aurora = sun.altitude < -0.2 && iceShare > 0.4 ? clamp(0.5 + Math.sin(time.t / 5000) * 0.5, 0, 1) : 0;
    const desertShare = ctx.playerBiomeWeight ? ctx.playerBiomeWeight[BIOME.DESERT] : 0;
    this.sandstorm = s.disasters.sandstorm && desertShare > 0.5 && this.windSpeed > 11;
    if (this.sandstorm) this.logEvent(time, '砂嵐');
    if (this.precip > 0.85 && s.disasters.heavyRain) this.logEvent(time, '大雨');
    if (this.windSpeed > 17 && s.disasters.strongWind) this.logEvent(time, '強風');
    if (this.precip > 0.6 && iceShare > 0.4 && this.windSpeed > 12 && s.disasters.blizzard) this.logEvent(time, '吹雪');
    // 落雷（強い降水時、確率的）
    this.lightningFlash = Math.max(0, this.lightningFlash - dt / 2);
    if (s.disasters.lightning && this.precip > 0.7 && r() < 0.02 * Math.min(hours * 60, 5)) {
      this.lightningFlash = 1;
      this.logEvent(time, '落雷');
      return { lightning: true };
    }
    return {};
  }
  logEvent(time, name) {
    const last = this.events[this.events.length - 1];
    if (last && last.name === name && time.t - last.t < 3600 * 3) return;
    this.events.push({ t: time.t, name });
    if (this.events.length > 50) this.events.shift();
  }
  // 雪崩：急斜面の厚い積雪が下へ移動（地形・建築物へ影響、生物のケガは発生しない）
  avalanche(cells) {
    const h = this.world.height; let moved = 0;
    for (const i of cells) {
      if (this.snowSWE[i] < 0.15) continue;
      const x = i % SIZE, y = (i / SIZE) | 0;
      let low = -1, dmax = 0;
      for (const j of [x > 0 ? i - 1 : -1, x < SIZE - 1 ? i + 1 : -1, y > 0 ? i - SIZE : -1, y < SIZE - 1 ? i + SIZE : -1]) {
        if (j < 0) continue;
        const d = h[i] - h[j];
        if (d > dmax) { dmax = d; low = j; }
      }
      if (low >= 0 && dmax > 2.2) { const m = this.snowSWE[i] * 0.6; this.snowSWE[i] -= m; this.snowSWE[low] += m; moved += m; }
    }
    return moved;
  }
}
