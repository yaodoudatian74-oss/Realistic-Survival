# WILD SURVIVAL GOD — REALISTIC × 8 SURVIVAL ULTIMATE

戦闘・病気・ケガのない、完全オリジナルの3Dオープンワールド自然サバイバルシミュレーター。
ブラウザで動作し、Android・iPad・PC で同じコードが動きます（オフライン対応・ログイン/APIキー不要）。

## 起動

```bash
npm install          # three.js（開発用。vendor/ に同梱済みなので遊ぶだけなら不要）
npm run serve        # http://localhost:8080 （同一Wi-Fiの端末からは http://<PCのIP>:8080）
```

## 操作

| PC | スマホ/タブレット | 動作 |
|---|---|---|
| WASD / Shift / Space | 画面左ドラッグ（大きく倒すと走る） | 移動・走る・ジャンプ |
| マウス | 画面右ドラッグ | 視点 |
| F / R | ボタン | 掘る（地層ごとの素材を入手）/ 埋める |
| E / G / T | ボタン | 伐採（向いている方向へ倒れる）/ 採取 / 種を植える |
| Q / X / B / Z | ボタン | 食べる / 飲む / 洗う / 眠る（8時間） |
| V / P / Esc | ボタン | 視点切替 / セーブ / 設定 |

## 構成

```
src/core   乱数・ノイズ・リアル度設定
src/sim    世界生成・土壌・水・気象・植物・身体・時間・素材・LOD・統合シミュレーション
src/save   セーブ（差分・圧縮・世代バックアップ・破損検出）
src/render three.js 描画（地形・水面・樹木インスタンシング・空・降水）
```

実装状況は [docs/ROADMAP.md](docs/ROADMAP.md) を参照してください。
