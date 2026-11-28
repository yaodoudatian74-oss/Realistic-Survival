// 第70章：身体シミュレーション / 第72章：睡眠と休息
// 病気・ケガ・死亡は存在しない。数値が尽きても「動きが重くなる」だけで罰則はない。
import { clamp } from '../core/rng.js';

export class Body {
  constructor() {
    this.hunger = 85;      // 満腹度 0..100
    this.hydration = 90;   // 水分 0..100
    this.coreTemp = 37.0;  // 体温 ℃
    this.stamina = 100;
    this.fatigue = 0;      // 疲労 0..100
    this.sleepNeed = 10;   // 眠気 0..100
    this.dirt = 0;
    this.wetness = 0;      // 衣服の濡れ 0..1
    this.satisfaction = 50;
    this.carried = 0;      // 所持重量 kg
    this.capacity = 25;
    this.insulation = 1.0; // 衣服の clo 値
    this.sleeping = false;
    this.sleepQuality = 0;
  }
  // 体感温度：風冷え・濡れ・衣服の断熱
  apparentTemp(airT, wind) {
    const chill = airT < 15 ? Math.sqrt(Math.max(0, wind)) * 1.6 : 0;
    return airT - chill - this.wetness * 6 * (1 - Math.min(1, this.insulation / 3)) + this.insulation * 4;
  }
  comfort(airT, wind) {
    const a = this.apparentTemp(airT, wind);
    return clamp(100 - Math.abs(a - 22) * 4 - this.wetness * 30 - this.dirt * 0.2 - this.fatigue * 0.2, 0, 100);
  }
  // 睡眠の質（ベッド快適度・室温・明るさ・騒音）
  static sleepQuality({ bed = 0.3, roomTemp = 18, light = 0, noise = 0 }) {
    const t = clamp(1 - Math.abs(roomTemp - 18) / 15, 0, 1);
    return clamp(bed * 0.45 + t * 0.35 + (1 - light) * 0.1 + (1 - noise) * 0.1, 0, 1);
  }
  get overloaded() { return this.carried > this.capacity; }
  // 移動速度係数（罰則は速度低下のみ）
  speedFactor(settings) {
    let f = 1;
    if (settings.hunger && this.hunger <= 0) f *= 0.7;
    if (settings.thirst && this.hydration <= 0) f *= 0.7;
    if (settings.fatigue) f *= 1 - this.fatigue / 300;
    if (settings.carryWeight && this.overloaded) f *= clamp(1 - (this.carried - this.capacity) / this.capacity, 0.35, 1);
    if (settings.bodyTemperature && (this.coreTemp < 35.5 || this.coreTemp > 38.8)) f *= 0.8;
    return clamp(f, 0.3, 1);
  }
  // dt: ゲーム秒。activity: 0=静止,1=歩行,2=走行,3=重作業。slope: 上り勾配
  update(dt, env, settings, mult) {
    const h = dt / 3600;
    const act = env.activity ?? 0, slope = Math.max(0, env.slope ?? 0);
    const work = 1 + act * 0.5 + slope * 4 + (settings.carryWeight ? this.carried / 40 : 0);
    if (settings.hunger) this.hunger = clamp(this.hunger - (100 / 48) * h * mult * work, 0, 100);
    if (settings.thirst) this.hydration = clamp(this.hydration - (100 / 26) * h * mult * work * (env.airTemp > 28 ? 1.6 : 1), 0, 100);
    const a = this.apparentTemp(env.airTemp, env.wind);
    if (settings.bodyTemperature) {
      const target = 37 + clamp((a - 22) * 0.06, -3, 2.5) + act * 0.15;
      this.coreTemp += (target - this.coreTemp) * clamp(h * 1.5, 0, 1);
    } else this.coreTemp = 37;
    // スタミナ：走行・上り坂で消費、休憩で回復
    const drain = act >= 2 ? 25 : act === 3 ? 15 : 0;
    const regen = (act === 0 ? 30 : 12) * (settings.hunger && this.hunger <= 0 ? 0.5 : 1);
    const rs = dt / 60; // スタミナは分単位
    this.stamina = clamp(this.stamina + (regen - drain - slope * 40) * rs * (act ? 1 : 1), 0, 100);
    if (settings.fatigue) this.fatigue = clamp(this.fatigue + (act > 0 ? (0.8 * work) : -3 - (env.resting ?? 0) * 6) * h * mult, 0, 100);
    if (settings.sleep && !this.sleeping) this.sleepNeed = clamp(this.sleepNeed + (100 / 17) * h * mult, 0, 100);
    // 汚れと濡れ
    if (env.mud && act > 0) this.dirt = clamp(this.dirt + 6 * h * 60 / 60, 0, 100);
    if (env.rain > 0.05 && !env.sheltered) this.wetness = clamp(this.wetness + env.rain * h * 2, 0, 1);
    if (env.inWater) this.wetness = 1;
    const dry = Math.max(0.05, (env.airTemp + 10) / 40) * (1 + env.wind / 8);
    if (!(env.rain > 0.05) && !env.inWater) this.wetness = clamp(this.wetness - dry * h * 0.8, 0, 1);
    this.satisfaction = clamp(this.satisfaction - 2 * h, 0, 100);
  }
  nap(hours = 1) { this.fatigue = clamp(this.fatigue - hours * 8, 0, 100); this.sleepNeed = clamp(this.sleepNeed - hours * 6, 0, 100); this.stamina = 100; }
  sleep(hours, quality) {
    this.sleepQuality = quality;
    this.sleepNeed = clamp(this.sleepNeed - hours * 12.5 * (0.4 + quality * 0.6), 0, 100);
    this.fatigue = clamp(this.fatigue - hours * 10 * (0.4 + quality * 0.6), 0, 100);
    this.stamina = 100;
  }
  eat(food) {
    this.hunger = clamp(this.hunger + (food.calories ?? 20), 0, 100);
    this.hydration = clamp(this.hydration + (food.water ?? 0), 0, 100);
    this.satisfaction = clamp(this.satisfaction + (food.taste ?? 10), 0, 100);
  }
  drink(amount = 25) { this.hydration = clamp(this.hydration + amount, 0, 100); }
  wash() { this.dirt = 0; this.wetness = 1; }
  toJSON() { return { ...this }; }
  static fromJSON(o) { return Object.assign(new Body(), o); }
}
