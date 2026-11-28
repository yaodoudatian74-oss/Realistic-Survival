// 第95章：同一Wi-Fi内のWebRTC DataChannel接続（サーバー・ログイン・APIキー不要）。接続情報はQRコードまたは文字列で交換
import { compress, decompress, toB64, fromB64 } from './sync.js';

const PREFIX = 'WSG1:';
const CHUNK = 16000; // Safari等の上限を考慮して16KBずつ送る
export async function encodeSDP(desc) { return PREFIX + toB64(await compress(JSON.stringify({ t: desc.type, s: desc.sdp }))); }
export async function decodeSDP(code) { const s = code.trim(); if (!s.startsWith(PREFIX)) throw new Error('接続コードの形式が違います'); const o = JSON.parse(await decompress(fromB64(s.slice(PREFIX.length)))); return { type: o.t, sdp: o.s }; }
function gathered(pc, ms = 3000) { return new Promise((res) => { if (pc.iceGatheringState === 'complete') return res(); const t = setTimeout(res, ms); pc.addEventListener('icegatheringstatechange', () => { if (pc.iceGatheringState === 'complete') { clearTimeout(t); res(); } }); }); }
// DataChannel を「JSONを送受信するチャンネル」に包む（大きなデータは分割・再結合）
export function wrapChannel(dc) {
  const ch = { onmessage: null, onclose: null, open: dc.readyState === 'open' }, parts = new Map();
  dc.onmessage = (ev) => {
    const m = JSON.parse(ev.data);
    if (m.__c) { const p = parts.get(m.__c) ?? []; p[m.i] = m.d; parts.set(m.__c, p); if (p.filter((x) => x != null).length === m.n) { parts.delete(m.__c); ch.onmessage?.(JSON.parse(p.join(''))); } return; }
    ch.onmessage?.(m);
  };
  dc.onclose = () => { ch.open = false; ch.onclose?.(); };
  ch.send = (obj) => {
    if (dc.readyState !== 'open') return false;
    const s = JSON.stringify(obj);
    if (s.length <= CHUNK) { dc.send(s); return true; }
    const id = Math.random().toString(36).slice(2), n = Math.ceil(s.length / CHUNK);
    for (let i = 0; i < n; i++) dc.send(JSON.stringify({ __c: id, i, n, d: s.slice(i * CHUNK, (i + 1) * CHUNK) }));
    return true;
  };
  ch.close = () => dc.close();
  ch.ready = new Promise((res) => { if (dc.readyState === 'open') res(); else dc.addEventListener('open', () => { ch.open = true; res(); }); });
  return ch;
}
// ホスト：参加者1人ぶんの招待（オファー）を作る
export async function hostInvite() {
  const pc = new RTCPeerConnection({ iceServers: [] }); // 同一LAN内なのでSTUN/TURNサーバーは使わない
  const dc = pc.createDataChannel('wsg', { ordered: true });
  await pc.setLocalDescription(await pc.createOffer());
  await gathered(pc);
  return { pc, channel: wrapChannel(dc), code: await encodeSDP(pc.localDescription), accept: async (answerCode) => pc.setRemoteDescription(await decodeSDP(answerCode)) };
}
// 参加者：ホストの招待コードから応答（アンサー）を作る
export async function guestJoin(offerCode) {
  const pc = new RTCPeerConnection({ iceServers: [] });
  const chP = new Promise((res) => { pc.ondatachannel = (ev) => res(wrapChannel(ev.channel)); });
  await pc.setRemoteDescription(await decodeSDP(offerCode));
  await pc.setLocalDescription(await pc.createAnswer());
  await gathered(pc);
  return { pc, channelPromise: chP, code: await encodeSDP(pc.localDescription) };
}
// QRコード（同梱の qrcode-generator を使用）
export function qrDataURL(text) { const q = globalThis.qrcode(0, 'L'); q.addData(text); q.make(); return q.createDataURL(4, 8); }
// カメラでQRコードを読み取る（同梱の jsQR を使用）
export async function scanQR(video, canvas, signal) {
  const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
  video.srcObject = stream; await video.play();
  const g = canvas.getContext('2d', { willReadFrequently: true });
  try {
    while (!signal?.aborted) {
      await new Promise((r) => requestAnimationFrame(r));
      canvas.width = video.videoWidth; canvas.height = video.videoHeight; if (!canvas.width) continue;
      g.drawImage(video, 0, 0); const img = g.getImageData(0, 0, canvas.width, canvas.height);
      const r = globalThis.jsQR(img.data, img.width, img.height); if (r?.data?.startsWith(PREFIX)) return r.data;
    }
  } finally { stream.getTracks().forEach((t) => t.stop()); }
  return null;
}
