// 第89章：キャラクターアニメーション（手足のIK・地形に合わせた足の配置・歩行/走行・斜面・岩登り・はしご・水泳・潜水・道具の持ち替え・持ち上げ・食事・飲水・座る・眠る・作業・運転）
import * as THREE from '../../vendor/three.module.js';
import { ITEMS } from '../sim/items.js';

const L1 = 0.45, L2 = 0.45, A1 = 0.3, A2 = 0.28;
// 2リンクIK：根元から目標点までの距離 d に対し、余弦定理で関節角を求める
export function twoBoneIK(d, l1 = L1, l2 = L2) {
  const dd = Math.min(Math.max(d, Math.abs(l1 - l2) + 1e-3), l1 + l2 - 1e-3);
  const a = Math.acos((l1 * l1 + dd * dd - l2 * l2) / (2 * l1 * dd)); // 根元の補正角
  const b = Math.PI - Math.acos((l1 * l1 + l2 * l2 - dd * dd) / (2 * l1 * l2)); // 関節の曲げ
  return { root: a, bend: b, reach: dd };
}
export class Avatar {
  constructor(scene, sim) {
    this.sim = sim;
    const skin = new THREE.MeshStandardMaterial({ color: 0xe0b090, roughness: 0.7 }), shirt = new THREE.MeshStandardMaterial({ color: 0x5577aa, roughness: 0.85 }), pants = new THREE.MeshStandardMaterial({ color: 0x4a4038, roughness: 0.9 });
    const cyl = (r, l, m) => { const g = new THREE.CylinderGeometry(r, r * 0.9, l, 8).translate(0, -l / 2, 0); const mesh = new THREE.Mesh(g, m); mesh.castShadow = true; return mesh; };
    this.root = new THREE.Group(); this.hips = new THREE.Group(); this.root.add(this.hips);
    this.torso = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.55, 0.22).translate(0, 0.3, 0), shirt); this.torso.castShadow = true; this.hips.add(this.torso);
    this.head = new THREE.Mesh(new THREE.SphereGeometry(0.12, 12, 10), skin); this.head.position.y = 0.72; this.head.castShadow = true; this.hips.add(this.head);
    this.legs = [-1, 1].map((s) => { const hip = new THREE.Group(); hip.position.set(s * 0.1, 0, 0); const thigh = cyl(0.07, L1, pants); const knee = new THREE.Group(); knee.position.y = -L1; const shin = cyl(0.055, L2, pants); knee.add(shin); thigh.add(knee); hip.add(thigh); this.hips.add(hip); return { hip, thigh, knee, side: s, plant: null }; });
    this.arms = [-1, 1].map((s) => { const sh = new THREE.Group(); sh.position.set(s * 0.24, 0.52, 0); const up = cyl(0.05, A1, shirt); const el = new THREE.Group(); el.position.y = -A1; const lo = cyl(0.045, A2, skin); el.add(lo); const hand = new THREE.Group(); hand.position.y = -A2; el.add(hand); up.add(el); sh.add(up); this.hips.add(sh); return { sh, up, el, hand, side: s }; });
    this.tool = new THREE.Group(); this.arms[1].hand.add(this.tool); this.toolId = null;
    scene.add(this.root);
    this.phase = 0; this.swing = 0;
  }
  setTool(id) {
    if (id === this.toolId) return; this.toolId = id;
    this.tool.clear(); if (!id) return;
    const it = ITEMS[id], len = Math.min(1.2, Math.max(it.size[0], it.size[1]));
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, len, 6).translate(0, -len / 2, 0), new THREE.MeshStandardMaterial({ color: 0x7a5a3a }));
    handle.rotation.x = Math.PI / 2; this.tool.add(handle);
    const headMat = new THREE.MeshStandardMaterial({ color: it.material === 'stone' ? 0x888880 : 0xaaaab0, metalness: it.material === 'iron' ? 0.7 : 0 });
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.03, 0.12), headMat); head.position.z = len; this.tool.add(head);
  }
  footTarget(x, z, y0) { const s = this.sim.structure.surfaceAt(x, z, y0 + 0.4); return Math.max(this.sim.heightAt(x, z), s ?? -Infinity); }
  update(dt, st) {
    const p = st.player ?? this.sim.player, yaw = p.yaw;
    const feet = p.y - (st.pose === 'sit' ? 1.1 : 1.65);
    this.root.position.set(p.x, feet, p.z); this.root.rotation.set(0, -yaw + Math.PI, 0);
    const spd = st.speed ?? 0; this.phase += dt * (spd > 0.05 ? spd * 3.2 : 0);
    this.swing = Math.max(0, this.swing - dt * 3);
    this.hips.position.set(0, 0.92, 0); this.hips.rotation.set(0, 0, 0);
    const fwd = [Math.sin(yaw), -Math.cos(yaw)], side = [Math.cos(yaw), Math.sin(yaw)];
    const pose = st.pose;
    if (pose === 'swim' || pose === 'dive') {
      this.hips.rotation.x = -Math.PI / 2 * 0.9; this.hips.position.y = 0.3;
      this.legs.forEach((l, k) => { l.thigh.rotation.x = Math.sin(this.phase * 2 + k * Math.PI) * 0.4; l.knee.rotation.x = 0.3; });
      this.arms.forEach((a, k) => { a.up.rotation.x = Math.PI + Math.sin(this.phase + k * Math.PI) * 1.4; a.el.rotation.x = 0.2; });
      return;
    }
    if (pose === 'sleep') { this.hips.rotation.z = Math.PI / 2; this.hips.position.y = 0.15; this.legs.forEach((l) => { l.thigh.rotation.x = 0; l.knee.rotation.x = 0; }); this.arms.forEach((a) => { a.up.rotation.x = 0.2; a.el.rotation.x = 0.3; }); return; }
    if (pose === 'sit' || pose === 'drive') { this.hips.position.y = 0.45; this.legs.forEach((l) => { l.thigh.rotation.x = -Math.PI / 2; l.knee.rotation.x = Math.PI / 2; }); this.arms.forEach((a) => { a.up.rotation.x = pose === 'drive' ? -1.0 : -0.3; a.el.rotation.x = pose === 'drive' ? -0.4 : -0.6; }); return; }
    if (pose === 'climb' || pose === 'ladder') {
      this.arms.forEach((a, k) => { a.up.rotation.x = Math.PI * 0.9 + Math.sin(this.phase + k * Math.PI) * 0.3; a.el.rotation.x = -0.4; });
      this.legs.forEach((l, k) => { l.thigh.rotation.x = -0.6 + Math.sin(this.phase + k * Math.PI) * 0.5; l.knee.rotation.x = 1.0; });
      return;
    }
    // 足：歩行周期で踏み出す位置を決め、地面の高さに合わせてIKで膝を曲げる（坂・段差に対応）
    const stride = Math.min(0.7, 0.25 + spd * 0.25);
    let lowest = Infinity;
    for (const l of this.legs) {
      const ph = this.phase + (l.side > 0 ? Math.PI : 0);
      const off = spd > 0.05 ? Math.sin(ph) * stride : 0, lift = spd > 0.05 ? Math.max(0, Math.cos(ph)) * 0.12 * (spd > 2.5 ? 2 : 1) : 0;
      const fx = p.x + fwd[0] * off + side[0] * l.side * 0.1, fz = p.z + fwd[1] * off + side[1] * l.side * 0.1;
      const gy = this.footTarget(fx, fz, feet) + lift;
      const hipY = feet + 0.92;
      const dy = hipY - gy; const d = Math.hypot(dy, off);
      const ik = twoBoneIK(d);
      l.thigh.rotation.x = Math.atan2(off, dy) * -1 - ik.root;
      l.knee.rotation.x = ik.bend;
      lowest = Math.min(lowest, gy);
      l.thigh.rotation.x *= 1; l.reach = ik.reach;
    }
    // 腰の高さ：低い方の足に合わせて沈める（斜面で自然に）
    this.hips.position.y = Math.min(0.92, Math.max(0.6, 0.92 - (feet - lowest) * -1));
    // 腕：歩行で振る／物を持つ／作業（道具を振る）／食事・飲水（手を口へ）
    this.arms.forEach((a, k) => {
      const ph = this.phase + (k ? 0 : Math.PI);
      a.up.rotation.set(spd > 0.05 ? Math.sin(ph) * 0.5 * Math.min(1, spd / 2) : 0.05, 0, 0); a.el.rotation.x = -0.15 - (spd > 2.5 ? 0.8 : 0);
      if (pose === 'carry') { a.up.rotation.x = -1.2; a.el.rotation.x = -0.3; a.up.rotation.z = (k ? -1 : 1) * 0.15; }
      if ((pose === 'eat' || pose === 'drink') && k === 1) { a.up.rotation.x = -0.6; a.el.rotation.x = -2.2; }
    });
    if (this.swing > 0) { const s = Math.sin(this.swing * Math.PI); this.arms[1].up.rotation.x = -2.6 * s; this.arms[1].el.rotation.x = -0.4; this.torso.rotation.x = 0.2 * s; } else this.torso.rotation.x = Math.min(0.15, spd * 0.04);
    this.head.rotation.x = -p.pitch * 0.5;
  }
  act() { this.swing = 1; }
}
