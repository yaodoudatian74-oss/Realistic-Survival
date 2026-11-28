// 建築物・家具・アイテム実体・ロープの描画（第56〜61章・第80章）
import * as THREE from '../../vendor/three.module.js';
import { PARTS, STORY, keyOf } from '../sim/structure.js';
import { ITEMS } from '../sim/items.js';
import { CELL } from '../sim/world.js';
import { EntitySystem } from '../sim/entities.js';
import { makeWoodTexture, makeDetailTexture } from './textures.js';

const MAT_COLOR = {
  wood_pine: [0.80, 0.63, 0.43], wood_oak: [0.62, 0.45, 0.29], stone: [0.62, 0.61, 0.58], brick: [0.66, 0.32, 0.22], iron: [0.55, 0.56, 0.58],
  copper: [0.78, 0.48, 0.3], glass: [0.8, 0.9, 0.95], cloth: [0.85, 0.82, 0.74], rubber: [0.1, 0.1, 0.1], soil: [0.4, 0.3, 0.2], clay: [0.6, 0.42, 0.3],
  sand: [0.86, 0.77, 0.56], gravel: [0.55, 0.54, 0.5], ice: [0.85, 0.93, 1], snow: [1, 1, 1], fiber: [0.78, 0.7, 0.42], resin: [0.75, 0.5, 0.15],
  coal: [0.12, 0.12, 0.12], ore: [0.5, 0.35, 0.3], food: [0.6, 0.4, 0.2], water: [0.3, 0.5, 0.7],
};
const GRAY = new THREE.Color(0.56, 0.56, 0.54), MOSS = new THREE.Color(0.25, 0.4, 0.15), RUST = new THREE.Color(0.55, 0.27, 0.1), PAINT = new THREE.Color(0.86, 0.84, 0.78);

export class BuildingRenderer {
  constructor(scene, sim, quality) {
    this.scene = scene; this.sim = sim;
    this.group = new THREE.Group(); this.entGroup = new THREE.Group(); this.ropeGroup = new THREE.Group();
    scene.add(this.group, this.entGroup, this.ropeGroup);
    this.wood = makeWoodTexture(quality === 'low' ? 256 : 512); this.wood.repeat.set(3, 2);
    this.stoneTex = makeDetailTexture(quality === 'low' ? 256 : 512, 7);
    this.glassMat = new THREE.MeshStandardMaterial({ color: 0xcfe8ff, transparent: true, opacity: 0.25, roughness: 0.03, metalness: 0.1 });
    this.geo = { box: new THREE.BoxGeometry(1, 1, 1), cyl: new THREE.CylinderGeometry(0.5, 0.5, 1, 12), sph: new THREE.SphereGeometry(0.5, 12, 8) };
    this.lights = Array.from({ length: 4 }, () => { const l = new THREE.PointLight(0xffb060, 0, 10, 2); scene.add(l); return l; });
    this.ghost = new THREE.Mesh(this.geo.box, new THREE.MeshBasicMaterial({ color: 0x44ff88, transparent: true, opacity: 0.35, depthWrite: false }));
    this.ghost.visible = false; scene.add(this.ghost);
    this.partVer = -1; this.entVer = -1; this.agingT = 0;
    this.meshByKey = new Map(); this.meshByEnt = new Map();
  }
  material(matId, p) {
    const c = new THREE.Color(...(MAT_COLOR[matId] ?? [0.7, 0.7, 0.7]));
    if (p) {
      if (matId.startsWith('wood')) c.lerp(GRAY, (p.weathering ?? 0) * 0.8);
      if (p.paint > 0) c.lerp(PAINT, Math.min(1, p.paint));
      if (p.rust) c.lerp(RUST, p.rust * 0.8);
      if (p.moss) c.lerp(MOSS, p.moss * 0.6);
      if (p.dirt) c.multiplyScalar(1 - p.dirt * 0.35);
      if (p.state === 'planned') return new THREE.MeshStandardMaterial({ color: 0x66aaff, transparent: true, opacity: 0.35 + 0.5 * (p.step / Math.max(1, p.steps.length)), depthWrite: false });
    }
    const map = matId.startsWith('wood') ? this.wood : ['stone', 'brick', 'gravel', 'soil', 'clay'].includes(matId) ? this.stoneTex : null;
    return new THREE.MeshStandardMaterial({ color: c, map, roughness: matId === 'iron' ? 0.45 : matId === 'glass' ? 0.05 : 0.85, metalness: matId === 'iron' || matId === 'copper' ? 0.6 : 0 });
  }
  box(w, h, d, mat, x, y, z, ry = 0) { const m = new THREE.Mesh(this.geo.box, mat); m.scale.set(w, h, d); m.position.set(x, y, z); m.rotation.y = ry; m.castShadow = m.receiveShadow = true; return m; }
  // 部品の形状
  partMesh(p) {
    const s = PARTS[p.type], S = this.sim.structure, g = new THREE.Group(), mat = this.material(p.wood ?? s.mat, p);
    const sag = (p.deform ?? 0) * 0.04;
    switch (s.kind) {
      case 'found': g.add(this.box(s.dims[0], s.dims[1], s.dims[2], mat, p.cx * CELL + CELL / 2, p.y + s.dims[1] / 2, p.cz * CELL + CELL / 2)); break;
      case 'post': g.add(this.box(s.sec, STORY, s.sec, mat, p.vx * CELL, p.y + STORY / 2, p.vz * CELL)); break;
      case 'beam': { const [x, , z] = S.centerOf(p); const m = this.box(p.side === 'n' ? CELL : s.b, s.h, p.side === 'n' ? s.b : CELL, mat, x, p.y + STORY - s.h / 2 - sag, z); g.add(m); break; }
      case 'brace': { const [x, , z] = S.centerOf(p); const m = this.box(0.08, Math.hypot(CELL, STORY), 0.08, mat, x, p.y + STORY / 2, z); m.rotation.set(p.side === 'n' ? 0 : Math.atan2(CELL, STORY), 0, p.side === 'n' ? Math.atan2(CELL, STORY) : 0); g.add(m); break; }
      case 'ladder': { const x = p.cx * CELL + 0.3, z = p.cz * CELL + 1; for (const dz of [-0.25, 0.25]) g.add(this.box(0.05, STORY, 0.05, mat, x, p.y + STORY / 2, z + dz)); for (let k = 0; k < 10; k++) g.add(this.box(0.03, 0.03, 0.5, mat, x, p.y + 0.3 + k * 0.3, z)); break; }
      case 'floor': g.add(this.box(CELL, s.t, CELL, mat, p.cx * CELL + CELL / 2, p.y + s.t / 2 - sag, p.cz * CELL + CELL / 2)); break;
      case 'roof': {
        const y = p.y + STORY;
        g.add(this.box(CELL + 0.1, Math.max(0.02, s.t), CELL + 0.1, mat, p.cx * CELL + CELL / 2, y + s.t / 2 - sag, p.cz * CELL + CELL / 2));
        if (p.snowSWE > 0.003) { const depth = p.snowSWE * 1000 / 250; g.add(this.box(CELL + 0.1, depth, CELL + 0.1, new THREE.MeshStandardMaterial({ color: 0xf4f7fb, roughness: 0.9 }), p.cx * CELL + CELL / 2, y + s.t + depth / 2 - sag, p.cz * CELL + CELL / 2)); }
        break;
      }
      case 'wall': {
        const [x, , z] = S.centerOf(p), along = p.side === 'n';
        const W = (w, h, cxOff, cy, m = mat) => this.box(along ? w : s.t, h, along ? s.t : w, m, along ? x + cxOff : x, p.y + cy, along ? z : z + cxOff);
        if (s.glass) { // 腰壁＋ガラス（開くと半分ずれる）＋上部
          g.add(W(CELL, 0.9, 0, 0.45), W(CELL, 0.6, 0, STORY - 0.3), W(0.1, 1.5, -CELL / 2 + 0.05, 1.65), W(0.1, 1.5, CELL / 2 - 0.05, 1.65));
          const pane = W(CELL / 2 - 0.1, 1.45, p.open ? 0.45 : -0.45, 1.65, this.glassMat.clone()); pane.material.opacity = 0.2 + (p.windowDirt ?? 0) * 0.5; g.add(pane);
          g.add(W(CELL / 2 - 0.1, 1.45, 0.45, 1.65, this.glassMat));
        } else if (s.door) {
          g.add(W(0.5, STORY, -CELL / 2 + 0.25, STORY / 2), W(0.5, STORY, CELL / 2 - 0.25, STORY / 2), W(1.0, STORY - 2.1, 0, 2.1 + (STORY - 2.1) / 2));
          const door = new THREE.Group(), leaf = this.box(1.0, 2.1, 0.05, this.material('wood_oak', p), 0.5, 1.05, 0);
          door.add(leaf); door.position.set(along ? x - 0.5 : x, p.y, along ? z : z - 0.5); door.rotation.y = (along ? 0 : -Math.PI / 2) + (p.open ? -Math.PI / 2 * 0.95 : 0);
          g.add(door);
        } else if (s.h) { g.add(W(0.1, s.h, -CELL / 2 + 0.05, s.h / 2), W(0.1, s.h, CELL / 2 - 0.05, s.h / 2), W(CELL, 0.08, 0, s.h * 0.35), W(CELL, 0.08, 0, s.h * 0.85)); } // 柵
        else g.add(W(CELL, STORY, 0, STORY / 2));
        break;
      }
    }
    return g;
  }
  syncParts(force = false) {
    const S = this.sim.structure;
    this.agingT += 1;
    if (!force && S.version === this.partVer && this.agingT < 50) return;
    this.agingT = 0; this.partVer = S.version;
    for (const m of this.group.children.slice()) { this.group.remove(m); m.traverse((o) => { if (o.material && o.material !== this.glassMat) o.material.dispose(); }); }
    for (const p of S.parts.values()) this.group.add(this.partMesh(p));
  }
  // ---- 家具の形状 ----
  furnitureMesh(e) {
    const it = ITEMS[e.item], f = e.f, d = it.size, g = new THREE.Group(), m = this.material(it.material, e), dark = this.material('wood_oak');
    const B = (w, h, dd, x, y, z, mm = m) => g.add(this.box(w, h, dd, mm, x, y, z));
    const W = d[0], H = d[1], D = d[2];
    switch (f.kind) {
      case 'bed': B(W, 0.3, D, 0, -H / 2 + 0.15, 0); B(W * 0.95, 0.18, D * 0.95, 0, -H / 2 + 0.39, 0, this.material('cloth')); B(W * 0.6, 0.12, 0.35, 0, -H / 2 + 0.54, -D / 2 + 0.25, this.material('cloth')); break;
      case 'chair': B(W, 0.05, D, 0, -H / 2 + 0.45, 0); B(W, 0.45, 0.04, 0, -H / 2 + 0.7, -D / 2); for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) B(0.04, 0.45, 0.04, a * (W / 2 - 0.03), -H / 2 + 0.22, b * (D / 2 - 0.03)); break;
      case 'table': case 'workbench': B(W, 0.06, D, 0, H / 2 - 0.03, 0); for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) B(0.07, H - 0.06, 0.07, a * (W / 2 - 0.05), -0.03, b * (D / 2 - 0.05)); if (f.kind === 'workbench') B(W * 0.9, 0.03, D * 0.8, 0, -H / 2 + 0.2, 0); break;
      case 'shelf': B(0.03, H, D, -W / 2, 0, 0); B(0.03, H, D, W / 2, 0, 0); for (let k = 0; k < 5; k++) B(W, 0.025, D, 0, -H / 2 + k * H / 4, 0); break;
      case 'drawers': case 'cupboard': {
        B(W, H, D * 0.9, 0, 0, -D * 0.05);
        f.slots.forEach((s, n) => { const off = (s.openAmt ?? (s.open ? 1 : 0)) * D * 0.6; B(W * 0.92, H / f.slots.length - 0.04, 0.03, 0, -H / 2 + (n + 0.5) * H / f.slots.length, D / 2 + off, f.kind === 'cupboard' ? this.glassMat : dark); });
        break;
      }
      case 'sofa': B(W, 0.4, D, 0, -H / 2 + 0.2, 0, this.material('cloth')); B(W, 0.45, 0.2, 0, -H / 2 + 0.6, -D / 2 + 0.1, this.material('cloth')); B(0.15, 0.3, D, -W / 2 + 0.07, -H / 2 + 0.55, 0, this.material('cloth')); B(0.15, 0.3, D, W / 2 - 0.07, -H / 2 + 0.55, 0, this.material('cloth')); break;
      case 'icebox': B(W, H, D, 0, 0, 0); B(W, 0.05, D, 0, H / 2, 0, dark); break;
      case 'clock': {
        B(W, H, D, 0, 0, 0, dark);
        const face = new THREE.Mesh(new THREE.CircleGeometry(W * 0.4, 24), new THREE.MeshStandardMaterial({ color: 0xf5f0e0 })); face.position.set(0, H * 0.2, D / 2 + 0.005); g.add(face);
        const t = f.shown ?? 0, hr = ((t % 43200) / 43200) * Math.PI * 2, mn = ((t % 3600) / 3600) * Math.PI * 2;
        for (const [ang, len] of [[hr, W * 0.22], [mn, W * 0.34]]) { const h = this.box(0.01, len, 0.005, this.material('iron'), Math.sin(ang) * len / 2, H * 0.2 + Math.cos(ang) * len / 2, D / 2 + 0.01); h.rotation.z = -ang; g.add(h); }
        break;
      }
      case 'lamp': B(0.15, 0.05, 0.15, 0, -H / 2 + 0.025, 0, this.material('iron')); { const gl = new THREE.Mesh(this.geo.cyl, f.lit ? new THREE.MeshBasicMaterial({ color: 0xffd28a }) : this.glassMat); gl.scale.set(0.12, 0.2, 0.12); gl.position.y = -0.03; g.add(gl); } break;
      case 'curtain': { const c = this.material('cloth'); c.color.set(0x8a6a8a); const s = f.open ? 0.25 : 1; B(W * s, H, 0.02, -W / 2 + W * s / 2, 0, 0, c); break; }
      case 'barrel': { const c = new THREE.Mesh(this.geo.cyl, m); c.scale.set(W, H, D); c.castShadow = true; g.add(c); B(0.05, 0.05, 0.15, 0, -H / 2 + 0.15, D / 2 + 0.05, this.material('iron')); if (f.faucet > 0 && f.liters > 0) { const s = new THREE.Mesh(this.geo.cyl, this.glassMat); s.scale.set(0.02 + f.faucet * 0.02, 0.15, 0.02 + f.faucet * 0.02); s.position.set(0, -H / 2 + 0.05, D / 2 + 0.1); g.add(s); } break; }
      case 'stove': case 'furnace': {
        B(W, H, D, 0, 0, 0, f.kind === 'stove' ? new THREE.MeshStandardMaterial({ color: 0x222222, roughness: 0.6, metalness: 0.5 }) : m);
        const glowT = Math.max(0, ((f.temp ?? 20) - 300) / 1000);
        B(W * 0.4, H * 0.25, 0.02, 0, -H * 0.15, D / 2 + 0.01, new THREE.MeshBasicMaterial({ color: new THREE.Color(0.1 + glowT, 0.03 + glowT * 0.45, 0.01 + glowT * 0.1) }));
        break;
      }
      case 'washtub': { const c = new THREE.Mesh(this.geo.cyl, m); c.scale.set(W, H, D); g.add(c); break; }
      case 'solar_panel': { const pnl = this.box(W, 0.04, D, new THREE.MeshStandardMaterial({ color: 0x1a2a5a, metalness: 0.6, roughness: 0.15 }), 0, 0.6, 0); pnl.rotation.x = -0.6; g.add(pnl); B(0.05, 0.6, 0.05, 0, 0.3, 0, this.material('iron')); break; }
      case 'wind_turbine': { B(0.25, H, 0.25, 0, 0, 0, this.material('iron')); const rotor = new THREE.Group(); rotor.position.set(0, H / 2, 0.3); for (let k = 0; k < 3; k++) { const bl = this.box(0.15, W / 2, 0.03, this.material('cloth'), 0, W / 4, 0); const arm = new THREE.Group(); arm.rotation.z = k * 2.094; arm.add(bl); rotor.add(arm); } g.add(rotor); g.userData.spin = rotor; g.userData.spinAxis = 'z'; break; }
      case 'water_wheel': case 'machine': { B(W, H * 0.3, D, 0, -H * 0.35, 0, this.material('iron')); const wheel = new THREE.Group(); wheel.position.set(0, 0.1, 0); for (let k = 0; k < 8; k++) { const sp = this.box(0.06, Math.min(W, H) * 0.8, 0.06, dark, 0, 0, 0); sp.rotation.z = k * 0.785; wheel.add(sp); } g.add(wheel); g.userData.spin = wheel; g.userData.spinAxis = 'z'; if (f.machine) { const tc = Math.min(1, Math.max(0, ((f.temp ?? 20) - 40) / 60)); B(W * 0.3, 0.12, 0.02, W * 0.3, H * 0.2, D / 2 + 0.01, new THREE.MeshBasicMaterial({ color: new THREE.Color(0.1 + tc, 0.6 - tc * 0.5, 0.1) })); } break; }
      case 'water_tank': case 'well': { const c = new THREE.Mesh(this.geo.cyl, m); c.scale.set(W, H, D); c.castShadow = true; g.add(c); break; }
      case 'electric_lamp': B(0.08, 0.05, 0.08, 0, H / 2, 0, this.material('iron')); { const bulb = new THREE.Mesh(this.geo.sph, f.on && f.powered ? new THREE.MeshBasicMaterial({ color: 0xfff4d0 }) : this.glassMat); bulb.scale.setScalar(0.15); g.add(bulb); } break;
      case 'tent': { const c = this.material('cloth'); c.color.set(0x5a7a4a); const t = new THREE.Mesh(new THREE.ConeGeometry(W * 0.7, H, 4), c); t.rotation.y = 0.785; t.castShadow = true; g.add(t); break; }
      case 'campfire': for (let k = 0; k < 6; k++) B(0.15, 0.12, 0.15, Math.cos(k) * 0.4, -H / 2 + 0.06, Math.sin(k) * 0.4, this.material('stone')); if (f.lit) { const fl = new THREE.Mesh(this.geo.sph, new THREE.MeshBasicMaterial({ color: 0xff8a2a })); fl.scale.set(0.35, 0.6, 0.35); g.add(fl); } break;
      default: B(W, H, D, 0, 0, 0);
    }
    return g;
  }
  itemMesh(e) {
    const it = ITEMS[e.item], d = this.sim.entities.dims(e), mat = this.material(e.material ?? it.material, e);
    if (e.item === 'log') { mat.color.multiplyScalar(0.7); }
    let m;
    if (it.shape === 'cyl' || it.shape === 'rope') { m = new THREE.Mesh(this.geo.cyl, mat); m.scale.set(d[1], d[0], d[2]); m.rotation.z = Math.PI / 2; const g = new THREE.Group(); g.add(m); m = g; }
    else if (it.shape === 'sphere') { m = new THREE.Mesh(this.geo.sph, mat); m.scale.set(...d); }
    else { m = new THREE.Mesh(this.geo.box, mat); const q = Math.min(4, e.qty ?? 1); m.scale.set(d[0], d[1] * (it.cat === 'lumber' ? q : 1), d[2]); }
    m.traverse((o) => { o.castShadow = o.receiveShadow = true; });
    return m;
  }
  syncEntities() {
    const E = this.sim.entities;
    // 形が変わる状態だけを比較（温度は100℃単位、時計は1分単位）
    const furnState = E.list.filter((e) => e.f).map((e) => { const f = e.f; return [e.id, f.lit, f.open, f.faucet > 0 && f.liters > 0, f.faucet, Math.round((f.temp ?? 0) / 100), f.shown != null ? Math.floor(f.shown / 60) : '', (f.slots ?? []).map((s) => `${s.open}${s.openAmt ?? ''}`).join('')].join(','); }).join('|');
    if (E.version !== this.entVer || furnState !== this._fs) {
      this.entVer = E.version; this._fs = furnState;
      for (const m of this.entGroup.children.slice()) this.entGroup.remove(m);
      this.meshByEnt.clear();
      for (const e of E.list) { const m = e.f ? this.furnitureMesh(e) : this.itemMesh(e); this.entGroup.add(m); this.meshByEnt.set(e.id, m); }
    }
    for (const e of E.list) {
      const m = this.meshByEnt.get(e.id); if (!m) continue;
      m.position.set(e.x, e.y, e.z); m.rotation.y = -(e.yaw ?? 0);
      if (!e.f && ITEMS[e.item].shape === 'cyl') m.children[0].rotation.x = e.roll ?? 0;
      if (m.userData.spin) m.userData.spin.rotation.z += ((e.f.rpm ?? (e.f.power === 'water_wheel' ? (e.f.output > 0 ? 6 : 0) : 0)) / 60) * 2 * Math.PI * 0.016 * (e.f.type === 'conveyor' ? 0.2 : 1);
    }
    // ロープ（たるみ付き）
    for (const m of this.ropeGroup.children.slice()) this.ropeGroup.remove(m);
    for (const r of E.ropes) {
      const e = E.byId(r.a); if (!e) continue;
      const a = new THREE.Vector3(r.anchor.x, r.anchor.y, r.anchor.z), b = new THREE.Vector3(e.x, e.y + E.halfHeight(e), e.z);
      const sag = EntitySystem.sag(r.length, a.distanceTo(b)) * 0.3, pts = [];
      for (let k = 0; k <= 12; k++) { const t = k / 12; const p = a.clone().lerp(b, t); p.y -= 4 * sag * t * (1 - t); pts.push(p); }
      this.ropeGroup.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: 0xb59a6a })));
    }
    // 照明：近い順に最大4つの灯り
    const lit = this.sim.furniture.lights().sort((a, b) => ((a.x - this.sim.player.x) ** 2 + (a.z - this.sim.player.z) ** 2) - ((b.x - this.sim.player.x) ** 2 + (b.z - this.sim.player.z) ** 2));
    this.lights.forEach((l, k) => { const e = lit[k]; if (!e) { l.intensity = 0; return; } l.position.set(e.x, e.y + 0.3, e.z); l.intensity = e.f.kind === 'lamp' ? 6 : 10 + Math.sin(performance.now() / 120) * 1.5; l.color.set(e.f.kind === 'lamp' ? 0xffc070 : 0xff8030); });
  }
  showGhost(pv, type) {
    if (!pv) { this.ghost.visible = false; return; }
    const p = pv.part, s = PARTS[type], S = this.sim.structure;
    const c = pv.ok ? (pv.util > 1 ? 0xff3333 : pv.util > 0.7 ? 0xffcc33 : 0x44ff88) : 0x888888;
    this.ghost.material.color.set(c); this.ghost.visible = true;
    const [x, y, z] = S.centerOf(p);
    switch (s.kind) {
      case 'found': this.ghost.scale.set(...s.dims); this.ghost.position.set(x, p.y + s.dims[1] / 2, z); break;
      case 'post': this.ghost.scale.set(s.sec, STORY, s.sec); this.ghost.position.set(x, y, z); break;
      case 'floor': this.ghost.scale.set(CELL, 0.05, CELL); this.ghost.position.set(x, p.y, z); break;
      case 'roof': this.ghost.scale.set(CELL, 0.05, CELL); this.ghost.position.set(x, p.y + STORY, z); break;
      default: this.ghost.scale.set(p.side === 'n' ? CELL : 0.12, s.kind === 'beam' ? 0.2 : STORY, p.side === 'n' ? 0.12 : CELL); this.ghost.position.set(x, y, z);
    }
  }
}
