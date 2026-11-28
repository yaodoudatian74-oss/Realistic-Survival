// 第57章：建築構造（基礎・地盤・柱・梁・接合部・荷重・圧縮・曲げ・積雪荷重・風圧・変形・部分倒壊・補強・修理）
// 第58章：建築作業（測量・整地・基礎工事・運搬・切断・加工・釘/ネジ/接着・組み立て・断熱・防水・塗装・内装・外装）
// 第59章：経年変化（変色・サビ・塗装劣化・汚れ・苔・床の摩耗・窓の汚れ・屋根の劣化・清掃・修理・交換・再塗装・防水）
// 建築グリッド：水平 2m（ワールドセルと一致）、階高 3m
import { SIZE, CELL, idx } from './world.js';
import { MATERIALS } from './materials.js';
import { ITEMS } from './items.js';
import { bestTool, wearTool, haveCount, consumeKey, keyName } from './crafting.js';
import { clamp } from '../core/rng.js';

export const STORY = 3;
const G = 9.81, SF = 2; // 安全率
// kind: found/post/beam/floor/wall/roof/brace。sec: 断面（m）。t: パネル厚。racking: 水平耐力(kN)
export const PARTS = {
  found_stone: { kind: 'found', name: '束石基礎（木造向け）', mat: 'stone', dims: [0.8, 0.4, 0.8], recipe: { stone_block: 16, gravel: 4 }, steps: ['survey', 'level', 'transport', 'foundation', 'cure'] },
  dock:        { kind: 'found', name: '船着き場（杭桟橋）', mat: 'wood_oak', dims: [2, 0.25, 2], recipe: { plank_oak: 10, beam_oak: 4 }, steps: ['transport', 'foundation'], dock: true },
  found_slab:  { kind: 'found', name: '石の土間基礎（石・レンガ造向け）', mat: 'stone', dims: [2, 0.3, 2], recipe: { stone_block: 50, gravel: 12 }, steps: ['survey', 'level', 'transport', 'foundation', 'cure'] },
  post_pine:   { kind: 'post', name: '柱（12cm角・樹種は材料による）', mat: 'wood_pine', sec: 0.12, recipe: { '#post': 1 }, fasteners: 8 },
  post_oak:    { kind: 'post', name: '柱（ナラ15cm角）', mat: 'wood_oak', sec: 0.15, recipe: { post_oak: 1 }, fasteners: 8 },
  beam_pine:   { kind: 'beam', name: '梁（10×20cm・樹種は材料による）', mat: 'wood_pine', b: 0.1, h: 0.2, recipe: { '#beam': 1 }, fasteners: 12 },
  beam_glulam: { kind: 'beam', name: '集成材の梁（12×30cm）', mat: 'wood_pine', b: 0.12, h: 0.3, recipe: { glulam_beam: 1 }, fasteners: 16, laminated: 1.3 },
  beam_oak:    { kind: 'beam', name: '梁（ナラ12×24cm）', mat: 'wood_oak', b: 0.12, h: 0.24, recipe: { beam_oak: 1 }, fasteners: 12 },
  floor_pine:  { kind: 'floor', name: '床（板2cm・樹種は材料による）', mat: 'wood_pine', t: 0.02, recipe: { '#plank': 10 }, fasteners: 40 },
  floor_tile:  { kind: 'floor', name: 'タイル床', mat: 'brick', t: 0.06, recipe: { ceramic_tile: 40, mortar: 2 }, fasteners: 0 },
  floor_oak:   { kind: 'floor', name: '床（ナラ板3cm）', mat: 'wood_oak', t: 0.03, recipe: { plank_oak: 10 }, fasteners: 40 },
  floor_stone: { kind: 'floor', name: '石張り床', mat: 'stone', t: 0.1, recipe: { stone_block: 20 }, fasteners: 0 },
  wall_adobe:  { kind: 'wall', name: '日干しレンガ壁（30cm）', mat: 'adobe', t: 0.3, recipe: { adobe_brick: 60, clay: 4 }, fasteners: 0, racking: 8, masonry: true },
  wall_concrete: { kind: 'wall', name: 'コンクリート壁（15cm）', mat: 'concrete', t: 0.15, recipe: { concrete_mix: 24 }, fasteners: 0, racking: 40, masonry: true },
  wall_plywood: { kind: 'wall', name: '合板の壁（耐力壁）', mat: 'wood_pine', t: 0.024, frame: 2, recipe: { plywood: 3, '#beam': 2 }, fasteners: 50, racking: 7 },
  fence:       { kind: 'wall', name: '柵（高さ1.2m）', mat: 'wood_pine', t: 0.05, recipe: { fence_rail: 3, '#post': 1 }, fasteners: 12, racking: 1, h: 1.2 },
  gate:        { kind: 'wall', name: '門扉', mat: 'wood_pine', t: 0.05, recipe: { fence_rail: 3, '#post': 1, hinge: 2 }, fasteners: 12, racking: 0.8, h: 1.2, door: 1.2, openable: true },
  wall_plank:  { kind: 'wall', name: '板壁', mat: 'wood_pine', t: 0.02, frame: 2, recipe: { '#plank': 15, '#beam': 2 }, fasteners: 60, racking: 3 },
  wall_stone:  { kind: 'wall', name: '石壁（20cm）', mat: 'stone', t: 0.2, recipe: { stone_block: 75, clay: 6 }, fasteners: 0, racking: 25, masonry: true },
  wall_brick:  { kind: 'wall', name: 'レンガ壁（10cm）', mat: 'brick', t: 0.1, recipe: { brick: 480, clay: 4 }, fasteners: 0, racking: 15, masonry: true },
  window:      { kind: 'wall', name: 'ガラス窓付き壁', mat: 'wood_pine', t: 0.02, frame: 2, recipe: { plank_pine: 10, beam_pine: 2, glass_pane: 2, hinge: 2 }, fasteners: 40, racking: 1.5, glass: 2, openable: true },
  door:        { kind: 'wall', name: '木のドア付き壁', mat: 'wood_oak', t: 0.04, frame: 2, recipe: { plank_oak: 8, beam_pine: 2, hinge: 3 }, fasteners: 40, racking: 1.2, door: 1.8, openable: true },
  roof_plank:  { kind: 'roof', name: '板屋根', mat: 'wood_pine', t: 0.02, recipe: { '#plank': 10 }, fasteners: 40 },
  roof_tile:   { kind: 'roof', name: '瓦屋根', mat: 'brick', t: 0.03, purlin: true, recipe: { roof_tile: 44, '#beam': 1 }, fasteners: 0, ties: 20, waterproof: 0.95 },
  roof_slate:  { kind: 'roof', name: 'スレート屋根', mat: 'stone', t: 0.016, purlin: true, recipe: { slate_tile: 40, '#beam': 1 }, fasteners: 40, waterproof: 0.98 },
  roof_galvanized: { kind: 'roof', name: '亜鉛めっき鋼板屋根', mat: 'iron', t: 0.002, purlin: true, recipe: { galvanized_sheet: 2, '#beam': 1 }, fasteners: 30, fastener: 'screw', waterproof: 1, galvanized: true },
  found_concrete: { kind: 'found', name: 'コンクリート基礎', mat: 'concrete', dims: [2, 0.4, 2], recipe: { concrete_mix: 30, gravel: 8 }, steps: ['survey', 'level', 'transport', 'foundation', 'cure'] },
  roof_thatch: { kind: 'roof', name: 'かやぶき屋根', mat: 'fiber', t: 0.3, density: 120, recipe: { thatch: 12, rope: 1 }, fasteners: 0, ties: 8, waterproof: 0.8 },
  roof_metal:  { kind: 'roof', name: '鉄板屋根（母屋付き）', mat: 'iron', t: 0.002, purlin: true, recipe: { iron_sheet: 2, beam_pine: 1 }, fasteners: 30, fastener: 'screw', waterproof: 1 },
  roof_glass:  { kind: 'roof', name: 'ガラス屋根（温室）', mat: 'glass', t: 0.008, purlin: true, recipe: { glass_pane: 4, beam_pine: 1 }, fasteners: 20, fastener: 'screw', waterproof: 1, glass: 4 },
  ladder:      { kind: 'ladder', name: 'はしご（上階へ）', mat: 'wood_pine', b: 0.06, h: 0.06, recipe: { beam_pine: 1 }, fasteners: 8 },
  brace:       { kind: 'brace', name: '筋交い', mat: 'wood_pine', b: 0.1, h: 0.2, recipe: { beam_pine: 1 }, fasteners: 16, racking: 6 },
};
const RANK = { roof: 9, beam: 8, wall: 6, post: 6, brace: 6, ladder: 5, floor: 3, found: 0 };
export const STEP_INFO = {
  survey: { name: '測量', job: 'survey', time: 600 }, level: { name: '整地', job: 'level', time: 1800 },
  transport: { name: '材料運搬', job: null, time: 300 }, foundation: { name: '基礎工事', job: null, time: 3600 },
  cure: { name: '養生（1日）', job: null, time: 86400, wait: true }, cut: { name: '木材切断', job: 'cut', time: 600 },
  shape: { name: '部品加工', job: 'shape', time: 900 }, fasten: { name: '接合（釘・ネジ・接着）', job: 'nail', time: 30 },
  assemble: { name: '組み立て', job: 'assemble', time: 600 }, masonry: { name: '石・レンガ積み', job: null, time: 7200 },
};

// 部品の位置キー
const LETTER = { found: 'F', floor: 'L', post: 'P', beam: 'B', wall: 'W', brace: 'X', roof: 'R', ladder: 'H' };
export const keyOf = (p) => p.kind === 'post' ? `P:${p.vx},${p.vz},${p.lv}` : ['wall', 'beam', 'brace'].includes(p.kind) ? `${LETTER[p.kind]}:${p.cx},${p.cz},${p.lv},${p.side}` : `${LETTER[p.kind]}:${p.cx},${p.cz},${p.lv}`;

export class StructureSystem {
  constructor(sim) {
    this.sim = sim;
    this.parts = new Map();
    this.nextId = 1;
    this.version = 0;
    this.log = [];
  }
  get level() { return this.sim.settings.buildingRealism ?? this.sim.settings.realismLevel; }
  get mode() { const l = this.sim.settings.realismLevel; return l <= 3 ? 'auto' : l <= 5 ? 'assist' : 'manual'; }
  recipeScale() { const l = this.level; return l <= 2 ? 0.25 : l <= 4 ? 0.5 : 1; }
  recipeFor(type, fastenerId) {
    const spec = PARTS[type], s = this.recipeScale(), out = {};
    for (const [k, v] of Object.entries(spec.recipe)) out[k] = Math.max(1, Math.ceil(v * s));
    if (spec.fasteners && fastenerId) out[fastenerId] = Math.ceil(spec.fasteners * s);
    return out;
  }
  stepsFor(type) {
    const spec = PARTS[type], L = this.level;
    if (L <= 3 || this.sim.settings.freeBuild) return []; // 自由建築は工程なしで即設置
    if (spec.kind === 'found') return spec.steps.filter((s) => (s === 'survey' ? L >= 7 : s === 'level' ? L >= 6 : s === 'cure' ? L >= 8 : true));
    const st = ['transport'];
    if (spec.masonry) { st.push('masonry'); if (L >= 8) st.push('cure'); return st; }
    if (L >= 7) st.unshift('survey');
    if (L >= 6) st.push('cut');
    if (L >= 7) st.push('shape');
    if (spec.fasteners || spec.ties) st.push('fasten');
    st.push('assemble');
    return st;
  }
  // ===== 幾何 =====
  baseY(p) {
    const h = this.sim.world.height;
    const cells = this.cellsTouching(p);
    let y = -Infinity;
    for (const [cx, cz] of cells) {
      const f = this.parts.get(`F:${cx},${cz},0`);
      const top = f ? f.y + PARTS[f.type].dims[1] : h[idx(clamp(cx, 0, SIZE - 1), clamp(cz, 0, SIZE - 1))];
      y = Math.max(y, top);
    }
    return y;
  }
  cellsTouching(p) {
    if (p.kind === 'post') return [[p.vx - 1, p.vz - 1], [p.vx, p.vz - 1], [p.vx - 1, p.vz], [p.vx, p.vz]];
    if (['wall', 'beam', 'brace'].includes(p.kind)) return p.side === 'n' ? [[p.cx, p.cz - 1], [p.cx, p.cz]] : [[p.cx - 1, p.cz], [p.cx, p.cz]];
    return [[p.cx, p.cz]];
  }
  // 建物の基準高さ（その場所の基礎天端または地面）＋階
  levelY(p) { return (this._baseCache?.get(keyOf(p)) ?? this.baseY({ ...p, lv: 0 })) + p.lv * STORY; }
  edgeVerts(p) { return p.side === 'n' ? [[p.cx, p.cz], [p.cx + 1, p.cz]] : [[p.cx, p.cz], [p.cx, p.cz + 1]]; }
  cellEdges(cx, cz, lv, kind = 'W') { return [`${kind}:${cx},${cz},${lv},n`, `${kind}:${cx},${cz + 1},${lv},n`, `${kind}:${cx},${cz},${lv},w`, `${kind}:${cx + 1},${cz},${lv},w`]; }
  // 部品が載っている支持部材（キーの配列）。'ground' は地盤
  supportsOf(p) {
    const P = this.parts, out = [];
    const has = (k) => { const q = P.get(k); return q && q.state === 'built' && !q.failed ? q : null; };
    const add = (k) => { if (has(k)) out.push(k); };
    switch (p.kind) {
      case 'found': out.push('ground'); break;
      case 'post':
        if (p.lv === 0) { for (const [cx, cz] of this.cellsTouching(p)) add(`F:${cx},${cz},0`); if (!out.length) out.push('ground'); }
        else { add(`P:${p.vx},${p.vz},${p.lv - 1}`); for (const s of ['n', 'w']) { add(`B:${p.vx},${p.vz},${p.lv - 1},${s}`); add(`W:${p.vx},${p.vz},${p.lv - 1},${s}`); } add(`B:${p.vx - 1},${p.vz},${p.lv - 1},n`); add(`B:${p.vx},${p.vz - 1},${p.lv - 1},w`); }
        break;
      case 'beam': {
        for (const [vx, vz] of this.edgeVerts(p)) add(`P:${vx},${vz},${p.lv}`);
        add(`W:${p.cx},${p.cz},${p.lv},${p.side}`);
        break;
      }
      case 'wall': case 'brace': {
        if (p.lv === 0) { for (const [cx, cz] of this.cellsTouching(p)) add(`F:${cx},${cz},0`); if (!out.length) out.push('ground'); } // 1階の壁は床板ではなく基礎・地盤が支える
        else { add(`B:${p.cx},${p.cz},${p.lv - 1},${p.side}`); add(`W:${p.cx},${p.cz},${p.lv - 1},${p.side}`); if (!out.length) for (const [cx, cz] of this.cellsTouching(p)) add(`L:${cx},${cz},${p.lv}`); }
        for (const [vx, vz] of this.edgeVerts(p)) add(`P:${vx},${vz},${p.lv}`);
        break;
      }
      case 'ladder': add(`L:${p.cx},${p.cz},${p.lv}`); add(`F:${p.cx},${p.cz},0`); if (!out.length) out.push('ground'); break;
      case 'floor':
        if (p.lv === 0) { add(`F:${p.cx},${p.cz},0`); if (!out.length) out.push('ground'); }
        else for (const k of this.cellEdges(p.cx, p.cz, p.lv - 1)) { add(k); add(k.replace('W:', 'B:')); }
        break;
      case 'roof':
        for (const k of this.cellEdges(p.cx, p.cz, p.lv)) { add(k); add(k.replace('W:', 'B:')); }
        for (const [vx, vz] of [[p.cx, p.cz], [p.cx + 1, p.cz], [p.cx, p.cz + 1], [p.cx + 1, p.cz + 1]]) add(`P:${vx},${vz},${p.lv}`);
        break;
    }
    return out;
  }
  // ===== 物理量 =====
  matOf(p) { return p.wood ?? PARTS[p.type].mat; }
  partMass(p) {
    const s = PARTS[p.type], m = MATERIALS[this.matOf(p)], dens = s.density ?? m.density;
    let v;
    switch (s.kind) {
      case 'found': v = s.dims[0] * s.dims[1] * s.dims[2]; break;
      case 'post': v = s.sec * s.sec * STORY; break;
      case 'beam': case 'brace': v = s.b * s.h * CELL * (s.kind === 'brace' ? 1.8 : 1); break;
      case 'ladder': v = s.b * s.h * STORY * 4; break;
      case 'floor': case 'roof': v = CELL * CELL * s.t + (s.purlin ? 0.1 * 0.2 * CELL : 0); break;
      case 'wall': v = CELL * STORY * s.t + (s.frame ? s.frame * 0.1 * 0.2 * STORY : 0); break;
    }
    let mass = v * dens;
    if (s.purlin) mass = CELL * CELL * s.t * dens + 0.1 * 0.2 * CELL * MATERIALS.wood_pine.density;
    if (s.glass) mass += s.glass * 0.004 * 2500;
    mass *= 1 + (p.moisture ?? 0) * 0.3 * MATERIALS[s.mat].absorb;
    if (p.insulated) mass += 2 * 4 * 0.1 * 52;
    return mass;
  }
  strengthFactor(p) {
    const s = PARTS[p.type];
    let f = 0.4 + 0.6 * (p.durability ?? 1);
    if (s.mat.startsWith('wood')) f *= 1 - 0.3 * (p.moisture ?? 0);
    if (p.reinforced) f *= p.reinforced;
    return f;
  }
  // 部品自体の耐力（N）とたわみ判定
  capacity(p, load) {
    const s = PARTS[p.type], m = MATERIALS[this.matOf(p)], f = this.strengthFactor(p) * (s.laminated ?? 1);
    const E = m.elasticity * 1e9, fs = m.strength * 1e6 * f / SF;
    switch (s.kind) {
      case 'found': return { cap: Math.max(1, m.strength * 1e6 * s.dims[0] * s.dims[2] * 0.3 * f / SF), mode: '圧縮' };
      case 'post': {
        const A = s.sec * s.sec, I = s.sec ** 4 / 12;
        const crush = fs * 0.45 * A, euler = Math.PI ** 2 * E * I / (STORY ** 2) * f / SF;
        return euler < crush ? { cap: euler, mode: '座屈' } : { cap: crush, mode: '圧縮' };
      }
      case 'ladder': return { cap: 5000 * f, mode: '圧縮' };
      case 'beam': case 'brace': {
        const S = s.b * s.h ** 2 / 6, I = s.b * s.h ** 3 / 12, L = CELL;
        const cap = fs * S * 8 / L; // M = WL/8 ≤ fS
        const defl = 5 * load * L ** 3 / (384 * E * I);
        return { cap, mode: '曲げ', defl, deflLimit: L / 250 };
      }
      case 'floor': case 'roof': {
        if (s.purlin) { // 鉄板は母屋（マツ角材）が曲げを負担
          const S = 0.1 * 0.2 ** 2 / 6, I = 0.1 * 0.2 ** 3 / 12, Ew = MATERIALS.wood_pine.elasticity * 1e9;
          return { cap: MATERIALS.wood_pine.strength * 1e6 * f / SF * S * 8 / CELL, mode: '曲げ（母屋）', defl: 5 * load * CELL ** 3 / (384 * Ew * I), deflLimit: CELL / 200 };
        }
        const sup = p._supportCount ?? 2, cant = sup === 1 && !(s.kind === 'floor' && p.lv === 0); // 1階床は基礎・大引で支持
        const S = CELL * s.t ** 2 / 6, I = CELL * s.t ** 3 / 12, L = CELL;
        const cap = fs * S * (cant ? 2 : 8) / L * (s.mat === 'fiber' ? 0.6 : 1);
        const defl = (cant ? load * L ** 3 / (8 * E * I) : 5 * load * L ** 3 / (384 * E * I));
        return { cap, mode: cant ? '片持ち曲げ' : '曲げ', defl, deflLimit: L / 150 };
      }
      case 'wall': {
        const A = s.t * CELL + (s.frame ? s.frame * 0.02 : 0);
        return { cap: fs * 0.45 * A, mode: '圧縮' };
      }
    }
    return { cap: Infinity, mode: '' };
  }
  // 接合部の耐力（水平部材・壁の荷重を支持部材へ伝える。基礎・柱の支圧は対象外）
  jointCapacity(p) {
    const s = PARTS[p.type];
    if (['found', 'post'].includes(s.kind) || s.masonry || s.kind === 'floor' && s.mat === 'stone') return Infinity;
    if (s.ties) return s.ties * 1.5e3 * (p.fastened ? 1 : 0.3);
    const n = Math.ceil((s.fasteners ?? 0) * this.recipeScale());
    const per = p.fastener === 'screw' ? 1.0e3 : p.fastener === 'nail' ? 0.6e3 : p.fastener === 'peg' ? 0.4e3 : 0.15e3; // 木栓0.4kN、留め具なし＝ほぞ・自重のみ
    return Math.max(300, n * per) * (p.glued ? 1.5 : 1) * this.strengthFactor(p);
  }
  // 地盤の支持力（第47章の地盤強度 × 300kPa × 接地面積）。整地していない凸凹地盤は半減
  groundCapacity(p) {
    const cells = this.cellsTouching(p);
    const [cx, cz] = cells[cells.length - 1];
    const i = idx(clamp(cx, 0, SIZE - 1), clamp(cz, 0, SIZE - 1));
    const area = p.kind === 'found' ? PARTS[p.type].dims[0] * PARTS[p.type].dims[2] : p.kind === 'post' ? 0.04 : p.kind === 'floor' ? CELL * CELL * 0.5 : p.kind === 'wall' ? Math.max(0.15, PARTS[p.type].t) * CELL : 0.3;
    const uneven = this.relief(cx, cz) > 0.3 && !p.leveled ? 0.5 : 1;
    return this.sim.soil.bearingStrength(i) * 300e3 * area * uneven;
  }
  relief(cx, cz) {
    const h = this.sim.world.height, c = h[idx(clamp(cx, 0, SIZE - 1), clamp(cz, 0, SIZE - 1))];
    let r = 0;
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) r = Math.max(r, Math.abs(h[idx(clamp(cx + dx, 0, SIZE - 1), clamp(cz + dz, 0, SIZE - 1))] - c));
    return r;
  }
  // 屋根の積雪・風
  windOn(p) {
    const w = this.sim.weather, s = PARTS[p.type];
    const cells = this.cellsTouching(p); const [cx, cz] = cells[cells.length - 1];
    const v = w.localWind(idx(clamp(cx, 0, SIZE - 1), clamp(cz, 0, SIZE - 1)));
    const q = 0.5 * 1.225 * v * v; // 速度圧 Pa
    if (s.kind === 'wall') { const n = p.side === 'n' ? [0, 1] : [1, 0]; const c = Math.abs(Math.cos(w.windDir) * n[0] + Math.sin(w.windDir) * n[1]); return q * 0.8 * c * CELL * STORY * (p.open ? 0.3 : 1); }
    if (s.kind === 'roof') return q * 0.7 * CELL * CELL; // 吹き上げ
    return 0;
  }
  // ===== 構造計算 =====
  analyze() {
    const parts = [...this.parts.values()].filter((p) => p.state === 'built' && !p.failed);
    for (const p of parts) { p._load = this.partMass(p) * G + (p.extraLoad ?? 0); p._supports = this.supportsOf(p); p._supportCount = p._supports.length; }
    // 屋根：積雪荷重（N）と風の吹き上げ
    for (const p of parts) if (p.kind === 'roof') {
      p._load += (p.snowSWE ?? 0) * 1000 * G * CELL * CELL;
      p._uplift = this.windOn(p);
    }
    // 床・基礎：上に載った物体（家具・アイテム）とプレイヤーの重さ
    const ents = this.sim.entities?.list ?? [];
    for (const e of ents) {
      if (e.state === 'held') continue;
      const fl = this.floorUnder(e.x, e.z, e.y);
      if (fl) fl._load += this.sim.entities.mass(e) * G;
    }
    const pf = this.floorUnder(this.sim.player.x, this.sim.player.z, this.sim.player.y - 1.6);
    if (pf) pf._load += (80 + this.sim.body.carried) * G;
    // 上から下へ荷重を伝達（支持部材に等分配）
    parts.sort((a, b) => (b.lv * 10 + RANK[b.kind]) - (a.lv * 10 + RANK[a.kind]));
    const res = [];
    for (const p of parts) {
      const { cap, mode, defl, deflLimit } = this.capacity(p, p._load);
      void 0;
      let u = p._load / cap, why = mode;
      const jc = this.jointCapacity(p);
      if (p.kind !== 'found' && p.kind !== 'post') { const uj = p._load / Math.max(1, p._supports.length) / jc; if (uj > u) { u = uj; why = '接合部'; } }
      if (p.kind === 'roof' && p._uplift > 0) { const net = p._uplift - this.partMass(p) * G; const uu = net / jc; if (uu > u) { u = uu; why = '風の吹き上げ'; } }
      if (p._supports.includes('ground')) { const ug = p._load / this.groundCapacity(p); if (ug > u) { u = ug; why = '地盤'; } }
      if (!p._supports.length) { u = Infinity; why = '支えがない'; }
      p.util = u; p.failMode = why; p.deform = defl && deflLimit ? clamp(defl / deflLimit, 0, 3) : clamp(u - 0.6, 0, 1);
      const share = p._load / Math.max(1, p._supports.length);
      for (const k of p._supports) { if (k === 'ground') continue; const q = this.parts.get(k); if (q) q._load = (q._load ?? 0) + share; }
      res.push(p);
    }
    // 水平力（ラッキング）：階ごと・方向ごとに、風を受ける壁の合計と、風と平行な壁・筋交いの水平耐力を比較
    const stories = new Map();
    for (const p of parts) if (p.kind === 'wall' || p.kind === 'brace') {
      const k = p.lv; if (!stories.has(k)) stories.set(k, { Fx: 0, Fz: 0, Rx: 0, Rz: 0, x: [], z: [] });
      const st = stories.get(k);
      const f = this.windOn(p) * (PARTS[p.type].kind === 'wall' ? 1 : 0);
      const r = (PARTS[p.type].racking ?? 0) * 1e3 * this.strengthFactor(p);
      if (p.side === 'w') { st.Fx += f; st.Rz += 0; st.x.push(p); } else { st.Fz += f; st.z.push(p); }
      if (p.side === 'n') st.Rx += r; else st.Rz += r;
    }
    for (const st of stories.values()) {
      const ux = st.Fx / Math.max(1, st.Rx), uz = st.Fz / Math.max(1, st.Rz);
      for (const p of st.z) if (ux > (p.util ?? 0)) { p.util = ux; p.failMode = '風圧（水平力）'; }
      for (const p of st.x) if (uz > (p.util ?? 0)) { p.util = uz; p.failMode = '風圧（水平力）'; }
    }
    return res;
  }
  floorUnder(x, z, y) {
    const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL);
    let best = null;
    for (const [k, kind] of [[`L:${cx},${cz}`, 'floor'], [`F:${cx},${cz}`, 'found']]) {
      for (let lv = 0; lv < 6; lv++) {
        const p = this.parts.get(`${k},${lv}`);
        if (!p || p.state !== 'built' || p.failed) continue;
        const top = this.topOf(p);
        if (top <= y + 0.35 && (!best || top > this.topOf(best))) best = p;
        if (kind === 'found') break;
      }
    }
    return best;
  }
  topOf(p) { const s = PARTS[p.type]; return p.y + (s.kind === 'found' ? s.dims[1] : s.kind === 'floor' ? s.t : s.kind === 'roof' ? STORY + s.t : STORY); }
  // 物体・プレイヤーの支持面
  surfaceAt(x, z, y) { const p = this.floorUnder(x, z, y); return p ? this.topOf(p) : null; }
  // 壁の通過判定（閉じたドア・窓・壁は通れない）
  blocks(x0, z0, x1, z1, feetY) {
    const lv = (cxz) => cxz;
    const check = (k) => { const p = this.parts.get(k); return p && p.state === 'built' && !p.failed && !(p.open && PARTS[p.type].door) && feetY < p.y + (PARTS[p.type].h ?? STORY) - 0.2 && feetY > p.y - 1.2; };
    const ax = Math.floor(x0 / CELL), bx = Math.floor(x1 / CELL), az = Math.floor(z0 / CELL), bz = Math.floor(z1 / CELL);
    for (let l = 0; l < 4; l++) {
      if (ax !== bx && check(`W:${Math.max(ax, bx)},${az},${l},w`)) return true;
      if (az !== bz && check(`W:${ax},${Math.max(az, bz)},${l},n`)) return true;
    }
    return lv(false);
  }
  // 部分倒壊：耐力超過・支持喪失の部品を壊し、がれき（回収可能な材料）として地面に落とす
  resolve() {
    const events = [];
    for (let it = 0; it < 12; it++) {
      this.analyze();
      const failing = [...this.parts.values()].filter((p) => p.state === 'built' && !p.failed && p.util > 1);
      if (!failing.length) break;
      for (const p of failing) {
        if (this.mode === 'auto' && p.failMode !== '支えがない') { p.reinforced = (p.reinforced ?? 1) * Math.max(1.5, p.util * 1.3); events.push(`${PARTS[p.type].name}を自動補強（${p.failMode}）`); continue; }
        p.failed = true; events.push(`${PARTS[p.type].name}が${p.failMode}で倒壊`);
        this.toDebris(p);
      }
    }
    for (const [k, p] of this.parts) if (p.failed) this.parts.delete(k);
    if (events.length) { this.version++; this.log.push(...events.map((e) => ({ t: this.sim.time.t, e }))); this.log = this.log.slice(-40); }
    return events;
  }
  toDebris(p) {
    if (!this.sim.entities) return;
    const [x, y, z] = this.centerOf(p);
    for (const [id0, n] of Object.entries(p.recipeUsed ?? {})) {
      const w0 = (p.wood ?? PARTS[p.type].mat).replace('wood_', ''); const id = id0.startsWith('#') ? (id0 === '#stone' ? 'stone' : `${id0.slice(1)}_${w0}`) : id0;
      const it = ITEMS[id]; if (!it || it.cat === 'fastener') continue;
      const keep = Math.ceil(n * 0.5); // 半分は破損
      for (let k = 0; k < Math.min(keep, 6); k++) this.sim.entities.spawn(id, x + (Math.random() - 0.5) * 2, y + 0.5 + k * 0.2, z + (Math.random() - 0.5) * 2, { qty: Math.ceil(keep / Math.min(keep, 6)), wear: 0.5 });
    }
    this.sim.entities.wake();
  }
  centerOf(p) {
    const y = p.y;
    switch (p.kind) {
      case 'post': return [p.vx * CELL, y + STORY / 2, p.vz * CELL];
      case 'wall': case 'brace': return p.side === 'n' ? [p.cx * CELL + CELL / 2, y + STORY / 2, p.cz * CELL] : [p.cx * CELL, y + STORY / 2, p.cz * CELL + CELL / 2];
      case 'beam': return p.side === 'n' ? [p.cx * CELL + CELL / 2, y + STORY - 0.1, p.cz * CELL] : [p.cx * CELL, y + STORY - 0.1, p.cz * CELL + CELL / 2];
      case 'roof': return [p.cx * CELL + CELL / 2, y + STORY, p.cz * CELL + CELL / 2];
      default: return [p.cx * CELL + CELL / 2, y, p.cz * CELL + CELL / 2];
    }
  }
  // ===== 設置・撤去・作業 =====
  makePart(type, pos) {
    const spec = PARTS[type];
    const p = { id: this.nextId++, type, kind: spec.kind, lv: pos.lv ?? 0, cx: pos.cx, cz: pos.cz, vx: pos.vx, vz: pos.vz, side: pos.side, state: 'planned', step: 0, steps: this.stepsFor(type), durability: 1, moisture: 0.12, weathering: 0, paint: 0, waterproof: spec.waterproof ?? 0, dirt: 0, moss: 0, wear: 0, rust: 0, windowDirt: 0, snowSWE: 0, open: false, age: 0 };
    if (spec.kind === 'post') { delete p.cx; delete p.cz; delete p.side; } else { delete p.vx; delete p.vz; }
    if (!['wall', 'beam', 'brace'].includes(spec.kind)) delete p.side;
    p.y = this.baseY({ ...p, lv: 0 }) + p.lv * STORY;
    if (spec.kind === 'found') { const fi = idx(clamp(p.cx, 0, SIZE - 1), clamp(p.cz, 0, SIZE - 1)); p.y = this.sim.world.height[fi] + (spec.dock ? this.sim.water.depth[fi] + 0.15 : 0); }
    if (spec.kind === 'roof') p.y = this.baseY({ ...p, lv: 0 }) + p.lv * STORY; // 天端 = y + STORY
    return p;
  }
  validate(p) {
    if (this.parts.has(keyOf(p))) return '既に部品があります';
    const sup = this.supportsOf(p);
    if (!sup.length) return '支えとなる部材がありません（下に基礎・柱・梁・壁が必要）';
    return null;
  }
  // 設置前の構造予測（ゴースト表示用）
  preview(type, pos) {
    const p = this.makePart(type, pos); p.state = 'built';
    const err = this.validate(p);
    if (err) return { ok: false, reason: err, part: p };
    const k = keyOf(p); this.parts.set(k, p);
    this.analyze();
    let worst = 0; for (const q of this.parts.values()) if (q.state === 'built' && !q.failed) worst = Math.max(worst, q.util ?? 0);
    this.parts.delete(k); this.analyze();
    return { ok: true, util: p.util, mode: p.failMode, worst, part: p };
  }
  chooseFastener(inv) {
    const L = this.level;
    if (L <= 3) return 'nail';
    if (inv.screw?.count > 0 && inv.screwdriver?.count > 0) return 'screw';
    if (inv.nail?.count > 0) return 'nail';
    if (inv.wooden_peg?.count > 0 && bestTool(inv, 'shape')) return 'peg';
    return null;
  }
  place(type, pos) {
    const sim = this.sim, inv = sim.inventory, free = sim.settings.freeBuild || sim.settings.infiniteItems;
    const p = this.makePart(type, pos);
    const err = this.validate(p); if (err) return { ok: false, reason: err };
    const spec = PARTS[type];
    const fastener = spec.fasteners ? (spec.fastener === 'screw' ? 'screw' : this.chooseFastener(inv)) : null;
    p.fastener = fastener ?? 'none';
    const need = this.recipeFor(type, spec.fasteners && fastener ? (fastener === 'peg' ? 'wooden_peg' : fastener) : null);
    p.recipeUsed = need;
    if (!p.steps.length) {
      if (!free) { const miss = this.missing(need); if (miss) return { ok: false, reason: `材料不足：${miss}` }; this.consume(need, p); }
      p.state = 'built'; p.fastened = true; p.leveled = true;
    }
    this.parts.set(keyOf(p), p); this.version++;
    const ev = p.state === 'built' ? this.resolve() : [];
    return { ok: true, part: p, events: ev };
  }
  missing(need) {
    const inv = this.sim.inventory; const out = [];
    for (const [id, n] of Object.entries(need)) if (haveCount(inv, id) < n) out.push(`${keyName(id)}×${n - haveCount(inv, id)}`);
    return out.length ? out.join('、') : null;
  }
  // 消費した木材の樹種を記録し、部品の強度・重さ・耐久に反映する
  consume(need, part) { for (const [id, n] of Object.entries(need)) { const used = consumeKey(this.sim, id, n); const wood = used.map((k) => ITEMS[k]?.material).find((m) => m?.startsWith('wood_')); if (part && wood && id.startsWith('#')) part.wood = wood; } }
  remove(p) {
    // 撤去：材料の約7割を回収（解体で一部破損）
    this.parts.delete(keyOf(p));
    if (p.state === 'built' || p.step > 0) for (const [id, n] of Object.entries(p.recipeUsed ?? {})) { const real = id.startsWith('#') ? (id === '#stone' ? 'stone' : `${id.slice(1)}_${(p.wood ?? PARTS[p.type].mat).replace('wood_', '')}`) : id; const back = ITEMS[real]?.cat === 'fastener' ? 0 : Math.floor(n * 0.7); if (back > 0 && ITEMS[real]) this.sim.addItem(real, back); }
    this.version++;
    return this.resolve();
  }
  // 作業を1工程進める（ゲーム内時間が経過し、疲労がたまる。ケガは発生しない）
  work(p) {
    const sim = this.sim, inv = sim.inventory, free = sim.settings.freeBuild || sim.settings.infiniteItems;
    if (p.state === 'built') return { ok: false, reason: '完成済みです' };
    const stepId = p.steps[p.step], info = STEP_INFO[stepId];
    let speed = 1, toolUsed = null;
    if (stepId === 'fasten') {
      const spec = PARTS[p.type];
      const job = spec.ties ? null : p.fastener === 'screw' ? 'screw' : 'nail';
      if (job) { const t = bestTool(inv, job); if (!t && !free) return { ok: false, reason: `${job === 'screw' ? 'ドライバー' : 'ハンマー'}が必要です` }; if (t) { speed = t.speed; toolUsed = t.id; } }
      if (inv.glue?.count > 0 && !spec.ties) { sim.removeItem('glue', 1); p.glued = true; }
    } else if (info.job) {
      const t = bestTool(inv, info.job);
      if (!t && !free && info.job !== 'assemble') return { ok: false, reason: `${info.name}には道具（${{ survey: '巻尺・水準器', level: 'スコップ', cut: 'ノコギリ', shape: 'ノミかカンナ' }[info.job]}）が必要です` };
      if (t) { speed = t.speed; toolUsed = t.id; } else speed = 0.6;
    }
    if (stepId === 'transport' && !free) {
      const miss = this.missing(p.recipeUsed); if (miss) return { ok: false, reason: `材料不足：${miss}` };
      this.consume(p.recipeUsed, p);
    }
    let dur = info.time / speed;
    if (stepId === 'fasten') dur = info.time * Math.ceil((PARTS[p.type].fasteners || PARTS[p.type].ties || 4) * this.recipeScale()) / speed * (this.level >= 8 ? 2 : 1);
    if (stepId === 'transport') { const kg = Object.entries(p.recipeUsed).reduce((s, [id, n]) => s + (ITEMS[id]?.mass ?? 0) * n, 0); dur = 300 * Math.max(1, kg / 50); }
    if (stepId === 'level') { this.levelGround(p); p.leveled = true; }
    if (stepId === 'fasten') p.fastened = true;
    if (toolUsed) wearTool(inv, toolUsed, Math.ceil(dur / 300));
    sim.catchUp(dur);
    sim.body.fatigue = Math.min(100, sim.body.fatigue + dur / 3600 * 6);
    sim.body.dirt = Math.min(100, sim.body.dirt + dur / 3600 * 3);
    p.step++;
    let events = [];
    if (p.step >= p.steps.length) { p.state = 'built'; this.version++; events = this.resolve(); }
    return { ok: true, step: info.name, minutes: Math.round(dur / 60), done: p.state === 'built', events };
  }
  // 整地：基礎の周囲を平均高さにならす（地形を実際に変更）
  levelGround(p) {
    const h = this.sim.world.height; const cells = [];
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) cells.push(idx(clamp(p.cx + dx, 0, SIZE - 1), clamp(p.cz + dz, 0, SIZE - 1)));
    const avg = cells.reduce((s, i) => s + h[i], 0) / cells.length;
    for (const i of cells) { h[i] = avg; this.sim.dirtyCells?.add(i); this.sim.soil.compaction[i] = Math.min(1, this.sim.soil.compaction[i] + 0.4); }
    p.y = avg;
  }
  // ===== 仕上げ・メンテナンス =====
  finish(p, kind) {
    const sim = this.sim, inv = sim.inventory, free = sim.settings.freeBuild || sim.settings.infiniteItems;
    if (p.state !== 'built') return { ok: false, reason: '完成後に施工できます' };
    const spec = PARTS[p.type];
    const T = {
      insulate: { need: { insulation: 2 }, job: null, time: 1800, ok: ['wall', 'roof', 'floor'], apply: () => { p.insulated = true; } },
      waterproof: { need: { pine_tar: 1 }, job: 'waterproof', time: 1200, apply: () => { p.waterproof = 1; } },
      paint: { need: { paint: 1 }, job: 'paint', time: 1800, apply: () => { p.paint = 1; p.weathering = Math.max(0, p.weathering - 0.5); } },
      interior: { need: { plank_pine: 5, nail: 20 }, job: 'nail', time: 3600, ok: ['wall', 'floor', 'roof'], apply: () => { p.interior = true; } },
      exterior: { need: { plank_pine: 8, nail: 30 }, job: 'nail', time: 3600, ok: ['wall'], apply: () => { p.exterior = true; } },
      clean: { need: {}, job: null, time: 900, apply: () => { p.dirt = 0; p.moss = 0; p.windowDirt = 0; } },
      repair: { need: this.repairNeed(p), job: 'nail', time: 2400, apply: () => { p.durability = 1; p.wear = 0; p.rust *= 0.3; } },
    }[kind];
    if (!T) return { ok: false, reason: '不明な作業' };
    if (T.ok && !T.ok.includes(spec.kind)) return { ok: false, reason: 'この部品には施工できません' };
    if (!free) { const miss = this.missing(T.need); if (miss) return { ok: false, reason: `材料不足：${miss}` }; }
    let speed = 1;
    if (T.job) { const t = bestTool(inv, T.job); if (!t && !free) return { ok: false, reason: '道具が必要です' }; if (t) { speed = t.speed; wearTool(inv, t.id, 2); } }
    if (!free) this.consume(T.need);
    T.apply();
    const dur = T.time / speed;
    sim.catchUp(dur);
    sim.body.fatigue = Math.min(100, sim.body.fatigue + dur / 3600 * 4);
    this.version++;
    return { ok: true, minutes: Math.round(dur / 60) };
  }
  repairNeed(p) { const [id] = Object.keys(PARTS[p.type].recipe); return { [id]: 1 }; }
  setOpen(p, open) { if (!PARTS[p.type].openable) return false; p.open = open; this.version++; return true; }
  // 足音による床の摩耗
  onFootstep(x, z, y) { const f = this.floorUnder(x, z, y); if (f && f.kind === 'floor') f.wear = Math.min(1, f.wear + 0.00015 / MATERIALS[PARTS[f.type].mat].durability); return f; }

  // ===== 時間経過（第59章） =====
  step(dt, ctx) {
    const days = dt / 86400, hours = dt / 3600, w = this.sim.weather;
    const rooms = this.sim.indoor?.rooms ?? [];
    const inside = new Set(); for (const r of rooms) for (const k of r.interiorKeys) inside.add(k);
    let changed = false;
    for (const p of this.parts.values()) {
      if (p.state !== 'built') continue;
      const s = PARTS[p.type], m = p.wood ?? s.mat;
      const cells = this.cellsTouching(p); const [cx, cz] = cells[cells.length - 1];
      const i = idx(clamp(cx, 0, SIZE - 1), clamp(cz, 0, SIZE - 1));
      const T = ctx.airTemp(i);
      const exposed = !inside.has(keyOf(p)) || p.kind === 'roof' || p.kind === 'wall';
      const protect = Math.max(p.paint, p.exterior && p.kind === 'wall' ? 0.8 : 0);
      p.age += days;
      // 雨で濡れ、乾燥する（木材）
      if (m.startsWith('wood') || m === 'fiber') {
        const wet = exposed ? w.precip * (1 - p.waterproof * 0.85) * (1 - protect * 0.7) : 0;
        p.moisture = clamp(p.moisture + (wet * 0.3 - (p.moisture - 0.12) * 0.25 * Math.max(0.2, (T + 10) / 30)) * days * 4, 0.08, 0.6);
        p.weathering = clamp(p.weathering + (exposed ? 0.0025 : 0.0003) * (1 - protect) * days, 0, 1); // 灰色化・変色
        const rot = Math.max(0, p.moisture - 0.22) * (1 - p.waterproof * 0.8) * 0.004;
        p.durability = clamp(p.durability - rot * days, 0, 1);
      }
      if (m === 'iron') { p.rust = clamp(p.rust + (exposed ? 0.003 : 0.0005) * (0.3 + w.humidity) * (1 - p.paint * 0.9) * (s.galvanized ? 0.1 : 1) * days, 0, 1); p.durability = clamp(p.durability - p.rust * 0.0005 * days, 0, 1); }
      if (exposed) {
        p.paint = Math.max(0, p.paint - 0.0012 * days * (1 + w.precip));
        p.waterproof = Math.max(0, p.waterproof - (s.waterproof ? 0.0002 : 0.0008) * days);
        p.dirt = clamp(p.dirt + (0.002 + w.precip * 0.004) * days * (p.lv === 0 ? 1 : 0.4), 0, 1);
        const shade = p.side === 'n' || this.sim.plants.canopy[i] > (p.y - this.sim.world.height[i]) + 2;
        if (p.moisture > 0.2 && shade) p.moss = clamp(p.moss + 0.003 * days, 0, 1);
        if (s.glass) p.windowDirt = clamp(p.windowDirt + 0.003 * days * (1 + w.precip), 0, 1);
      } else p.dirt = clamp(p.dirt + 0.0008 * days, 0, 1); // 室内のほこり
      // 屋根：積雪と融雪、劣化
      if (p.kind === 'roof') {
        if (w.precip > 0.02 && T < 1) p.snowSWE += w.precip * 0.02 * hours;
        if (p.snowSWE > 0 && T > 0) p.snowSWE = Math.max(0, p.snowSWE - 0.003 * T * days);
        if (s.mat === 'iron' && p.snowSWE > 0.03) { p.snowSWE *= 0.5; } // 金属屋根は雪が滑り落ちる
        if (this.sim.settings.disasters.blizzard === false) p.snowSWE = Math.min(p.snowSWE, 0.1);
        p.wear = clamp(p.wear + 0.0003 * days * (1 + w.windSpeed / 10), 0, 1);
      }
      changed = true;
    }
    if (changed) this._agingVersion = (this._agingVersion ?? 0) + 1;
    // 荷重条件（積雪・風・劣化）が変わるため定期的に構造計算
    this._acc = (this._acc ?? 0) + dt;
    if (this._acc > 1800) { this._acc = 0; return this.resolve(); }
    return [];
  }
  toJSON() { return { parts: [...this.parts.values()].map((p) => { const o = { ...p }; for (const k of Object.keys(o)) if (k.startsWith('_')) delete o[k]; return o; }), nextId: this.nextId, log: this.log }; }
  load(o) { this.parts = new Map(o.parts.map((p) => [keyOf(p), p])); this.nextId = o.nextId; this.log = o.log ?? []; this.version++; }
}
