// 作物・果樹・動物（第64章の身体表現）・釣り糸の描画
import * as THREE from '../../vendor/three.module.js';
import { CROPS, CROP_INDEX, FRUIT_TREES, FRUIT_INDEX } from '../sim/farming.js';
import { SPECIES_BY_ID } from '../sim/animals.js';
import { CELL } from '../sim/world.js';

const CROP_COLOR = { wheat: 0xd8c060, rice: 0xb8c870, corn: 0xe8c040, potato: 0x6a8a3a, sweet_potato: 0x7a4a6a, tomato: 0xd83a2a, eggplant: 0x4a2a5a, pepper: 0x3a8a2a, cabbage: 0x9ac87a, lettuce: 0x8ad86a, spinach: 0x2a7a2a, carrot: 0xe87a2a, radish: 0xf0f0f0, onion: 0xc89a5a, garlic: 0xf0e8d8, soybean: 0x8a9a3a, pea: 0x7ab84a, pumpkin: 0xe8902a, cucumber: 0x3a7a2a, watermelon: 0x2a6a2a, strawberry: 0xe02a3a, sunflower: 0xf0c020, cotton: 0xf8f8f8, flax: 0x6a8ac8 };
const FRUIT_COLOR = { apple: 0xc82a2a, pear: 0xd8c860, peach: 0xf0a080, cherry: 0xa01a2a, plum: 0x6a2a5a, citrus: 0xf0902a, lemon: 0xf0e040, grape: 0x4a2a6a, fig: 0x6a4a5a, persimmon: 0xe8701a, olive: 0x5a6a2a, blueberry: 0x3a3a8a, kiwi: 0x8a6a3a, chestnut: 0x6a3a1a, walnut: 0x8a6a4a };

export class LifeRenderer {
  constructor(scene, sim) {
    this.scene = scene; this.sim = sim;
    this.farmGroup = new THREE.Group(); this.animalGroup = new THREE.Group(); scene.add(this.farmGroup, this.animalGroup);
    const g = (geo) => geo;
    this.geo = { box: g(new THREE.BoxGeometry(1, 1, 1)), sph: g(new THREE.SphereGeometry(0.5, 10, 8)), cyl: g(new THREE.CylinderGeometry(0.5, 0.5, 1, 6)), cone: g(new THREE.ConeGeometry(0.5, 1, 6)) };
    this.mats = new Map();
    this.animalMeshes = new Map();
    this.farmVer = -1; this.farmT = 0;
    this.line = new THREE.Line(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.7 }));
    this.bobber = new THREE.Mesh(this.geo.sph, new THREE.MeshStandardMaterial({ color: 0xff4020, emissive: 0x301000 })); this.bobber.scale.setScalar(0.06);
    scene.add(this.line, this.bobber);
  }
  mat(color) { if (!this.mats.has(color)) this.mats.set(color, new THREE.MeshStandardMaterial({ color, roughness: 0.85 })); return this.mats.get(color); }
  part(geo, color, sx, sy, sz, x, y, z) { const m = new THREE.Mesh(this.geo[geo], this.mat(color)); m.scale.set(sx, sy, sz); m.position.set(x, y, z); m.castShadow = true; return m; }
  // ---- 畑と果樹 ----
  syncFarm() {
    const F = this.sim.farm;
    if (++this.farmT < 20 && F.version === this.farmVer) return;
    this.farmT = 0; this.farmVer = F.version;
    for (const c of this.farmGroup.children.slice()) this.farmGroup.remove(c);
    for (const p of F.plots.values()) {
      const x0 = p.cx * CELL, z0 = p.cz * CELL, y0 = this.sim.heightAt(x0 + 1, z0 + 1);
      const soil = this.part('box', p.tilled ? 0x3a2a1a : 0x5a4a3a, CELL * 0.95, 0.05, CELL * 0.95, x0 + 1, y0 + 0.01, z0 + 1); soil.receiveShadow = true; this.farmGroup.add(soil);
      // 畝と作物（段階と生育量で大きさが変わる）
      const cr = p.crop;
      for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) {
        const x = x0 + 0.25 + r * 0.5, z = z0 + 0.25 + k * 0.5;
        if (p.weeds > 0.2 && (r + k) % 3 === 0) this.farmGroup.add(this.part('cone', 0x5a7a2a, 0.15, 0.25 * p.weeds, 0.15, x + 0.2, y0 + 0.12, z + 0.2));
        if (!cr || cr.stage === 0) continue;
        const c = CROPS[CROP_INDEX[cr.id]], g = Math.min(1, cr.gdd / c.gdd), h = (0.1 + g * (['corn', 'sunflower'].includes(c.id) ? 1.8 : ['wheat', 'rice', 'tomato', 'cotton', 'flax'].includes(c.id) ? 0.9 : 0.4)) * (0.6 + Math.min(1, cr.biomass) * 0.5);
        const leaf = cr.stage >= 6 ? 0x9a8a4a : 0x3a8a2a;
        this.farmGroup.add(this.part(['wheat', 'rice', 'corn', 'sunflower', 'flax'].includes(c.id) ? 'cyl' : 'sph', leaf, 0.12 + g * 0.2, h, 0.12 + g * 0.2, x, y0 + h / 2, z));
        if (cr.stage >= 4) this.farmGroup.add(this.part('sph', CROP_COLOR[c.id], 0.08 + g * 0.08, 0.08 + g * 0.08, 0.08 + g * 0.08, x + 0.06, y0 + h * 0.7, z));
        if (cr.stage === 3) this.farmGroup.add(this.part('sph', 0xf8f0a0, 0.06, 0.06, 0.06, x, y0 + h, z));
      }
    }
    for (const t of F.trees) {
      const sp = FRUIT_TREES[FRUIT_INDEX[t.sp]], age = Math.min(1, t.age / (sp.juv + 3)), h = 0.8 + age * 3.5, y0 = this.sim.heightAt(t.x, t.z);
      const season = this.sim.time.seasonIndex;
      this.farmGroup.add(this.part('cyl', 0x5a3a22, 0.08 + age * 0.15, h * 0.6, 0.08 + age * 0.15, t.x, y0 + h * 0.3, t.z));
      const crownR = (0.4 + age * 1.4) * (t.pruned ? 0.85 : 1 + (t.overgrowth ?? 0) * 0.2);
      if (season !== 3 || ['citrus', 'lemon', 'olive'].includes(t.sp)) this.farmGroup.add(this.part('sph', t.flowers > 0.3 ? 0xf8d8e8 : season === 2 ? 0xb8802a : 0x3a7a2a, crownR * 2, crownR * 1.6, crownR * 2, t.x, y0 + h * 0.75, t.z));
      const n = Math.min(24, t.fruits);
      for (let k = 0; k < n; k++) { const a = k * 2.4, r = crownR * 0.95; const fs = 0.04 + t.fruitSize * 0.06; this.farmGroup.add(this.part('sph', t.sugar > 0.4 ? FRUIT_COLOR[t.sp] : 0x6a9a3a, fs, fs, fs, t.x + Math.cos(a) * r, y0 + h * 0.75 + Math.sin(k * 1.3) * crownR * 0.6, t.z + Math.sin(a) * r)); }
    }
  }
  // ---- 動物：体型別のプロシージャルモデル ----
  buildAnimal(a) {
    const sp = SPECIES_BY_ID[a.sp], L = Math.max(0.05, sp.len), c = sp.color, g = new THREE.Group(), parts = {};
    const H = sp.plan === 'quad' ? L * 0.55 : sp.plan === 'bird' ? L * 0.7 : L * 0.25;
    if (sp.plan === 'insect') { parts.body = this.part('sph', c, L * 0.4, L * 0.3, L, 0, 0, 0); g.add(parts.body); parts.wl = this.part('box', 0xffffff, L * 0.9, 0.002, L * 0.5, -L * 0.4, L * 0.1, 0); parts.wr = this.part('box', 0xffffff, L * 0.9, 0.002, L * 0.5, L * 0.4, L * 0.1, 0); g.add(parts.wl, parts.wr); if (sp.flags.includes('glow')) { parts.glow = new THREE.PointLight(0xc8ff40, 0.3, 2); g.add(parts.glow); } }
    else if (sp.plan === 'bird') {
      parts.body = this.part('sph', c, L * 0.45, L * 0.45, L * 0.8, 0, H * 0.55, 0); parts.head = this.part('sph', c, L * 0.3, L * 0.3, L * 0.3, 0, H * 0.95, L * 0.35);
      parts.beak = this.part('cone', 0xe8a020, L * 0.08, L * 0.18, L * 0.08, 0, H * 0.93, L * 0.55); parts.beak.rotation.x = Math.PI / 2;
      parts.wl = this.part('box', c, L * 0.6, 0.02, L * 0.4, -L * 0.3, H * 0.6, 0); parts.wr = this.part('box', c, L * 0.6, 0.02, L * 0.4, L * 0.3, H * 0.6, 0);
      parts.legs = [this.part('cyl', 0xe8a020, 0.02, H * 0.35, 0.02, -L * 0.08, H * 0.17, 0), this.part('cyl', 0xe8a020, 0.02, H * 0.35, 0.02, L * 0.08, H * 0.17, 0)];
      g.add(parts.body, parts.head, parts.beak, parts.wl, parts.wr, ...parts.legs);
    } else {
      const thin = sp.plan === 'quad' ? 1 : 0.6;
      parts.body = this.part('sph', c, L * 0.42 * thin, L * 0.42 * thin, L, 0, H, 0);
      parts.head = this.part('sph', c, L * 0.28, L * 0.26, L * 0.34, 0, H + L * 0.16, L * 0.55);
      parts.ears = [this.part('cone', c, L * 0.06, L * 0.12, L * 0.04, -L * 0.09, H + L * 0.3, L * 0.5), this.part('cone', c, L * 0.06, L * 0.12, L * 0.04, L * 0.09, H + L * 0.3, L * 0.5)];
      parts.eyes = [this.part('sph', 0x111111, L * 0.04, L * 0.04, L * 0.02, -L * 0.08, H + L * 0.2, L * 0.71), this.part('sph', 0x111111, L * 0.04, L * 0.04, L * 0.02, L * 0.08, H + L * 0.2, L * 0.71)];
      parts.tail = this.part('cyl', c, L * 0.05, L * 0.35, L * 0.05, 0, H + L * 0.05, -L * 0.55); parts.tail.rotation.x = -0.8;
      const legH = sp.plan === 'quad' ? H : H * 0.6, lw = L * 0.09 * thin;
      parts.legs = [[-1, 1], [1, 1], [-1, -1], [1, -1]].map(([sx, sz]) => { const leg = new THREE.Group(); leg.position.set(sx * L * 0.15, H, sz * L * 0.3); leg.add(this.part('cyl', c, lw, legH, lw, 0, -legH / 2, 0)); return leg; });
      g.add(parts.body, parts.head, ...parts.ears, ...parts.eyes, parts.tail, ...parts.legs);
    }
    g.userData = { parts, H, L };
    return g;
  }
  syncAnimals() {
    const sim = this.sim, p = sim.player;
    const near = sim.animals.list.map((a) => [a, (a.x - p.x) ** 2 + (a.z - p.z) ** 2]).filter(([, d]) => d < 110 * 110).sort((x, y) => x[1] - y[1]).slice(0, 90).map(([a]) => a);
    const keep = new Set(near.map((a) => a.id));
    for (const [id, m] of this.animalMeshes) if (!keep.has(id)) { this.animalGroup.remove(m); this.animalMeshes.delete(id); }
    for (const a of near) {
      let m = this.animalMeshes.get(a.id);
      if (!m) { m = this.buildAnimal(a); this.animalMeshes.set(a.id, m); this.animalGroup.add(m); }
      const { parts, H, L } = m.userData, an = a.anim, sp = SPECIES_BY_ID[a.sp];
      const scale = 0.45 + 0.55 * Math.min(1, a.age / sp.adultDays); // 子どもは小さい
      m.scale.setScalar(scale);
      m.position.set(a.x, a.y, a.z); m.rotation.y = -a.heading + Math.PI / 2;
      // 呼吸：胴体がわずかに膨らむ
      const br = 1 + Math.sin(an.breath) * 0.025; if (parts.body) parts.body.scale.y = (parts.body.userData.sy ??= parts.body.scale.y) * br;
      // 歩容：対角の脚が交互に振れる。地形の傾きに体を合わせる
      if (parts.legs?.length === 4) parts.legs.forEach((leg, k) => { leg.rotation.x = an.pose === 'walk' || an.pose === 'run' ? Math.sin(an.gait + (k === 0 || k === 3 ? 0 : Math.PI)) * (an.pose === 'run' ? 0.7 : 0.35) : 0; });
      const ahead = sim.heightAt(a.x + Math.cos(a.heading) * L * 0.4, a.z + Math.sin(a.heading) * L * 0.4) - sim.heightAt(a.x - Math.cos(a.heading) * L * 0.4, a.z - Math.sin(a.heading) * L * 0.4);
      m.rotation.x = 0; m.rotation.z = 0; m.children.forEach(() => {});
      m.rotateX(-Math.atan2(ahead, L * 0.8) * 0.8);
      // 頭：食事・水飲みで下げる。瞬き
      if (parts.head) parts.head.position.y = (parts.head.userData.y0 ??= parts.head.position.y) - (an.pose === 'eat' || an.pose === 'drink' ? H * 0.7 : 0);
      if (parts.eyes) parts.eyes.forEach((e) => { e.scale.y = an.blink < 0.12 || an.pose === 'sleep' ? 0.002 : L * 0.04; });
      if (parts.ears) parts.ears.forEach((e, k) => { e.rotation.z = (k ? -1 : 1) * (0.2 + (an.ear > 0 ? Math.sin(an.ear * 40) * 0.4 : 0)); });
      if (parts.tail) parts.tail.rotation.z = Math.sin(an.tail) * (a.affection > 60 ? 0.6 : 0.15);
      if (parts.wl) { const fl = sp.flags.includes('fly') && a.speed > sp.walk ? Math.sin(performance.now() / (sp.plan === 'insect' ? 15 : 90)) * 0.9 : 0; parts.wl.rotation.z = fl; parts.wr.rotation.z = -fl; }
      // 睡眠姿勢：横たわる／丸くなる
      if (an.pose === 'sleep') { m.rotation.z = sp.mass > 30 ? 0 : 0; m.position.y -= H * 0.55 * scale; if (parts.legs?.length === 4) parts.legs.forEach((l) => { l.rotation.x = 1.4; }); }
    }
  }
  syncFishing(camera) {
    const F = this.sim.fishing, s = F.state;
    this.line.visible = this.bobber.visible = !!s;
    if (!s) return;
    const p = this.sim.player;
    const tip = [p.x + Math.sin(p.yaw) * (1.6 + (s.rodBend ?? 0) * -0.3), p.y + 0.6 - (s.rodBend ?? 0) * 0.5, p.z - Math.cos(p.yaw) * 1.6];
    const pts = F.linePoints(tip).map((q) => new THREE.Vector3(...q));
    this.line.geometry.setFromPoints(pts);
    const end = pts[pts.length - 1]; this.bobber.position.copy(end);
    void camera;
  }
  sync(camera) { this.syncFarm(); this.syncAnimals(); this.syncFishing(camera); }
}
