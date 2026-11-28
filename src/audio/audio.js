// 第90章：超リアル音響（WebAudioによるプロシージャル合成。音声ファイル不要・オフライン動作）
// 3D空間音響（HRTF）・距離減衰・遮蔽・室内/洞窟の残響・水中・地面ごとの足音・素材ごとの衝突音・作業音・環境音・動物・機械・車両・料理
export const SURFACE_SOUND = {
  soil: { f: 180, q: 0.8, decay: 0.09, noise: 0.9 }, mud: { f: 120, q: 1.5, decay: 0.15, noise: 0.7, squelch: true }, sand: { f: 2600, q: 0.4, decay: 0.12, noise: 1 },
  gravel: { f: 3200, q: 0.6, decay: 0.1, noise: 1, crunch: true }, stone: { f: 900, q: 2, decay: 0.05, noise: 0.5 }, snow: { f: 1400, q: 0.5, decay: 0.16, noise: 1, crunch: true },
  wood: { f: 320, q: 3, decay: 0.12, noise: 0.4 }, water: { f: 700, q: 0.7, decay: 0.25, noise: 1, splash: true }, ice: { f: 1800, q: 4, decay: 0.06, noise: 0.3 },
};
// 衝突音：材料ごとの固有振動（硬い・重い物は高く長く響く）
export function impactSound(material, mass, speed) {
  const base = { wood_pine: 380, wood_oak: 420, stone: 900, iron: 1600, copper: 1400, glass: 2600, brick: 800, cloth: 120, soil: 150, ice: 2000, rubber: 90 }[material] ?? 500;
  const ring = { iron: 0.9, copper: 0.8, glass: 0.6, stone: 0.15, wood_oak: 0.2, wood_pine: 0.15 }[material] ?? 0.05;
  return { freq: base / Math.cbrt(Math.max(0.05, mass)), gain: Math.min(1, speed * Math.sqrt(mass) * 0.05), decay: 0.05 + ring * 1.5 };
}
export function footstepSurface(g, onFloor) {
  if (g.water > 0.1) return 'water';
  if (onFloor) return onFloor;
  if (g.snow > 0.03) return 'snow';
  if (g.ice > 0.01) return 'ice';
  if (g.mud) return 'mud';
  return { 腐葉土: 'soil', ローム: 'soil', 粘土: 'soil', 砂: 'sand', 砂利: 'gravel', 岩盤: 'stone' }[g.soil] ?? 'soil';
}
// 残響時間：屋外0.3秒、室内はSabine式の値、洞窟は2〜4秒
export function reverbTime(env) { return env.cave ? 3 : env.room ? env.rt60 : 0.3; }
// 遮蔽：壁越し・水中は高音が減衰
export function occlusion(blocked, underwater) { return { cutoff: underwater ? 400 : blocked ? 900 : 18000, gain: underwater ? 0.5 : blocked ? 0.35 : 1 }; }

export class AudioEngine {
  constructor() { this.ctx = null; this.enabled = false; this.voices = []; }
  start() {
    if (this.ctx) return;
    const AC = globalThis.AudioContext || globalThis.webkitAudioContext; if (!AC) return;
    const c = this.ctx = new AC();
    this.master = c.createGain(); this.master.gain.value = 0.6;
    this.lowpass = c.createBiquadFilter(); this.lowpass.type = 'lowpass'; this.lowpass.frequency.value = 18000;
    this.dry = c.createGain(); this.wet = c.createGain(); this.conv = c.createConvolver();
    this.master.connect(this.lowpass); this.lowpass.connect(this.dry); this.lowpass.connect(this.conv); this.conv.connect(this.wet);
    this.dry.connect(c.destination); this.wet.connect(c.destination);
    this.noiseBuf = c.createBuffer(1, c.sampleRate * 2, c.sampleRate); const d = this.noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    // 環境音（風・雨・川）：ノイズを帯域フィルタで成形し、天候で音量が変わる
    this.amb = {};
    for (const [k, type, f, q] of [['wind', 'bandpass', 500, 0.5], ['rain', 'highpass', 1500, 0.3], ['river', 'bandpass', 900, 0.8], ['fire', 'bandpass', 2500, 0.6]]) {
      const src = c.createBufferSource(); src.buffer = this.noiseBuf; src.loop = true;
      const flt = c.createBiquadFilter(); flt.type = type; flt.frequency.value = f; flt.Q.value = q;
      const g = c.createGain(); g.gain.value = 0; src.connect(flt); flt.connect(g); g.connect(this.master); src.start();
      this.amb[k] = { g, flt };
    }
    this.setReverb(0.3); this.enabled = true; this.rt = 0.3;
  }
  setReverb(rt60) {
    const c = this.ctx, len = Math.max(0.1, rt60) * c.sampleRate, b = c.createBuffer(2, len, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) { const d = b.getChannelData(ch); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3) * Math.exp(-6.9 * i / len); }
    this.conv.buffer = b; this.wet.gain.value = Math.min(0.6, rt60 / 4); this.rt = rt60;
  }
  listener(pos, fwd) {
    const L = this.ctx.listener;
    if (L.positionX) { L.positionX.value = pos[0]; L.positionY.value = pos[1]; L.positionZ.value = pos[2]; L.forwardX.value = fwd[0]; L.forwardY.value = fwd[1]; L.forwardZ.value = fwd[2]; L.upX.value = 0; L.upY.value = 1; L.upZ.value = 0; }
    else { L.setPosition(...pos); L.setOrientation(...fwd, 0, 1, 0); }
  }
  // 3D音源：HRTFパンニング＋逆距離減衰＋遮蔽
  voice(pos, build, { gain = 0.5, blocked = false, dur = 0.3 } = {}) {
    if (!this.enabled) return;
    const c = this.ctx, pan = c.createPanner(); pan.panningModel = 'HRTF'; pan.distanceModel = 'inverse'; pan.refDistance = 2; pan.maxDistance = 200; pan.rolloffFactor = 1.2;
    if (pan.positionX) { pan.positionX.value = pos[0]; pan.positionY.value = pos[1]; pan.positionZ.value = pos[2]; } else pan.setPosition(...pos);
    const occ = c.createBiquadFilter(); occ.type = 'lowpass'; const o = occlusion(blocked, false); occ.frequency.value = o.cutoff;
    const g = c.createGain(); g.gain.value = gain * o.gain;
    build(c, g); g.connect(occ); occ.connect(pan); pan.connect(this.master);
    setTimeout(() => { try { pan.disconnect(); } catch { /* 済 */ } }, (dur + 0.5) * 1000);
  }
  noiseHit(pos, f, q, decay, gain, opts) {
    this.voice(pos, (c, out) => { const s = c.createBufferSource(); s.buffer = this.noiseBuf; const flt = c.createBiquadFilter(); flt.type = 'bandpass'; flt.frequency.value = f; flt.Q.value = q; const e = c.createGain(); const t = c.currentTime; e.gain.setValueAtTime(gain, t); e.gain.exponentialRampToValueAtTime(0.001, t + decay); s.connect(flt); flt.connect(e); e.connect(out); s.start(t, Math.random()); s.stop(t + decay + 0.05); }, { ...opts, dur: decay });
  }
  tone(pos, f, decay, gain, opts, type = 'sine', sweep = 1) {
    this.voice(pos, (c, out) => { const o = c.createOscillator(); o.type = type; const t = c.currentTime; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f * sweep), t + decay); const e = c.createGain(); e.gain.setValueAtTime(gain, t); e.gain.exponentialRampToValueAtTime(0.001, t + decay); o.connect(e); e.connect(out); o.start(t); o.stop(t + decay + 0.05); }, { ...opts, dur: decay });
  }
  footstep(pos, surface, heavy = 1, opts) { const s = SURFACE_SOUND[surface] ?? SURFACE_SOUND.soil; this.noiseHit(pos, s.f * (0.9 + Math.random() * 0.2), s.q, s.decay, 0.3 * heavy, opts); if (s.splash) this.noiseHit(pos, 400, 0.5, 0.35, 0.2, opts); if (surface === 'wood') this.tone(pos, 140, 0.08, 0.15, opts); }
  impact(pos, material, mass, speed, opts) { const s = impactSound(material, mass, speed); this.tone(pos, s.freq, s.decay, s.gain, opts, 'triangle', 0.9); this.noiseHit(pos, s.freq * 2, 1, 0.05, s.gain * 0.5, opts); }
  // 作業音：木材加工・金属加工・掘削・料理
  work(pos, kind, opts) {
    const K = { chop: () => { this.tone(pos, 220, 0.15, 0.5, opts, 'triangle', 0.6); this.noiseHit(pos, 1200, 1, 0.08, 0.4, opts); }, saw: () => { for (let k = 0; k < 4; k++) setTimeout(() => this.noiseHit(pos, 2400 + k * 200, 2, 0.18, 0.25, opts), k * 200); }, hammer: () => { this.tone(pos, 1800, 0.25, 0.4, opts, 'square', 0.98); this.noiseHit(pos, 3000, 2, 0.04, 0.3, opts); }, metal: () => this.tone(pos, 2400, 0.8, 0.3, opts, 'sine', 1), dig: () => this.noiseHit(pos, 300, 0.6, 0.2, 0.5, opts), sizzle: () => this.noiseHit(pos, 5000, 0.4, 0.6, 0.15, opts), boil: () => { for (let k = 0; k < 5; k++) setTimeout(() => this.tone(pos, 300 + Math.random() * 400, 0.06, 0.08, opts, 'sine', 1.6), k * 90); } };
    K[kind]?.();
  }
  // 動物の声：種ごとの基本周波数でFM合成（大きい動物ほど低い）
  animal(pos, voiceHz, plan, opts) {
    if (!voiceHz) return;
    if (plan === 'bird') { for (let k = 0; k < 3; k++) setTimeout(() => this.tone(pos, voiceHz * (1 + Math.random() * 0.3), 0.12, 0.25, opts, 'sine', 1.4), k * 140); return; }
    this.voice(pos, (c, out) => { const car = c.createOscillator(), mod = c.createOscillator(), mg = c.createGain(); const t = c.currentTime; car.type = 'sawtooth'; car.frequency.setValueAtTime(voiceHz, t); car.frequency.linearRampToValueAtTime(voiceHz * 0.8, t + 0.6); mod.frequency.value = voiceHz * 0.5; mg.gain.value = voiceHz * 0.8; mod.connect(mg); mg.connect(car.frequency); const flt = c.createBiquadFilter(); flt.type = 'lowpass'; flt.frequency.value = voiceHz * 4; const e = c.createGain(); e.gain.setValueAtTime(0.001, t); e.gain.linearRampToValueAtTime(0.3, t + 0.08); e.gain.exponentialRampToValueAtTime(0.001, t + 0.7); car.connect(flt); flt.connect(e); e.connect(out); car.start(t); mod.start(t); car.stop(t + 0.75); mod.stop(t + 0.75); }, { ...opts, dur: 0.75 });
  }
  // 機械・車両：回転数に比例した倍音（第74・78章で使用）
  engine(id, pos, rpm, load = 0.5) {
    if (!this.enabled) return;
    let v = this.voices.find((x) => x.id === id);
    if (!v) { const c = this.ctx, o = c.createOscillator(), o2 = c.createOscillator(), g = c.createGain(), pan = c.createPanner(); pan.panningModel = 'HRTF'; pan.refDistance = 3; o.type = 'sawtooth'; o2.type = 'square'; o.connect(g); o2.connect(g); g.connect(pan); pan.connect(this.master); o.start(); o2.start(); v = { id, o, o2, g, pan }; this.voices.push(v); }
    const f = Math.max(15, rpm / 60 * 2); v.o.frequency.value = f; v.o2.frequency.value = f * 0.5; v.g.gain.value = rpm > 0 ? 0.04 + load * 0.08 : 0;
    if (v.pan.positionX) { v.pan.positionX.value = pos[0]; v.pan.positionY.value = pos[1]; v.pan.positionZ.value = pos[2]; }
  }
  stopEngine(id) { const v = this.voices.find((x) => x.id === id); if (v) { v.g.gain.value = 0; } }
  // 毎フレーム：環境音・残響・水中のこもり
  update(env) {
    if (!this.enabled) return;
    const k = 0.1;
    const set = (n, v) => { const g = this.amb[n].g.gain; g.value += (v - g.value) * k; };
    set('wind', env.indoor ? env.wind * 0.004 : Math.min(0.5, env.wind * 0.025)); this.amb.wind.flt.frequency.value = 300 + env.wind * 40;
    set('rain', env.rain * (env.indoor ? 0.15 : 0.45)); set('river', Math.min(0.35, env.water * 0.5)); set('fire', env.fire ? 0.08 : 0);
    const rt = reverbTime(env); if (Math.abs(rt - this.rt) > 0.15) this.setReverb(rt);
    this.lowpass.frequency.value = env.underwater ? 450 : 18000;
  }
}
