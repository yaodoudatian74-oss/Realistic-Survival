// 第82章：空 / 第86章：光学表現 / 第88章：カメラ / 第98章：LOD・インスタンシング・動的解像度
import * as THREE from '../../vendor/three.module.js';
import { SIZE, CELL, idx, BIOME, SOIL } from '../sim/world.js';
import { SPECIES } from '../sim/plants.js';
import { layerAt } from '../sim/world.js';
import { makeDetailTexture, makeBarkTexture, makeCloudTexture, textureSizeFor } from './textures.js';
import { BuildingRenderer } from './buildings.js';
import { LifeRenderer } from './life.js';
import { Avatar } from './avatar.js';
import { IndustryRenderer } from './industry.js';
import { EffectComposer } from '../../vendor/postprocessing/EffectComposer.js';
import { RenderPass } from '../../vendor/postprocessing/RenderPass.js';
import { BokehPass } from '../../vendor/postprocessing/BokehPass.js';
import { AfterimagePass } from '../../vendor/postprocessing/AfterimagePass.js';
import { UnrealBloomPass } from '../../vendor/postprocessing/UnrealBloomPass.js';
import { SMAAPass } from '../../vendor/postprocessing/SMAAPass.js';
import { OutputPass } from '../../vendor/postprocessing/OutputPass.js';

const SOIL_COLORS = [[0.24, 0.17, 0.10], [0.42, 0.33, 0.22], [0.55, 0.38, 0.26], [0.86, 0.76, 0.55], [0.55, 0.53, 0.5], [0.45, 0.44, 0.43]];
const GRASS = [[0.20, 0.36, 0.13], [0.62, 0.55, 0.32], [0.45, 0.5, 0.42], [0.33, 0.5, 0.2]];

export function detectQuality() {
  const mobile = /Android|iPhone|iPad|Mobile/i.test(navigator.userAgent) || (navigator.maxTouchPoints > 1 && /Mac/.test(navigator.userAgent));
  const mem = navigator.deviceMemory ?? 4, cores = navigator.hardwareConcurrency ?? 4;
  if (mobile) return mem >= 6 ? 'medium' : 'low';
  return cores >= 8 && mem >= 8 ? 'high' : 'medium';
}

export class WorldRenderer {
  constructor(canvas, sim, quality) {
    this.sim = sim; this.quality = quality;
    this.r = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', preserveDrawingBuffer: false });
    this.pixelRatio = Math.min(window.devicePixelRatio, quality === 'low' ? 1 : quality === 'ultra' ? 2 : 1.5);
    this.r.setPixelRatio(this.pixelRatio);
    this.r.toneMapping = THREE.ACESFilmicToneMapping; // HDR → 表示域
    this.r.outputColorSpace = THREE.SRGBColorSpace;
    this.r.shadowMap.enabled = quality !== 'low';
    this.r.shadowMap.type = THREE.PCFSoftShadowMap;   // ソフトシャドウ
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(sim.settings.fov, 1, 0.1, 1400);
    this.scene.fog = new THREE.Fog(0xaabbcc, 80, 700);
    this.exposure = 1; this._normalTick = 0;
    this.buildLights(); this.buildTerrain(); this.buildWater(); this.buildPlants(); this.buildSky(); this.buildPrecip();
    this.buildings = new BuildingRenderer(this.scene, sim, quality);
    this.life = new LifeRenderer(this.scene, sim);
    this.industry = new IndustryRenderer(this.scene, sim);
    this.avatar = new Avatar(this.scene, sim);
    this.freeCam = null; this.focus = 8; this.exposureComp = 0;
    this.r.domElement.style.touchAction = 'none';
    this.view = 'first';
    this.frameTimes = [];
    this.lastPlantVersion = -1;
    this.resize();
    addEventListener('resize', () => this.resize());
    this.setupPost();
  }
  resize() { const w = innerWidth, h = innerHeight; this.r.setSize(w, h, false); this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); this.composer?.setSize(w, h); }
  // 第86・88章：ポストプロセス（被写界深度・モーションブラー・ブルーム・高品質アンチエイリアス・HDR出力）
  setupPost() {
    const c = this.composer = new EffectComposer(this.r);
    c.addPass(new RenderPass(this.scene, this.camera));
    this.bokeh = new BokehPass(this.scene, this.camera, { focus: 8, aperture: 0.0008, maxblur: 0.008 }); this.bokeh.enabled = false; c.addPass(this.bokeh);
    this.blur = new AfterimagePass(0.6); this.blur.enabled = false; c.addPass(this.blur);
    this.bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.25, 0.4, 0.92); this.bloom.enabled = this.quality === 'high' || this.quality === 'ultra'; c.addPass(this.bloom);
    c.addPass(new OutputPass());
    this.smaa = new SMAAPass(innerWidth * this.pixelRatio, innerHeight * this.pixelRatio); this.smaa.enabled = this.quality !== 'low'; c.addPass(this.smaa);
  }
  buildLights() {
    this.sun = new THREE.DirectionalLight(0xffffff, 3);
    this.sun.castShadow = true;
    const ss = { low: 512, medium: 1024, high: 2048, ultra: 4096 }[this.quality];
    this.sun.shadow.mapSize.set(ss, ss);
    const c = this.sun.shadow.camera; c.left = c.bottom = -60; c.right = c.top = 60; c.near = 1; c.far = 400;
    this.sun.shadow.bias = -0.0005; this.sun.shadow.normalBias = 0.05;
    this.scene.add(this.sun, this.sun.target);
    this.hemi = new THREE.HemisphereLight(0xbcd4ff, 0x4a3b2a, 0.8); // 間接光（空と地面の照り返し）の近似
    this.scene.add(this.hemi);
    this.moonLight = new THREE.DirectionalLight(0x8899cc, 0.0); this.scene.add(this.moonLight);
  }
  buildTerrain() {
    const N = SIZE, g = new THREE.BufferGeometry();
    const pos = new Float32Array(N * N * 3), uv = new Float32Array(N * N * 2), col = new Float32Array(N * N * 3);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const i = idx(x, y); pos[i * 3] = x * CELL; pos[i * 3 + 2] = y * CELL; uv[i * 2] = x / 4; uv[i * 2 + 1] = y / 4; }
    const index = new Uint32Array((N - 1) * (N - 1) * 6); let k = 0;
    for (let y = 0; y < N - 1; y++) for (let x = 0; x < N - 1; x++) { const a = idx(x, y), b = a + 1, c = a + N, d = c + 1; index.set([a, c, b, b, c, d], k); k += 6; }
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setIndex(new THREE.BufferAttribute(index, 1));
    this.detail = makeDetailTexture(textureSizeFor(this.quality), this.sim.seed);
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, map: this.detail, roughness: 0.95, metalness: 0 });
    this.terrain = new THREE.Mesh(g, mat); this.terrain.receiveShadow = true; this.scene.add(this.terrain);
    this.updateTerrain(true);
  }
  // 地形の色：バイオーム・土質・水分（湿ると暗く）・積雪・凍結・足跡・ひび割れ
  updateTerrain(geometry = false) {
    const s = this.sim, w = s.world, g = this.terrain.geometry, pos = g.attributes.position.array, col = g.attributes.color.array;
    const season = s.time.seasonIndex;
    for (let i = 0; i < SIZE * SIZE; i++) {
      pos[i * 3 + 1] = w.height[i] - s.soil.footprint[i] + s.weather.snowDepth(i);
      const layer = layerAt(w, i);
      const dug = w.baseHeight[i] - w.height[i] > 0.1;
      let c = SOIL_COLORS[layer.soil];
      const b = w.biome[i];
      let grassAmt = 0;
      if (!dug && layer.soil !== SOIL.SAND && s.soil.compaction[i] < 0.6) grassAmt = (b === BIOME.ICE ? 0.3 : b === BIOME.DESERT ? 0.15 : 0.85) * Math.min(1, s.soil.moisture[i] * 3);
      let gc = GRASS[b];
      if (season === 2) gc = [gc[0] * 1.5, gc[1] * 1.05, gc[2] * 0.6]; // 紅葉・枯れ草
      if (season === 3) gc = [gc[0] * 1.2, gc[1] * 0.9, gc[2] * 0.9];
      let r = c[0] * (1 - grassAmt) + gc[0] * grassAmt, gg = c[1] * (1 - grassAmt) + gc[1] * grassAmt, bb = c[2] * (1 - grassAmt) + gc[2] * grassAmt;
      if (layer.ore) { r = r * 0.7 + 0.2; gg *= 0.8; bb *= 0.8; }
      const wet = 1 - s.soil.moisture[i] * 0.35 - (s.soil.isMud(i) ? 0.15 : 0);
      r *= wet; gg *= wet; bb *= wet;
      if (s.soil.isCracked(i)) { r *= 1.1; gg *= 1.05; }
      if (s.soil.isFrozen(i)) { r = r * 0.8 + 0.12; gg = gg * 0.8 + 0.13; bb = bb * 0.8 + 0.16; }
      const sd = Math.min(1, s.weather.snowDepth(i) * 6);
      r = r * (1 - sd) + 0.93 * sd; gg = gg * (1 - sd) + 0.95 * sd; bb = bb * (1 - sd) + 0.98 * sd;
      const fp = Math.min(1, s.soil.footprint[i] * 15); r *= 1 - fp * 0.3; gg *= 1 - fp * 0.3; bb *= 1 - fp * 0.3;
      col[i * 3] = r; col[i * 3 + 1] = gg; col[i * 3 + 2] = bb;
    }
    g.attributes.color.needsUpdate = true; g.attributes.position.needsUpdate = true;
    if (geometry || this._normalTick++ % 4 === 0) g.computeVertexNormals();
  }
  buildWater() {
    const g = this.terrain.geometry.clone();
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(SIZE * SIZE * 3), 3));
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, transparent: true, opacity: 0.78, roughness: 0.08, metalness: 0.2 });
    this.waterMesh = new THREE.Mesh(g, mat); this.waterMesh.receiveShadow = true; this.scene.add(this.waterMesh);
    this.updateWater();
  }
  // 水面：水深で色、濁りで茶色、氷は白く不透明
  updateWater() {
    const s = this.sim, g = this.waterMesh.geometry, pos = g.attributes.position.array, col = g.attributes.color.array, t = performance.now() / 1000;
    for (let i = 0; i < SIZE * SIZE; i++) {
      const d = s.water.depth[i], ice = s.water.ice[i];
      const has = d > 0.015 || ice > 0.01;
      const x = i % SIZE, y = (i / SIZE) | 0;
      const wave = has ? Math.sin(x * 0.8 + t * 1.5 + y * 0.3) * 0.02 * (1 + s.weather.windSpeed / 8) * (ice > 0.01 ? 0 : 1) : 0;
      pos[i * 3 + 1] = has ? s.world.height[i] + d + ice + wave : s.world.height[i] - 0.4;
      const turb = s.water.turbidity[i], deep = Math.min(1, d / 2);
      let r = 0.12 * (1 - deep) + 0.03 * deep, gg = 0.35 * (1 - deep) + 0.15 * deep, b = 0.45 * (1 - deep) + 0.3 * deep;
      r = r * (1 - turb) + 0.42 * turb; gg = gg * (1 - turb) + 0.33 * turb; b = b * (1 - turb) + 0.2 * turb;
      if (ice > 0.01) { const k = Math.min(1, ice * 20); r = r * (1 - k) + 0.8 * k; gg = gg * (1 - k) + 0.88 * k; b = b * (1 - k) + 0.95 * k; }
      col[i * 3] = r; col[i * 3 + 1] = gg; col[i * 3 + 2] = b;
    }
    g.attributes.position.needsUpdate = true; g.attributes.color.needsUpdate = true; g.computeVertexNormals();
  }
  buildPlants() {
    const max = 7200;
    const bark = makeBarkTexture(this.quality === 'low' ? 256 : 512);
    const mk = (geo, mat) => { const m = new THREE.InstancedMesh(geo, mat, max); m.castShadow = true; m.receiveShadow = true; m.count = 0; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.scene.add(m); return m; };
    this.trunks = mk(new THREE.CylinderGeometry(0.35, 0.5, 1, 7).translate(0, 0.5, 0), new THREE.MeshStandardMaterial({ map: bark, roughness: 0.9 }));
    this.broad = mk(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8, flatShading: true }));
    this.conifer = mk(new THREE.ConeGeometry(1, 1, 8).translate(0, 0.5, 0), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85, flatShading: true }));
    this.herb = mk(new THREE.ConeGeometry(0.5, 1, 5).translate(0, 0.5, 0), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9 }));
    this.cactus = mk(new THREE.CapsuleGeometry(0.5, 1, 3, 8).translate(0, 1, 0), new THREE.MeshStandardMaterial({ color: 0x3f7a3a, roughness: 0.7 }));
    this.logsMesh = mk(new THREE.CylinderGeometry(0.5, 0.5, 1, 8).rotateZ(Math.PI / 2), new THREE.MeshStandardMaterial({ map: bark, roughness: 0.95 }));
    this.stumpsMesh = mk(new THREE.CylinderGeometry(0.5, 0.55, 0.4, 8).translate(0, 0.2, 0), new THREE.MeshStandardMaterial({ map: bark, roughness: 0.95 }));
  }
  // 第98章：遠距離の小さな植物は描画しない（距離カリング）+ GPUインスタンシング
  updatePlants() {
    const s = this.sim, M = new THREE.Matrix4(), Q = new THREE.Quaternion(), S = new THREE.Vector3(), P = new THREE.Vector3(), C = new THREE.Color(), E = new THREE.Euler();
    const px = s.player.x, pz = s.player.z, season = s.time.seasonIndex;
    const counts = { t: 0, b: 0, c: 0, h: 0, k: 0 };
    const sway = Math.sin(performance.now() / 700) * 0.5 + 0.5;
    const drawDist = this.drawDistance ?? 400;
    for (const p of s.plants.plants) {
      if (p.dead || p.stage === 0) continue;
      const sp = SPECIES[p.sp];
      const dd = (p.x - px) ** 2 + (p.z - pz) ** 2;
      if (sp.kind === 'herb' && dd > 90 * 90) continue;
      if (dd > drawDist * drawDist) continue;
      const y = s.heightAt(p.x, p.z) - 0.1;
      const lean = p.lean * (0.6 + sway * 0.4);
      E.set(Math.sin(s.weather.windDir) * lean, 0, -Math.cos(s.weather.windDir) * lean); Q.setFromEuler(E);
      if (sp.kind === 'herb') {
        S.set(0.4 + p.h, p.h, 0.4 + p.h); P.set(p.x, y, p.z); M.compose(P, Q, S);
        this.herb.setMatrixAt(counts.h, M);
        const fl = p.flower > 0.4 && sp.id === 'flower';
        C.setRGB(fl ? 0.9 : 0.3 * (season === 2 ? 2 : 1), fl ? 0.5 : 0.5 * p.leaf + 0.15, fl ? 0.7 : 0.15); this.herb.setColorAt(counts.h++, C);
        continue;
      }
      if (sp.id === 'cactus') { S.set(p.d * 1.2, p.h / 2, p.d * 1.2); P.set(p.x, y, p.z); M.compose(P, Q, S); this.cactus.setMatrixAt(counts.k++, M); continue; }
      const trunkH = sp.id === 'palm' ? p.h : p.h * 0.55;
      S.set(Math.max(0.03, p.d), trunkH, Math.max(0.03, p.d)); P.set(p.x, y, p.z); M.compose(P, Q, S);
      this.trunks.setMatrixAt(counts.t++, M);
      const cr = s.plants.crownRadius(p);
      const leafAmt = sp.deciduous ? p.leaf : 1;
      if (leafAmt < 0.05) continue;
      if (sp.id === 'pine') {
        S.set(cr, p.h * 0.8, cr); P.set(p.x, y + p.h * 0.2, p.z); M.compose(P, Q, S); this.conifer.setMatrixAt(counts.c, M);
        C.setRGB(0.12, 0.28, 0.14); this.conifer.setColorAt(counts.c++, C);
      } else {
        const rr = cr * (0.5 + leafAmt * 0.5);
        const top = new THREE.Vector3(Math.sin(s.weather.windDir) * lean * p.h, 0, -Math.cos(s.weather.windDir) * lean * p.h).applyAxisAngle(new THREE.Vector3(0, 1, 0), 0);
        S.set(rr, sp.id === 'palm' ? rr * 0.35 : rr * 0.85, rr); P.set(p.x + top.z * 0.5, y + (sp.id === 'palm' ? p.h : p.h * 0.65), p.z - top.x * 0.5); M.compose(P, Q, S);
        this.broad.setMatrixAt(counts.b, M);
        // 季節の葉色：春の新緑、夏の濃緑、秋の紅葉
        if (season === 2 && sp.deciduous) C.setRGB(0.75, sp.id === 'birch' ? 0.6 : 0.35, 0.1);
        else if (season === 0) C.setRGB(0.35, 0.6, 0.2);
        else C.setRGB(0.18, 0.4, 0.14);
        if (p.flower > 0.5) C.lerp(new THREE.Color(1, 0.85, 0.9), 0.4);
        this.broad.setColorAt(counts.b++, C);
      }
    }
    this.trunks.count = counts.t; this.broad.count = counts.b; this.conifer.count = counts.c; this.herb.count = counts.h; this.cactus.count = counts.k;
    for (const m of [this.trunks, this.broad, this.conifer, this.herb, this.cactus]) { m.instanceMatrix.needsUpdate = true; if (m.instanceColor) m.instanceColor.needsUpdate = true; }
    let n = 0;
    for (const l of s.plants.logs) {
      E.set(0, -l.dir, 0); Q.setFromEuler(E); S.set(l.length, l.diameter, l.diameter); P.set(l.x, s.heightAt(l.x, l.z) + l.diameter / 2, l.z); M.compose(P, Q, S);
      this.logsMesh.setMatrixAt(n++, M);
    }
    this.logsMesh.count = n; this.logsMesh.instanceMatrix.needsUpdate = true;
    n = 0; Q.identity();
    for (const st of s.plants.stumps) { S.set(st.d * 1.1, 1, st.d * 1.1); P.set(st.x, s.heightAt(st.x, st.z), st.z); M.compose(P, Q, S); this.stumpsMesh.setMatrixAt(n++, M); }
    this.stumpsMesh.count = n; this.stumpsMesh.instanceMatrix.needsUpdate = true;
  }
  buildSky() {
    this.skyColor = new THREE.Color();
    const starGeo = new THREE.BufferGeometry(), sp = [];
    for (let i = 0; i < 2500; i++) { const u = Math.random() * 2 - 1, th = Math.random() * Math.PI * 2, r = 1200; const s = Math.sqrt(1 - u * u); sp.push(Math.cos(th) * s * r, Math.abs(u) * r, Math.sin(th) * s * r); }
    starGeo.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3));
    this.stars = new THREE.Points(starGeo, new THREE.PointsMaterial({ color: 0xffffff, size: 1.6, sizeAttenuation: false, transparent: true, fog: false }));
    this.scene.add(this.stars);
    this.moon = new THREE.Mesh(new THREE.SphereGeometry(18, 24, 16), new THREE.MeshBasicMaterial({ color: 0xeeeedd, fog: false }));
    this.sunDisc = new THREE.Mesh(new THREE.SphereGeometry(25, 24, 16), new THREE.MeshBasicMaterial({ color: 0xffeeaa, fog: false }));
    this.scene.add(this.moon, this.sunDisc);
    this.cloudTex = makeCloudTexture(this.quality === 'low' ? 256 : 512); this.cloudTex.repeat.set(3, 3);
    this.clouds = new THREE.Mesh(new THREE.PlaneGeometry(3000, 3000).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ map: this.cloudTex, transparent: true, side: THREE.DoubleSide, depthWrite: false, fog: false }));
    this.clouds.position.y = 320; this.scene.add(this.clouds);
    this.aurora = new THREE.Mesh(new THREE.PlaneGeometry(1600, 260, 1, 1), new THREE.MeshBasicMaterial({ color: 0x33ff99, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false, fog: false, blending: THREE.AdditiveBlending }));
    this.scene.add(this.aurora);
    this.rainbow = new THREE.Mesh(new THREE.TorusGeometry(380, 12, 8, 64, Math.PI), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, vertexColors: false, depthWrite: false, fog: false }));
    this.scene.add(this.rainbow);
  }
  buildPrecip() {
    const n = 4000, g = new THREE.BufferGeometry(), p = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { p[i * 3] = (Math.random() - 0.5) * 80; p[i * 3 + 1] = Math.random() * 40; p[i * 3 + 2] = (Math.random() - 0.5) * 80; }
    g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    this.precip = new THREE.Points(g, new THREE.PointsMaterial({ color: 0xaaccff, size: 0.12, transparent: true, opacity: 0.6 }));
    this.scene.add(this.precip);
  }
  // 色温度(K)→RGB 近似
  static kelvin(k) {
    const t = k / 100; let r, g, b;
    r = t <= 66 ? 255 : 329.7 * Math.pow(t - 60, -0.133);
    g = t <= 66 ? 99.47 * Math.log(t) - 161.1 : 288.1 * Math.pow(t - 60, -0.0755);
    b = t >= 66 ? 255 : t <= 19 ? 0 : 138.5 * Math.log(t - 10) - 305;
    return new THREE.Color(Math.min(255, Math.max(0, r)) / 255, Math.min(255, Math.max(0, g)) / 255, Math.min(255, Math.max(0, b)) / 255);
  }
  updateSky(dt) {
    const s = this.sim, w = s.weather, sun = s.time.sunPosition(), moon = s.time.moonPosition();
    const dir = (alt, az) => new THREE.Vector3(Math.sin(az) * Math.cos(alt), Math.sin(alt), -Math.cos(az) * Math.cos(alt));
    const sd = dir(sun.altitude, sun.azimuth), md = dir(moon.altitude, moon.azimuth);
    const center = new THREE.Vector3(s.player.x, 0, s.player.z);
    this.sun.position.copy(center).addScaledVector(sd, 200); this.sun.target.position.copy(center);
    this.sunDisc.position.copy(this.camera.position).addScaledVector(sd, 1100);
    this.moon.position.copy(this.camera.position).addScaledVector(md, 1100);
    const day = Math.max(0, Math.min(1, sun.altitude * 6 + 0.3));
    const cloud = w.cloudCover;
    const sunCol = WorldRenderer.kelvin(s.time.sunColorTemperature());
    this.sun.color.copy(sunCol);
    this.sun.intensity = Math.max(0, Math.sin(sun.altitude)) * 3.2 * (1 - cloud * 0.75);
    const moonLit = Math.sin(s.time.moonPhase() * Math.PI); // 満月で明るい
    this.moonLight.position.copy(center).addScaledVector(md, 200);
    this.moonLight.intensity = moon.altitude > 0 ? 0.25 * moonLit * (1 - cloud) : 0;
    this.hemi.intensity = 0.15 + day * 0.85 * (1 - cloud * 0.3);
    // 大気散乱の近似：天頂は青、太陽が低いと朝焼け・夕焼け
    const zenith = new THREE.Color(0.25, 0.5, 0.95).multiplyScalar(day);
    const low = Math.max(0, 1 - Math.abs(sun.altitude) * 5);
    const sunset = new THREE.Color(1.0, 0.45, 0.2).multiplyScalar(low * 0.8);
    this.skyColor.copy(zenith).add(sunset).lerp(new THREE.Color(0.55, 0.57, 0.6).multiplyScalar(0.2 + day * 0.7), cloud * 0.7);
    this.skyColor.add(new THREE.Color(0.01, 0.015, 0.04));
    if (w.sandstorm) this.skyColor.lerp(new THREE.Color(0.75, 0.6, 0.4).multiplyScalar(day + 0.1), 0.7);
    if (w.lightningFlash > 0) this.skyColor.lerp(new THREE.Color(1, 1, 1), w.lightningFlash * 0.6);
    this.scene.background = this.skyColor;
    this.scene.fog.color.copy(this.skyColor);
    const fogNear = w.sandstorm ? 5 : 40 + (1 - w.fog) * 120 - w.precip * 60;
    this.scene.fog.near = Math.max(2, fogNear); this.scene.fog.far = w.sandstorm ? 60 : Math.max(60, (this.drawDistance ?? 700) * (1 - w.fog * 0.85) - w.precip * 250);
    this.stars.material.opacity = Math.max(0, 1 - day * 2) * (1 - cloud);
    this.stars.position.copy(this.camera.position);
    this.cloudTex.offset.x += Math.cos(w.windDir) * w.windSpeed * dt * 0.00003;
    this.cloudTex.offset.y += Math.sin(w.windDir) * w.windSpeed * dt * 0.00003;
    this.clouds.material.opacity = 0.2 + cloud * 0.8;
    this.clouds.material.color.setScalar(0.3 + day * 0.7 - cloud * 0.3);
    this.clouds.position.x = s.player.x; this.clouds.position.z = s.player.z;
    this.aurora.material.opacity = w.aurora * 0.25 * (1 - cloud);
    this.aurora.position.set(s.player.x, 200, s.player.z - 600);
    this.rainbow.material.opacity = w.rainbow ? 0.18 : 0;
    this.rainbow.material.color.setHSL((performance.now() / 4000) % 1, 0.7, 0.6);
    this.rainbow.position.copy(this.camera.position).addScaledVector(new THREE.Vector3(-sd.x, 0, -sd.z).normalize(), 600); this.rainbow.lookAt(this.camera.position);
    // 自動露出（明暗順応）
    const target = 1 / Math.max(0.35, day * (1 - cloud * 0.4) + 0.05);
    this.exposure += (Math.min(2.2, target) - this.exposure) * Math.min(1, dt * 0.5);
    this.r.toneMappingExposure = this.exposure * 0.9;
  }
  updatePrecip(dt) {
    const s = this.sim, w = s.weather, i = s.playerCell(), snow = s.airT[i] < 1;
    const pos = this.precip.geometry.attributes.position.array;
    this.precip.visible = w.precip > 0.05 || w.sandstorm;
    if (!this.precip.visible) return;
    const vy = w.sandstorm ? -1 : snow ? -1.5 : -14, wx = Math.cos(w.windDir) * w.windSpeed, wz = Math.sin(w.windDir) * w.windSpeed;
    const active = Math.floor(pos.length / 3 * (w.sandstorm ? 1 : w.precip));
    this.precip.geometry.setDrawRange(0, active);
    for (let k = 0; k < active; k++) {
      pos[k * 3] += wx * dt * (snow ? 0.5 : 0.2); pos[k * 3 + 1] += vy * dt; pos[k * 3 + 2] += wz * dt * (snow ? 0.5 : 0.2);
      if (pos[k * 3 + 1] < -5 || Math.abs(pos[k * 3]) > 40 || Math.abs(pos[k * 3 + 2]) > 40) { pos[k * 3] = (Math.random() - 0.5) * 80; pos[k * 3 + 1] = 35; pos[k * 3 + 2] = (Math.random() - 0.5) * 80; }
    }
    this.precip.geometry.attributes.position.needsUpdate = true;
    this.precip.position.set(s.player.x, s.player.y - 10, s.player.z);
    this.precip.material.color.set(w.sandstorm ? 0xcaa070 : snow ? 0xffffff : 0xaaccff);
    this.precip.material.size = w.sandstorm ? 0.08 : snow ? 0.18 : 0.08;
  }
  // 第98章：動的解像度・動的描画距離（フレーム時間で調整、発熱対策）
  adapt(frameMs) {
    this.frameTimes.push(frameMs); if (this.frameTimes.length < 60) return;
    const avg = this.frameTimes.reduce((a, b) => a + b, 0) / this.frameTimes.length; this.frameTimes.length = 0;
    const maxPR = Math.min(devicePixelRatio, this.quality === 'ultra' ? 2 : 1.5);
    if (avg > 30 && this.pixelRatio > 0.6) this.pixelRatio = Math.max(0.6, this.pixelRatio - 0.15);
    else if (avg < 18 && this.pixelRatio < maxPR) this.pixelRatio = Math.min(maxPR, this.pixelRatio + 0.1);
    this.r.setPixelRatio(this.pixelRatio);
    this.drawDistance = Math.max(200, Math.min(700, (this.drawDistance ?? 500) + (avg > 30 ? -50 : avg < 18 ? 25 : 0)));
    this.camera.far = this.drawDistance + 800; this.camera.updateProjectionMatrix();
  }
  render(dt, cam) {
    const s = this.sim;
    this.camera.fov = s.settings.fov; this.camera.updateProjectionMatrix();
    const src = this.freeCam ?? s.player;
    const eye = new THREE.Vector3(src.x, src.y + (this.freeCam ? 0 : cam.bob ?? 0), src.z);
    const fwd = new THREE.Vector3(Math.sin(src.yaw) * Math.cos(src.pitch), Math.sin(src.pitch), -Math.cos(src.yaw) * Math.cos(src.pitch));
    this.avatar.update(dt, cam.avatar ?? {});
    this.avatar.root.visible = this.view !== 'first' || !!this.freeCam;
    if (this.view === 'third' && !this.freeCam) this.camera.position.copy(eye).addScaledVector(fwd, -4).add(new THREE.Vector3(0, 0.8, 0));
    else this.camera.position.copy(eye);
    this.camera.lookAt(eye.clone().add(fwd));
    // 水中視点：カメラが水面より下なら青く霞み、音もこもる
    const ci = idx(Math.max(0, Math.min(SIZE - 1, Math.floor(this.camera.position.x / CELL))), Math.max(0, Math.min(SIZE - 1, Math.floor(this.camera.position.z / CELL))));
    this.underwater = this.camera.position.y < s.world.height[ci] + s.water.depth[ci] && s.water.depth[ci] > 0.2;
    this.updateSky(dt); this.updatePrecip(dt);
    if (s.underground.inside) { this.sun.intensity = 0; this.moonLight.intensity = 0; this.hemi.intensity = 0.03; const c = new THREE.Color(0.02, 0.02, 0.025); this.scene.background = c; this.scene.fog.color.copy(c); this.scene.fog.near = 2; this.scene.fog.far = 30; this.stars.material.opacity = 0; this.clouds.visible = false; this.terrain.visible = false; this.waterMesh.visible = false; } else { this.clouds.visible = true; this.terrain.visible = true; this.waterMesh.visible = true; }
    if (this.underwater) { const c = new THREE.Color(0.05, 0.22, 0.3).lerp(new THREE.Color(0.25, 0.2, 0.1), s.water.turbidity[ci]); this.scene.fog.color.copy(c); this.scene.background = c; this.scene.fog.near = 0.5; this.scene.fog.far = 4 + s.water.clarity(ci) * 18; }
    this.r.toneMappingExposure *= Math.pow(2, this.exposureComp);
    this.bokeh.enabled = !!s.settings.depthOfField; if (this.bokeh.enabled) this.bokeh.uniforms.focus.value = this.focus;
    this.blur.enabled = !!s.settings.motionBlur;
    this.buildings.syncParts(); this.buildings.syncEntities(); this.life.sync(this.camera); this.industry.sync(dt);
    this.composer.render(dt);
    if (this.captureNext) { const cb = this.captureNext; this.captureNext = null; this.r.domElement.toBlob(cb, 'image/png'); }
  }
}
