// 第64章：動物の身体表現 / 第65章：動物の生活AI / 第66章：畜産
// 戦闘・捕食・病気は実装しない（肉食動物も木の実・果実を食べ、他の動物を襲わない）。動物を傷つける操作は存在しない。
import { SIZE, CELL, idx, BIOME } from './world.js';
import { clamp, mulberry32 } from '../core/rng.js';

// [id, 名前, 体型, バイオーム(F森 D砂漠 I氷山 P平原 W水辺), 体長m, 体重kg, 歩行m/s, 走行m/s, 食性, 群れ, 活動(d昼 n夜 c薄明), 家畜, 生産物, 鳴き声Hz, 色, 特性]
const RAW = [
  ['cow', 'ウシ', 'quad', 'P', 2.4, 600, 1.1, 6, 'grass', 8, 'd', 1, 'milk', 140, 0x2b2b2b, ''],
  ['goat', 'ヤギ', 'quad', 'PI', 1.3, 60, 1.0, 6, 'browse', 6, 'd', 1, 'milk', 420, 0xd9d2c3, 'climb'],
  ['sheep', 'ヒツジ', 'quad', 'P', 1.3, 70, 1.0, 5, 'grass', 10, 'd', 1, 'wool', 380, 0xeeeae0, ''],
  ['alpaca', 'アルパカ', 'quad', 'PI', 1.6, 65, 1.1, 6, 'grass', 6, 'd', 1, 'wool', 500, 0xc8a27a, ''],
  ['horse', 'ウマ', 'quad', 'P', 2.4, 500, 1.6, 12, 'grass', 6, 'd', 1, '', 300, 0x7a4a2a, ''],
  ['donkey', 'ロバ', 'quad', 'PD', 2.0, 250, 1.3, 8, 'grass', 4, 'd', 1, '', 250, 0x8a8278, ''],
  ['pig', 'ブタ', 'quad', 'PF', 1.5, 150, 0.9, 4, 'omni_plant', 6, 'd', 1, '', 220, 0xe8b3a8, ''],
  ['rabbit', 'ウサギ', 'quad', 'PF', 0.4, 2, 0.8, 9, 'grass', 4, 'c', 1, '', 900, 0xb5a08a, 'burrow'],
  ['chicken', 'ニワトリ', 'bird', 'P', 0.5, 2.5, 0.6, 3, 'grain', 10, 'd', 1, 'egg', 800, 0xf3eee6, 'nest'],
  ['duck', 'アヒル', 'bird', 'PW', 0.6, 3, 0.6, 3, 'grain', 8, 'd', 1, 'egg', 600, 0xf7f7f2, 'swim,nest'],
  ['goose', 'ガチョウ', 'bird', 'PW', 0.9, 5, 0.7, 4, 'grass', 8, 'd', 1, 'egg', 500, 0xf0f0ea, 'swim,nest'],
  ['quail', 'ウズラ', 'bird', 'P', 0.18, 0.15, 0.5, 3, 'grain', 12, 'd', 1, 'egg', 1600, 0x8a6a4a, 'nest'],
  ['dog', 'イヌ', 'quad', 'PF', 1.0, 25, 1.4, 10, 'omni_plant', 1, 'd', 1, '', 450, 0xb07a3a, 'loyal'],
  ['cat', 'ネコ', 'quad', 'PF', 0.5, 4, 0.9, 8, 'omni_plant', 1, 'c', 1, '', 700, 0x9a8a7a, ''],
  ['bee', 'ミツバチ', 'insect', 'PF', 0.015, 0.0001, 3, 7, 'nectar', 30, 'd', 1, 'honey', 240, 0xe0b030, 'fly,pollinate'],
  ['deer', 'シカ', 'quad', 'F', 1.7, 80, 1.2, 14, 'browse', 6, 'c', 0, '', 600, 0x9a6a3a, ''],
  ['elk', 'ヘラジカ', 'quad', 'FI', 2.8, 450, 1.3, 13, 'browse', 3, 'c', 0, '', 350, 0x5a3a22, 'swim'],
  ['reindeer', 'トナカイ', 'quad', 'I', 2.0, 120, 1.3, 13, 'lichen', 15, 'd', 0, '', 300, 0x8a7a6a, 'migrate'],
  ['boar', 'イノシシ', 'quad', 'F', 1.5, 90, 1.0, 11, 'omni_plant', 5, 'c', 0, '', 250, 0x4a3a2a, ''],
  ['bison', 'バイソン', 'quad', 'P', 3.0, 800, 1.1, 13, 'grass', 15, 'd', 0, '', 120, 0x4a3020, ''],
  ['fox', 'キツネ', 'quad', 'FP', 0.7, 6, 1.1, 12, 'fruit', 1, 'c', 0, '', 800, 0xc8641e, 'burrow'],
  ['wolf', 'オオカミ', 'quad', 'FI', 1.4, 40, 1.3, 15, 'fruit', 6, 'c', 0, '', 380, 0x7a7a78, ''],
  ['bear', 'クマ', 'quad', 'F', 2.0, 250, 1.0, 12, 'fruit', 1, 'd', 0, '', 160, 0x3a2a1e, 'hibernate'],
  ['raccoon', 'アライグマ', 'quad', 'FW', 0.7, 7, 0.8, 7, 'fruit', 1, 'n', 0, '', 900, 0x777066, ''],
  ['squirrel', 'リス', 'quad', 'F', 0.25, 0.4, 1.0, 6, 'nut', 1, 'd', 0, '', 1500, 0xa0602a, 'climb,cache'],
  ['chipmunk', 'シマリス', 'quad', 'F', 0.15, 0.1, 1.0, 5, 'nut', 1, 'd', 0, '', 1800, 0x9a6a3a, 'burrow,cache'],
  ['hedgehog', 'ハリネズミ', 'quad', 'FP', 0.22, 0.8, 0.4, 1.5, 'fruit', 1, 'n', 0, '', 1200, 0x7a6a5a, 'hibernate'],
  ['beaver', 'ビーバー', 'quad', 'FW', 1.0, 20, 0.6, 3, 'bark', 4, 'n', 0, '', 500, 0x6a4a2a, 'swim,dam'],
  ['otter', 'カワウソ', 'quad', 'FW', 1.0, 9, 0.8, 4, 'plant_water', 4, 'd', 0, '', 1100, 0x5a4030, 'swim'],
  ['badger', 'アナグマ', 'quad', 'F', 0.8, 12, 0.7, 5, 'fruit', 3, 'n', 0, '', 400, 0x8a8a8a, 'burrow'],
  ['camel', 'ラクダ', 'quad', 'D', 3.0, 500, 1.2, 10, 'browse', 6, 'd', 1, 'milk', 200, 0xc8a46a, 'desert'],
  ['fennec', 'フェネック', 'quad', 'D', 0.4, 1.2, 1.0, 10, 'fruit', 2, 'n', 0, '', 1400, 0xe8d2a0, 'burrow'],
  ['tortoise', 'リクガメ', 'reptile', 'D', 0.5, 15, 0.08, 0.2, 'browse', 1, 'd', 0, '', 0, 0x8a7a4a, 'burrow'],
  ['lizard', 'トカゲ', 'reptile', 'DP', 0.3, 0.1, 0.5, 3, 'nectar', 1, 'd', 0, '', 0, 0xa89060, 'bask'],
  ['meerkat', 'ミーアキャット', 'quad', 'D', 0.3, 0.8, 0.8, 5, 'fruit', 12, 'd', 0, '', 1300, 0xc8aa7a, 'burrow,sentinel'],
  ['jerboa', 'トビネズミ', 'quad', 'D', 0.12, 0.06, 1.0, 6, 'seed', 1, 'n', 0, '', 2000, 0xd8b88a, 'burrow,hop'],
  ['oryx', 'オリックス', 'quad', 'D', 2.0, 200, 1.3, 15, 'browse', 10, 'c', 0, '', 300, 0xe8e0d0, 'desert'],
  ['arctic_fox', 'ホッキョクギツネ', 'quad', 'I', 0.6, 4, 1.0, 11, 'fruit', 1, 'd', 0, '', 900, 0xf4f4f4, 'burrow'],
  ['polar_bear', 'ホッキョクグマ', 'quad', 'I', 2.4, 450, 1.0, 10, 'plant_water', 1, 'd', 0, '', 140, 0xf2f0e6, 'swim'],
  ['snow_hare', 'カンジキウサギ', 'quad', 'I', 0.5, 1.5, 0.8, 12, 'browse', 1, 'c', 0, '', 1000, 0xf8f8f8, ''],
  ['mountain_goat', 'シロイワヤギ', 'quad', 'I', 1.5, 90, 0.9, 6, 'lichen', 6, 'd', 0, '', 380, 0xf0ece4, 'climb'],
  ['penguin', 'ペンギン', 'bird', 'IW', 0.7, 5, 0.3, 1, 'plant_water', 30, 'd', 0, '', 700, 0x1a1a1a, 'swim'],
  ['seal', 'アザラシ', 'quad', 'IW', 1.8, 90, 0.4, 1, 'plant_water', 8, 'd', 0, '', 300, 0x6a6a6a, 'swim'],
  ['walrus', 'セイウチ', 'quad', 'IW', 3.0, 1000, 0.3, 1, 'plant_water', 15, 'd', 0, '', 160, 0x8a6a5a, 'swim'],
  ['snowy_owl', 'シロフクロウ', 'bird', 'I', 0.6, 2, 0.5, 12, 'seed', 1, 'c', 0, '', 450, 0xf8f8f6, 'fly,nest'],
  ['ptarmigan', 'ライチョウ', 'bird', 'I', 0.35, 0.5, 0.5, 8, 'browse', 8, 'd', 0, '', 600, 0xf0f0ee, 'fly,nest'],
  ['eagle', 'ワシ', 'bird', 'IFP', 0.9, 5, 0.5, 20, 'fruit', 1, 'd', 0, '', 2200, 0x4a3420, 'fly,nest,soar'],
  ['hawk', 'タカ', 'bird', 'PD', 0.5, 1, 0.5, 18, 'fruit', 1, 'd', 0, '', 2500, 0x7a5a3a, 'fly,soar'],
  ['crow', 'カラス', 'bird', 'PF', 0.5, 0.5, 0.6, 12, 'seed', 6, 'd', 0, '', 900, 0x111111, 'fly,nest'],
  ['sparrow', 'スズメ', 'bird', 'PF', 0.15, 0.03, 0.5, 10, 'seed', 12, 'd', 0, '', 3500, 0x8a6a4a, 'fly,nest'],
  ['robin', 'コマドリ', 'bird', 'F', 0.14, 0.02, 0.5, 10, 'fruit', 2, 'd', 0, '', 3000, 0x9a5a3a, 'fly,nest'],
  ['swallow', 'ツバメ', 'bird', 'P', 0.17, 0.02, 0.5, 15, 'nectar', 6, 'd', 0, '', 3800, 0x1a2a4a, 'fly,nest,migrate'],
  ['crane', 'ツル', 'bird', 'PW', 1.3, 6, 0.8, 14, 'seed', 4, 'd', 0, '', 700, 0xeeeeee, 'fly,migrate'],
  ['heron', 'サギ', 'bird', 'W', 1.0, 1.5, 0.5, 12, 'plant_water', 1, 'd', 0, '', 600, 0xdcdcdc, 'fly'],
  ['swan', 'ハクチョウ', 'bird', 'WI', 1.4, 10, 0.5, 15, 'plant_water', 6, 'd', 0, '', 450, 0xfafafa, 'fly,swim,migrate'],
  ['woodpecker', 'キツツキ', 'bird', 'F', 0.25, 0.08, 0.5, 10, 'seed', 1, 'd', 0, '', 2000, 0x2a2a2a, 'fly,nest'],
  ['owl', 'フクロウ', 'bird', 'F', 0.5, 0.7, 0.5, 10, 'seed', 1, 'n', 0, '', 350, 0x7a6a5a, 'fly,nest'],
  ['flamingo', 'フラミンゴ', 'bird', 'DW', 1.3, 3, 0.6, 12, 'plant_water', 20, 'd', 0, '', 650, 0xf5a0b0, 'fly,swim'],
  ['frog', 'カエル', 'amphibian', 'WF', 0.08, 0.05, 0.3, 2, 'nectar', 6, 'n', 0, '', 600, 0x4a8a3a, 'swim,hop,hibernate'],
  ['turtle', 'カメ', 'reptile', 'W', 0.3, 2, 0.1, 0.4, 'plant_water', 3, 'd', 0, '', 0, 0x4a5a3a, 'swim,bask,hibernate'],
  ['butterfly', 'チョウ', 'insect', 'PF', 0.05, 0.0005, 1, 3, 'nectar', 1, 'd', 0, '', 0, 0xf0a020, 'fly,pollinate'],
  ['dragonfly', 'トンボ', 'insect', 'W', 0.07, 0.001, 2, 10, 'nectar', 1, 'd', 0, '', 0, 0x3a8ab0, 'fly'],
  ['firefly', 'ホタル', 'insect', 'WF', 0.015, 0.00003, 0.5, 1, 'nectar', 20, 'n', 0, '', 0, 0x8aa020, 'fly,glow'],
  ['hummingbird', 'ハチドリ', 'bird', 'FP', 0.09, 0.004, 1, 12, 'nectar', 1, 'd', 0, '', 4500, 0x2a9a6a, 'fly,pollinate,hover'],
];
export const ANIMAL_SPECIES = RAW.map(([id, name, plan, biomes, len, mass, walk, run, diet, herd, act, dom, product, voice, color, flags]) => ({
  id, name, plan, biomes: [...biomes].map((c) => ({ F: BIOME.FOREST, D: BIOME.DESERT, I: BIOME.ICE, P: BIOME.PLAINS, W: 'water' }[c])), len, mass, walk, run, diet, herd, act, domestic: !!dom, product, voice, color, flags: flags ? flags.split(',') : [],
  adultDays: Math.max(8, Math.round(Math.log10(mass + 1) * 25)), gestation: Math.max(4, Math.round(Math.log10(mass + 1) * 12)), lifespanYears: Math.round(4 + Math.log10(mass + 1) * 6),
}));
export const SPECIES_BY_ID = Object.fromEntries(ANIMAL_SPECIES.map((s) => [s.id, s]));
const FAV = { grass: ['hay', 'carrot', 'cabbage'], browse: ['apple', 'carrot', 'hay'], grain: ['wheat', 'corn', 'feed'], omni_plant: ['potato', 'apple', 'corn'], fruit: ['apple', 'nut', 'blueberry'], nut: ['nut', 'walnut', 'chestnut'], lichen: ['hay', 'carrot'], bark: ['branch', 'apple'], nectar: ['flower'], plant_water: ['cabbage', 'lettuce'], seed: ['wheat', 'sunflower'] };
const NAMES = ['ハナ', 'モモ', 'タロウ', 'クロ', 'シロ', 'チャチャ', 'ソラ', 'ユキ', 'コタロウ', 'ミルク', 'ポチ', 'ララ', 'リン', 'ハル', 'ナツ', 'アキ', 'フユ', 'ココ', 'マル', 'ゴン'];

export class AnimalSystem {
  constructor(sim) { this.sim = sim; this.list = []; this.nextId = 1; this.rnd = mulberry32((sim.seed ^ 0xa11a) >>> 0); this.version = 0; }
  spawn(spId, x, z, o = {}) {
    const sp = SPECIES_BY_ID[spId], r = this.rnd;
    const a = {
      id: this.nextId++, sp: spId, x, z, y: this.sim.heightAt(x, z), heading: r() * Math.PI * 2, speed: 0, state: 'idle', timer: 0,
      sex: r() < 0.5 ? 'f' : 'm', age: o.age ?? sp.adultDays * (1 + r() * 3), personality: { bold: r(), social: r(), curious: r() },
      fav: FAV[sp.diet][Math.floor(r() * FAV[sp.diet].length)], sleepStart: sp.act === 'n' ? 6 : sp.act === 'c' ? 11 : 20 + r() * 2, sleepHours: 6 + r() * 4,
      home: { x, z, r: 30 + sp.run * 6 }, favSpot: null, herd: o.herd ?? null, mother: o.mother ?? null,
      affection: o.affection ?? (sp.domestic ? 20 : 0), owner: o.owner ?? null, name: o.name ?? null, hunger: 30, thirst: 30, gestation: 0, lactating: 0,
      product: 0, wool: sp.product === 'wool' ? 0.5 : 0, brushed: 0, nest: null, migrating: false,
      anim: { breath: r() * 6, blink: r() * 4, ear: 0, tail: 0, gait: 0, head: 0, pose: 'stand' },
    };
    this.list.push(a); this.version++;
    return a;
  }
  // 初期個体群：バイオームごとに群れで配置
  populate(perBiome = 70) {
    const w = this.sim.world, r = this.rnd;
    for (const sp of ANIMAL_SPECIES) {
      if (sp.domestic && !['bee'].includes(sp.id) && !sp.flags.includes('desert')) continue; // 家畜は野生では少数
      const groups = sp.plan === 'insect' ? 3 : 2;
      for (let g = 0; g < groups; g++) {
        for (let tries = 0; tries < 60; tries++) {
          const cx = 4 + Math.floor(r() * (SIZE - 8)), cz = 4 + Math.floor(r() * (SIZE - 8)), i = idx(cx, cz);
          const water = this.sim.water.depth[i] > 0.05 || this.nearWater(cx, cz);
          const ok = sp.biomes.includes(w.biome[i]) && (!sp.biomes.includes('water') || water || sp.biomes.length > 1) && (sp.biomes.length !== 1 || sp.biomes[0] !== 'water' || water);
          if (!ok || this.sim.water.depth[i] > 0.3 && !sp.flags.includes('swim')) continue;
          const n = Math.max(1, Math.min(sp.herd, 1 + Math.floor(r() * sp.herd)));
          const herd = n > 1 ? `${sp.id}-${g}` : null;
          for (let k = 0; k < n; k++) this.spawn(sp.id, cx * CELL + (r() - 0.5) * 6, cz * CELL + (r() - 0.5) * 6, { herd });
          break;
        }
      }
    }
  }
  nearWater(cx, cz) { for (let dz = -3; dz <= 3; dz++) for (let dx = -3; dx <= 3; dx++) { const i = idx(clamp(cx + dx, 0, SIZE - 1), clamp(cz + dz, 0, SIZE - 1)); if (this.sim.water.depth[i] > 0.1) return true; } return false; }
  isAdult(a) { return a.age >= SPECIES_BY_ID[a.sp].adultDays; }
  asleep(a) { const h = this.sim.time.hour; const e = (a.sleepStart + a.sleepHours) % 24; return a.sleepStart < e ? h >= a.sleepStart && h < e : h >= a.sleepStart || h < e; }
  // 1個体の行動（第65章）。tier: 0=近距離（毎回）, 1/2=中遠距離（統計的に移動のみ）
  think(a, dt, tier) {
    const sim = this.sim, sp = SPECIES_BY_ID[a.sp], hours = dt / 3600, days = dt / 86400, season = sim.time.seasonIndex;
    a.age += days;
    a.hunger = clamp(a.hunger + 4 * hours, 0, 100); a.thirst = clamp(a.thirst + 5 * hours * (sim.airT[this.cell(a)] > 28 ? 1.6 : 1), 0, 100);
    if (sp.product === 'wool') a.wool = clamp(a.wool + days / 40 * (a.hunger < 60 ? 1 : 0.5) * (1 + a.brushed * 0.3), 0, 3);
    if (a.lactating > 0) a.lactating = Math.max(0, a.lactating - days);
    a.product = clamp(a.product + days * (a.hunger < 70 ? 1 : 0.3), 0, 3);
    a.brushed = Math.max(0, a.brushed - days * 0.2);
    // 繁殖（季節・満腹・成獣・同種の異性が近く）
    if (a.gestation > 0) { a.gestation -= days; if (a.gestation <= 0) this.birth(a); }
    else if (a.sex === 'f' && this.isAdult(a) && a.hunger < 50 && (sp.domestic || season === 0) && this.rnd() < 0.02 * days && this.count(a.sp) < 40) {
      const mate = this.list.find((b) => b.sp === a.sp && b.sex === 'm' && this.isAdult(b) && Math.hypot(b.x - a.x, b.z - a.z) < 25);
      if (mate) a.gestation = sp.gestation;
    }
    // 季節移動：渡り鳥は冬に巣（ホーム）を暖かい方へ、冬眠動物は眠る
    if (sp.flags.includes('migrate') && (season === 3) !== a.migrating) { a.migrating = season === 3; a.home = { ...a.home, x: clamp(a.home.x + (a.migrating ? 1 : -1) * 150, 20, SIZE * CELL - 20) }; }
    const hibernating = sp.flags.includes('hibernate') && season === 3;
    if (tier > 0) { // 中遠距離：ホーム周辺に統計的に分布
      if (this.rnd() < 0.1) { const ang = this.rnd() * 6.283, d = this.rnd() * a.home.r; a.x = clamp(a.home.x + Math.cos(ang) * d, 2, SIZE * CELL - 2); a.z = clamp(a.home.z + Math.sin(ang) * d, 2, SIZE * CELL - 2); }
      a.hunger = Math.min(a.hunger, 40); a.thirst = Math.min(a.thirst, 40);
      a.y = this.groundY(a); return;
    }
    a.timer -= dt;
    const p = sim.player, dp = Math.hypot(p.x - a.x, p.z - a.z);
    const mother = a.mother && !this.isAdult(a) ? this.byId(a.mother) : null;
    // 状態選択（効用ベース）
    if (hibernating || this.asleep(a)) { a.state = 'sleep'; a.speed = 0; }
    else if (a.called && a.affection > 30) { a.state = 'come'; if (dp < 2.5) a.called = false; }
    else if (!sp.domestic && a.affection < 30 && dp < 8 * (1.2 - a.personality.bold) && p.running) { a.state = 'flee'; a.timer = 6; }
    else if (a.timer <= 0) {
      if (a.thirst > 60 && !sp.flags.includes('fly')) a.state = 'drink';
      else if (a.hunger > 55) a.state = 'eat';
      else if (mother) a.state = 'follow_mother';
      else if (a.owner && a.affection > 60 && dp < 25 && sp.flags.includes('loyal')) a.state = 'follow_owner';
      else if (this.rnd() < a.personality.curious * 0.3 && dp < 15) a.state = 'curious';
      else a.state = this.rnd() < 0.5 ? 'idle' : 'wander';
      a.timer = 4 + this.rnd() * 10;
    }
    let tx = a.x, tz = a.z, spd = 0;
    switch (a.state) {
      case 'sleep': break;
      case 'come': case 'follow_owner': tx = p.x; tz = p.z; spd = dp > 3 ? (dp > 12 ? sp.run * 0.6 : sp.walk) : 0; break;
      case 'flee': tx = a.x + (a.x - p.x); tz = a.z + (a.z - p.z); spd = sp.run; break;
      case 'follow_mother': tx = mother.x; tz = mother.z; spd = Math.hypot(mother.x - a.x, mother.z - a.z) > 2 ? sp.walk * 1.3 : 0; break;
      case 'curious': tx = p.x; tz = p.z; spd = dp > 4 ? sp.walk * 0.7 : 0; break;
      case 'drink': { const wpos = this.findWater(a); if (wpos) { tx = wpos.x; tz = wpos.z; spd = sp.walk; if (Math.hypot(tx - a.x, tz - a.z) < 2) { a.thirst = Math.max(0, a.thirst - 60 * hours * 6); spd = 0; a.anim.pose = 'drink'; } } else a.thirst = Math.max(0, a.thirst - 2 * hours); break; }
      case 'eat': { const f = this.findFood(a); if (f) { tx = f.x; tz = f.z; spd = sp.walk; if (Math.hypot(tx - a.x, tz - a.z) < 1.5) { spd = 0; a.anim.pose = 'eat'; this.consumeFood(a, f, hours); } } else a.hunger = Math.max(0, a.hunger - 1.5 * hours); break; }
      case 'wander': {
        if (!a.wt || Math.hypot(a.wt.x - a.x, a.wt.z - a.z) < 1.5) { const ang = this.rnd() * 6.283, d = this.rnd() * a.home.r; a.wt = { x: a.home.x + Math.cos(ang) * d, z: a.home.z + Math.sin(ang) * d }; if (a.favSpot && this.rnd() < 0.3) a.wt = { ...a.favSpot }; }
        tx = a.wt.x; tz = a.wt.z; spd = sp.walk * 0.7; break;
      }
    }
    // 群れ行動（分離・整列・結合）
    let fx = 0, fz = 0;
    if (a.herd && a.state !== 'sleep') {
      let n = 0, cx = 0, cz = 0;
      for (const b of this.list) {
        if (b === a || b.herd !== a.herd) continue;
        const d = Math.hypot(b.x - a.x, b.z - a.z); if (d > 25) continue;
        n++; cx += b.x; cz += b.z;
        const minD = sp.len * 1.3;
        if (d < minD && d > 1e-3) { fx -= (b.x - a.x) / d * (minD - d) * 2; fz -= (b.z - a.z) / d * (minD - d) * 2; }
      }
      if (n) { cx /= n; cz /= n; const dc = Math.hypot(cx - a.x, cz - a.z); if (dc > 6 * (1.2 - a.personality.social)) { fx += (cx - a.x) / dc * 1.5; fz += (cz - a.z) / dc * 1.5; spd = Math.max(spd, sp.walk * 0.6); } }
    }
    let dx = tx - a.x + fx, dz = tz - a.z + fz; const dl = Math.hypot(dx, dz);
    if (dl > 0.2 && spd > 0) {
      const want = Math.atan2(dz, dx); let dh = ((want - a.heading + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
      a.heading += clamp(dh, -2 * this.mdt(dt), 2 * this.mdt(dt));
    }
    // 地形：水と急斜面を避ける（泳ぐ・飛ぶ・登る種は除く）
    const step = Math.min(spd, 30) * this.mdt(dt); // 移動は実時間で（ゲーム時間の倍率に依存しない自然な速さ）
    const nx = clamp(a.x + Math.cos(a.heading) * step, 2, SIZE * CELL - 2), nz = clamp(a.z + Math.sin(a.heading) * step, 2, SIZE * CELL - 2);
    const ni = idx(clamp(Math.floor(nx / CELL), 0, SIZE - 1), clamp(Math.floor(nz / CELL), 0, SIZE - 1));
    const slope = Math.abs(sim.heightAt(nx, nz) - sim.heightAt(a.x, a.z)) / Math.max(1e-3, step);
    const blockedWater = sim.water.depth[ni] > 0.4 && !sp.flags.includes('swim') && !sp.flags.includes('fly');
    const blockedSlope = slope > (sp.flags.includes('climb') ? 3 : 1.2) && !sp.flags.includes('fly');
    const blockedWall = sim.structure.blocks(a.x, a.z, nx, nz, a.y);
    if (step > 0 && !blockedWater && !blockedSlope && !blockedWall) { a.x = nx; a.z = nz; a.speed = spd; }
    else { a.speed = 0; if (step > 0) a.heading += 1.2; }
    a.y = this.groundY(a);
    if (a.state === 'wander' && !a.favSpot && this.rnd() < 0.002) a.favSpot = { x: a.x, z: a.z }; // 好きな場所を覚える
    if (sp.flags.includes('nest') && !a.nest && this.isAdult(a) && season === 0) a.nest = { x: a.x, z: a.z }; // 巣作り
    this.animate(a, this.mdt(dt), sp);
  }
  mdt(dt) { return this._mdt ?? Math.min(dt, 0.5); }
  groundY(a) {
    const sp = SPECIES_BY_ID[a.sp], sim = this.sim;
    let g = sim.heightAt(a.x, a.z);
    const s = sim.structure.surfaceAt(a.x, a.z, g + 1); if (s != null) g = Math.max(g, s);
    const i = this.cell(a);
    if (sp.flags.includes('swim') && sim.water.depth[i] > 0.1) g = sim.world.height[i] + sim.water.depth[i] - sp.len * 0.1;
    if (sp.flags.includes('fly') && a.state !== 'sleep' && a.speed > sp.walk) g += 4 + Math.sin(a.id + sim.time.t / 30) * 2;
    return g;
  }
  // 第64章：呼吸・瞬き・耳・尻尾・歩容・頭の動き・姿勢
  animate(a, dt, sp) {
    const an = a.anim, rate = 60 / Math.max(4, 12 + Math.log10(sp.mass + 1) * -2 + 2) / 60;
    an.breath += dt * (a.state === 'sleep' ? 0.6 : a.speed > sp.walk ? 3 : 1.2) * (1 + 1 / Math.max(0.5, Math.log10(sp.mass + 2)));
    an.blink -= dt; if (an.blink < 0) an.blink = 2 + this.rnd() * 5;
    an.ear = Math.max(0, an.ear - dt); if (this.rnd() < dt * 0.2) an.ear = 0.3;
    an.tail += dt * (a.affection > 60 && a.state === 'come' ? 12 : 2);
    an.gait += dt * a.speed / Math.max(0.05, sp.len * 0.35) * Math.PI;
    an.pose = a.state === 'sleep' ? 'sleep' : an.pose === 'eat' && a.speed === 0 ? 'eat' : an.pose === 'drink' && a.speed === 0 ? 'drink' : a.speed > sp.walk * 1.5 ? 'run' : a.speed > 0 ? 'walk' : 'stand';
    void rate;
  }
  cell(a) { return idx(clamp(Math.floor(a.x / CELL), 0, SIZE - 1), clamp(Math.floor(a.z / CELL), 0, SIZE - 1)); }
  byId(id) { return this.list.find((a) => a.id === id); }
  count(sp) { return this.list.filter((a) => a.sp === sp).length; }
  findWater(a) {
    const trough = this.sim.entities.nearest(a.x, a.z, 30, (e) => e.f?.kind === 'trough' && e.f.liters > 1);
    if (trough) return trough;
    const cx = Math.floor(a.x / CELL), cz = Math.floor(a.z / CELL);
    for (let r = 1; r < 15; r++) for (let k = 0; k < 8; k++) { const ang = k / 8 * 6.283; const x = clamp(Math.round(cx + Math.cos(ang) * r), 0, SIZE - 1), z = clamp(Math.round(cz + Math.sin(ang) * r), 0, SIZE - 1); if (this.sim.water.depth[idx(x, z)] > 0.05) return { x: x * CELL + 1, z: z * CELL + 1 }; }
    return null;
  }
  findFood(a) {
    const sp = SPECIES_BY_ID[a.sp];
    const feeder = this.sim.entities.nearest(a.x, a.z, 30, (e) => e.f?.kind === 'feeder' && e.f.feedKg > 0.05);
    if (feeder) return feeder;
    const kinds = { grass: ['herb'], browse: ['herb', 'shrub', 'tree'], grain: ['herb'], omni_plant: ['herb', 'tree'], fruit: ['tree', 'shrub'], nut: ['tree'], lichen: ['herb', 'shrub'], bark: ['tree'], nectar: ['herb'], plant_water: ['herb'], seed: ['herb', 'tree'] }[sp.diet];
    const p = this.sim.plants.nearest(a.x, a.z, 25, (q) => q.stage >= 1 && kinds.includes(this.sim.plantKind(q)));
    return p ? { plant: p, x: p.x, z: p.z } : null;
  }
  consumeFood(a, f, hours) {
    if (f.f?.kind === 'feeder') { const kg = Math.min(f.f.feedKg, SPECIES_BY_ID[a.sp].mass * 0.025 * hours / 4); f.f.feedKg -= kg; a.hunger = Math.max(0, a.hunger - 40 * hours); return; }
    if (f.plant) { if (this.sim.plantKind(f.plant) === 'herb') f.plant.h = Math.max(0.05, f.plant.h - 0.05 * hours); a.hunger = Math.max(0, a.hunger - 25 * hours); } // 放牧：草を食べる
  }
  birth(a) {
    const sp = SPECIES_BY_ID[a.sp];
    const n = sp.mass > 100 ? 1 : 1 + Math.floor(this.rnd() * 3);
    for (let k = 0; k < n; k++) this.spawn(a.sp, a.x + this.rnd(), a.z + this.rnd(), { age: 0, mother: a.id, herd: a.herd, owner: a.owner, affection: a.owner ? 40 : 0 });
    a.gestation = 0; if (['milk'].includes(sp.product)) a.lactating = 120;
  }
  // ---- プレイヤーとの関わり（第65・66章） ----
  feed(a, itemId) {
    const fav = a.fav === itemId;
    a.hunger = Math.max(0, a.hunger - 30); a.affection = clamp(a.affection + (fav ? 12 : 5) * (0.5 + a.personality.social), 0, 100);
    if (a.affection > 50 && !a.owner) a.owner = 'player';
    if (a.owner && !a.name) a.name = NAMES[a.id % NAMES.length];
    return { fav };
  }
  call(x, z) { let n = 0; for (const a of this.list) if (a.affection > 30 && Math.hypot(a.x - x, a.z - z) < 40) { a.called = true; a.timer = 0; n++; } return n; }
  brush(a) { a.brushed = 1; a.affection = clamp(a.affection + 4, 0, 100); return true; }
  pet(a) { a.affection = clamp(a.affection + 2 * (0.5 + a.personality.social), 0, 100); }
  milk(a) {
    const sp = SPECIES_BY_ID[a.sp];
    if (sp.product !== 'milk' || a.sex !== 'f') return { ok: false, reason: 'この動物からは搾乳できません' };
    if (!a.lactating && !sp.domestic) return { ok: false, reason: '授乳期ではありません' };
    if (a.product < 1) return { ok: false, reason: 'まだ乳が張っていません（約1日ごと）' };
    const liters = sp.mass * 0.03 * (1 - a.hunger / 150) * (0.7 + a.affection / 330);
    a.product = 0; a.affection = clamp(a.affection + 1, 0, 100);
    return { ok: true, item: `milk_${a.sp}`, liters };
  }
  collectEggs(a) {
    const sp = SPECIES_BY_ID[a.sp];
    if (sp.product !== 'egg' || a.sex !== 'f' || !this.isAdult(a)) return { ok: false, reason: '卵を産むのは成鳥のメスです' };
    if (a.product < 1) return { ok: false, reason: 'まだ産んでいません' };
    const n = Math.floor(a.product); a.product -= n;
    return { ok: true, item: `egg_${a.sp}`, count: n };
  }
  shear(a, hasShears) {
    const sp = SPECIES_BY_ID[a.sp];
    if (sp.product !== 'wool') return { ok: false, reason: '毛刈りできる動物ではありません' };
    if (!hasShears) return { ok: false, reason: '毛刈りばさみが必要です' };
    if (a.wool < 0.5) return { ok: false, reason: '毛がまだ伸びていません' };
    const kg = a.wool * sp.mass * 0.05; a.wool = 0;
    return { ok: true, item: `wool_${a.sp}`, kg, quality: clamp(0.5 + a.brushed * 0.3 + (a.hunger < 50 ? 0.2 : 0), 0, 1) };
  }
  nearest(x, z, r = 3) { let b = null, bd = r; for (const a of this.list) { const d = Math.hypot(a.x - x, a.z - z); if (d < bd) { bd = d; b = a; } } return b; }
  step(dt, realDt) {
    const p = this.sim.player;
    this._acc = (this._acc ?? 0) + dt; this._k = (this._k ?? 0) + 1; this._mdt = realDt;
    for (const a of this.list) {
      const d = Math.hypot(a.x - p.x, a.z - p.z);
      const tier = d < 90 ? 0 : d < 250 ? 1 : 2;
      if (tier === 0) this.think(a, dt, 0);
      else if ((this._k + a.id) % (tier === 1 ? 8 : 32) === 0) this.think(a, dt * (tier === 1 ? 8 : 32), tier);
    }
    this._mdt = undefined;
  }
  toJSON() { return { list: this.list, nextId: this.nextId }; }
  load(o) { this.list = o.list; this.nextId = o.nextId; this.version++; }
}
