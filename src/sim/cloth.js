// 第80章：布・柔らかい物体（Verlet積分の質点-ばねモデル）：カーテン・旗・テント・ハンモック・帆・衣服の裾・クッションの変形
export class Cloth {
  constructor(w, h, cols = 10, rows = 8, pinned = 'top') {
    this.w = w; this.h = h; this.cols = cols; this.rows = rows;
    this.p = []; this.prev = []; this.pin = [];
    for (let j = 0; j <= rows; j++) for (let i = 0; i <= cols; i++) {
      const x = (i / cols) * w, y = -(j / rows) * h;
      this.p.push([x, y, 0]); this.prev.push([x, y, 0]);
      this.pin.push(pinned === 'top' ? j === 0 : pinned === 'left' ? i === 0 : pinned === 'ends' ? (i === 0 || i === cols) && j === 0 : false);
    }
    this.links = [];
    const id = (i, j) => j * (cols + 1) + i;
    for (let j = 0; j <= rows; j++) for (let i = 0; i <= cols; i++) {
      if (i < cols) this.links.push([id(i, j), id(i + 1, j), w / cols]);
      if (j < rows) this.links.push([id(i, j), id(i, j + 1), h / rows]);
    }
  }
  step(dt, wind = [0, 0, 0], gravity = -9.81, load = null) {
    dt = Math.min(dt, 1 / 30);
    for (let k = 0; k < this.p.length; k++) {
      if (this.pin[k]) continue;
      const p = this.p[k], q = this.prev[k];
      const flutter = Math.sin(performance?.now?.() / 180 + k * 0.7) * 0.4 + 0.6;
      const ax = wind[0] * flutter, ay = gravity + wind[1], az = wind[2] * flutter + (load && Math.abs(p[0] - load.x) < 0.3 ? -load.f : 0);
      const nx = p[0] + (p[0] - q[0]) * 0.98 + ax * dt * dt, ny = p[1] + (p[1] - q[1]) * 0.98 + ay * dt * dt, nz = p[2] + (p[2] - q[2]) * 0.98 + az * dt * dt;
      q[0] = p[0]; q[1] = p[1]; q[2] = p[2]; p[0] = nx; p[1] = ny; p[2] = nz;
    }
    for (let it = 0; it < 4; it++) for (const [a, b, len] of this.links) {
      const A = this.p[a], B = this.p[b];
      const dx = B[0] - A[0], dy = B[1] - A[1], dz = B[2] - A[2], d = Math.hypot(dx, dy, dz) || 1e-6, diff = (d - len) / d * 0.5;
      const wa = this.pin[a] ? 0 : this.pin[b] ? 1 : 0.5, wb = this.pin[b] ? 0 : this.pin[a] ? 1 : 0.5;
      A[0] += dx * diff * wa * 2; A[1] += dy * diff * wa * 2; A[2] += dz * diff * wa * 2;
      B[0] -= dx * diff * wb * 2; B[1] -= dy * diff * wb * 2; B[2] -= dz * diff * wb * 2;
    }
  }
  // 布を引き寄せる（カーテンの開閉）
  gather(frac) { for (let j = 0; j <= this.rows; j++) for (let i = 0; i <= this.cols; i++) { const k = j * (this.cols + 1) + i; if (j === 0) this.p[k][0] = (i / this.cols) * this.w * frac; } }
  sag() { return Math.min(...this.p.map((p) => p[1])); }
}
