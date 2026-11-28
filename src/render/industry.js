// 電線・配管・乗り物・船・地下洞窟の描画（第74〜79・85章）
import * as THREE from '../../vendor/three.module.js';
import { VEHICLE_TYPES, BOAT_TYPES } from '../sim/vehicles.js';
import { SIZE, CELL, idx } from '../sim/world.js';
import { EntitySystem } from '../sim/entities.js';

export class IndustryRenderer {
  constructor(scene, sim) {
    this.scene = scene; this.sim = sim;
    this.lines = new THREE.Group(); this.vehGroup = new THREE.Group(); this.cave = new THREE.Group(); scene.add(this.lines, this.vehGroup, this.cave);
    this.vmeshes = new Map(); this.caveKey = '';
    this.mat = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.6, ...o });
    this.rock = this.mat(0x5a5650, { roughness: 0.95 }); this.caveWater = this.mat(0x1a4a5a, { transparent: true, opacity: 0.8, roughness: 0.05 });
    this.box = new THREE.BoxGeometry(1, 1, 1); this.cyl = new THREE.CylinderGeometry(0.5, 0.5, 1, 14); this.cone = new THREE.ConeGeometry(0.5, 1, 6);
  }
  mesh(geo, mat, sx, sy, sz, x, y, z) { const m = new THREE.Mesh(geo, mat); m.scale.set(sx, sy, sz); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; return m; }
  syncLines() {
    const E = this.sim.entities, key = this.sim.power.wires.length + ':' + this.sim.plumbing.pipes.length + ':' + E.version;
    if (key === this.lineKey) return; this.lineKey = key;
    this.lines.clear();
    for (const [list, color, sag] of [[this.sim.power.wires, 0x222222, 1], [this.sim.plumbing.pipes, 0x8a8a90, 0]]) for (const w of list) {
      const a = E.byId(w.a), b = E.byId(w.b); if (!a || !b) continue;
      const A = new THREE.Vector3(a.x, a.y + 0.4, a.z), B = new THREE.Vector3(b.x, b.y + 0.4, b.z), s = sag ? EntitySystem.sag(w.len, A.distanceTo(B)) * 0.6 + 0.2 : 0;
      const pts = []; for (let k = 0; k <= 16; k++) { const t = k / 16, p = A.clone().lerp(B, t); p.y -= 4 * s * t * (1 - t); if (!sag) p.y = Math.max(p.y, this.sim.heightAt(p.x, p.z) + 0.05); pts.push(p); }
      this.lines.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color, linewidth: 2 })));
    }
  }
  buildVehicle(v) {
    const g = new THREE.Group();
    if (v.boat) {
      const B = BOAT_TYPES[v.type];
      g.add(this.mesh(this.box, this.mat(0x8a5a32), B.B, 0.5, B.L, 0, 0.25, 0));
      g.add(this.mesh(this.box, this.mat(0x6a4426), B.B * 0.8, 0.1, B.L * 0.8, 0, 0.45, 0));
      if (B.prop === 'sail') { g.add(this.mesh(this.cyl, this.mat(0xd8d0c0), 0.08, 5, 0.08, 0, 2.8, 0.3)); g.userData.sail = this.mesh(this.box, this.mat(0xf4f0e6, { side: THREE.DoubleSide }), 0.02, 3.8, 2.2, 0, 2.6, -0.8); g.add(g.userData.sail); }
      if (B.prop === 'motor') g.add(this.mesh(this.box, this.mat(0x222222), 0.3, 0.6, 0.3, 0, 0.5, -B.L / 2));
      return g;
    }
    const T = VEHICLE_TYPES[v.type], col = { pickup: 0xe8e8e0, van: 0x4a7aa8, tractor: 0xc83a1a, snowmobile: 0x1a1a1a }[v.type];
    g.add(this.mesh(this.box, this.mat(col, { metalness: 0.3, roughness: 0.4 }), T.W, 0.6, T.L, 0, 0.7, 0));
    g.add(this.mesh(this.box, this.mat(0x9ab8d0, { metalness: 0.5, roughness: 0.1 }), T.W * 0.9, 0.6, T.L * (v.type === 'van' ? 0.75 : 0.35), 0, 1.3, v.type === 'van' ? -0.2 : T.L * 0.2));
    g.userData.wheels = [];
    if (v.type !== 'snowmobile') for (const [sx, sz] of [[-1, 1], [1, 1], [-1, -1], [1, -1]]) { const w = this.mesh(this.cyl, this.mat(0x111111), T.r * 2, 0.25, T.r * 2, sx * T.W / 2, T.r, sz * T.wheelbase / 2); w.rotation.z = Math.PI / 2; g.add(w); g.userData.wheels.push(w); }
    else g.add(this.mesh(this.box, this.mat(0x222222), 0.6, 0.3, 2.4, 0, 0.15, -0.3));
    return g;
  }
  syncVehicles(dt) {
    for (const v of this.sim.vehicles.list) {
      let g = this.vmeshes.get(v.id); if (!g) { g = this.buildVehicle(v); this.vmeshes.set(v.id, g); this.vehGroup.add(g); }
      g.position.set(v.x, v.y - (v.boat ? 0.2 : 0.1), v.z); g.rotation.set(0, 0, 0); g.rotateY(-v.yaw + Math.PI); g.rotateX(v.pitch ?? 0); g.rotateZ(v.roll ?? 0);
      for (const w of g.userData.wheels ?? []) w.rotation.x += v.v * dt / VEHICLE_TYPES[v.type].r;
      if (g.userData.sail) { g.userData.sail.visible = v.sail > 0; g.userData.sail.rotation.y = Math.sin(this.sim.weather.windDir) * 0.5; }
      // 汚れ：泥で車体が茶色くなる
      const body = g.children[0]; if (body?.material && !v.boat) body.material.color.lerpColors(new THREE.Color({ pickup: 0xe8e8e0, van: 0x4a7aa8, tractor: 0xc83a1a, snowmobile: 0x1a1a1a }[v.type]), new THREE.Color(0x5a4a30), v.dirt * 0.7);
    }
  }
  // 地下洞窟：プレイヤー周辺の空洞セルの床・天井・壁・鍾乳石・地下湖
  syncCave() {
    const U = this.sim.underground, p = this.sim.player;
    if (!U.inside) { this.cave.visible = false; return; }
    this.cave.visible = true;
    const pcx = Math.floor(p.x / CELL), pcz = Math.floor(p.z / CELL), key = `${pcx},${pcz},${U.version}`;
    if (key === this.caveKey) return; this.caveKey = key;
    this.cave.clear();
    const R = 12;
    for (let dz = -R; dz <= R; dz++) for (let dx = -R; dx <= R; dx++) {
      const cx = pcx + dx, cz = pcz + dz; if (cx < 1 || cz < 1 || cx >= SIZE - 1 || cz >= SIZE - 1) continue;
      const i = idx(cx, cz); if (!U.isOpen(i)) continue;
      const fy = U.floorY[i], h = U.open[i] === 1 ? 4 + (i % 3) : 3, x = cx * CELL + 1, z = cz * CELL + 1;
      this.cave.add(this.mesh(this.box, this.rock, CELL, 0.3, CELL, x, fy - 0.15, z), this.mesh(this.box, this.rock, CELL, 0.4, CELL, x, fy + h + 0.2, z));
      for (const [j, ox, oz] of [[i - 1, -1, 0], [i + 1, 1, 0], [i - SIZE, 0, -1], [i + SIZE, 0, 1]]) if (!U.isOpen(j)) this.cave.add(this.mesh(this.box, this.rock, ox ? 0.4 : CELL, h, oz ? 0.4 : CELL, x + ox * CELL / 2, fy + h / 2, z + oz * CELL / 2));
      if (U.stal[i] > 0) { const st = this.mesh(this.cone, this.mat(0xd8d0c0, { roughness: 0.5 }), 0.25, U.stal[i], 0.25, x + 0.3, fy + h - U.stal[i] / 2, z - 0.2); st.rotation.x = Math.PI; this.cave.add(st, this.mesh(this.cone, this.mat(0xd0c8b8), 0.3, U.stal[i] * 0.6, 0.3, x + 0.3, fy + U.stal[i] * 0.3, z - 0.2)); }
      if (U.water[i] > 0) this.cave.add(this.mesh(this.box, this.caveWater, CELL, 0.02, CELL, x, fy + U.water[i], z));
    }
  }
  sync(dt) { this.syncLines(); this.syncVehicles(dt); this.syncCave(); }
}
