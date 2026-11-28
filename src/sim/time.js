// 第81章：リアルな時間 / 第82章：太陽・月の位置、日照時間の季節変化
export const SEASONS = ['春', '夏', '秋', '冬'];
export const DAY = 86400;

export class GameTime {
  constructor({ daysPerSeason = 28, latitude = 38, startDay = 60, startHour = 7 } = {}) {
    this.daysPerSeason = daysPerSeason;
    this.latitude = latitude;
    this.t = (startDay * DAY) + startHour * 3600; // ゲーム内経過秒
  }
  get yearLength() { return this.daysPerSeason * 4; }
  advance(gameSeconds) { this.t += gameSeconds; }
  syncRealTime(date = new Date()) {
    // 現実時間連動：現実の日付の年内進行率と時刻をゲーム暦へ写像
    const start = Date.UTC(date.getUTCFullYear(), 0, 1);
    const frac = (date.getTime() - start) / (365.25 * DAY * 1000);
    const year = Math.floor(this.t / (this.yearLength * DAY));
    const hours = date.getHours() + date.getMinutes() / 60 + date.getSeconds() / 3600;
    this.t = (year * this.yearLength + Math.floor(frac * this.yearLength)) * DAY + hours * 3600;
  }
  get totalDays() { return Math.floor(this.t / DAY); }
  get hour() { return (this.t % DAY) / 3600; }
  get minute() { return Math.floor((this.t % 3600) / 60); }
  get second() { return Math.floor(this.t % 60); }
  get year() { return Math.floor(this.totalDays / this.yearLength) + 1; }
  get dayOfYear() { return this.totalDays % this.yearLength; }
  get yearFrac() { return (this.dayOfYear + this.hour / 24) / this.yearLength; }
  get week() { return Math.floor(this.dayOfYear / 7) + 1; }
  get month() { return ((Math.floor(this.yearFrac * 12) + 2) % 12) + 1; } // 年初=春分（3月）
  get seasonIndex() { return Math.floor(this.dayOfYear / this.daysPerSeason) % 4; }
  get season() { return SEASONS[this.seasonIndex]; }
  // 春分=年初とする。太陽赤緯（度）
  get declination() { return 23.44 * Math.sin(2 * Math.PI * this.yearFrac); }
  sunPosition() {
    const lat = this.latitude * Math.PI / 180;
    const dec = this.declination * Math.PI / 180;
    const ha = (this.hour - 12) * 15 * Math.PI / 180;
    const sinAlt = Math.sin(lat) * Math.sin(dec) + Math.cos(lat) * Math.cos(dec) * Math.cos(ha);
    const alt = Math.asin(sinAlt);
    const cosAz = (Math.sin(dec) - Math.sin(alt) * Math.sin(lat)) / (Math.cos(alt) * Math.cos(lat) + 1e-9);
    let az = Math.acos(Math.max(-1, Math.min(1, cosAz)));
    if (ha > 0) az = 2 * Math.PI - az;
    return { altitude: alt, azimuth: az };
  }
  dayLengthHours() {
    const lat = this.latitude * Math.PI / 180;
    const dec = this.declination * Math.PI / 180;
    const x = -Math.tan(lat) * Math.tan(dec);
    if (x <= -1) return 24;
    if (x >= 1) return 0;
    return (2 * Math.acos(x) * 180 / Math.PI) / 15;
  }
  sunriseHour() { return 12 - this.dayLengthHours() / 2; }
  sunsetHour() { return 12 + this.dayLengthHours() / 2; }
  // 朔望月 29.53日。0=新月, 0.5=満月
  moonPhase() { return ((this.t / DAY) / 29.53) % 1; }
  moonPosition() {
    const sun = this.sunPosition();
    return { altitude: -sun.altitude * 0.9 + 0.2 * Math.cos(this.moonPhase() * 2 * Math.PI), azimuth: (sun.azimuth + Math.PI + this.moonPhase() * 2 * Math.PI) % (2 * Math.PI) };
  }
  // 色温度（K）：地平線付近ほど低い
  sunColorTemperature() {
    const alt = this.sunPosition().altitude;
    if (alt <= 0) return 4100; // 月光相当
    return 2000 + 4500 * Math.min(1, Math.sin(alt) * 2.2);
  }
  toJSON() { return { t: this.t, daysPerSeason: this.daysPerSeason, latitude: this.latitude }; }
  static fromJSON(o) { const g = new GameTime(o); g.t = o.t; return g; }
}
