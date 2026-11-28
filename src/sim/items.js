// 第94章：アイテムの品質強化（固有ID・説明・材質・寸法・重量・耐久・入手/加工/使用/保存/修理方法・物理特性・アニメ・音・同期）
// 色違い・名前違いの水増しは禁止。すべて用途・物性・入手経路が異なる実在の物として定義する。
import { MATERIALS } from './materials.js';

// d(id, name, category, material, size[m:x,y,z], shape, opts)
const DEFS = [];
function d(id, name, cat, material, size, shape, o = {}) { DEFS.push({ id, name, cat, material, size, shape, ...o }); }

// ---- 自然素材（入手：採取・掘削・伐採） ----
d('humus', '腐葉土', 'raw', 'soil', [0.3, 0.15, 0.3], 'granular', { nutrient: 0.9, fill: 0.55, stack: 20, desc: '森の表土。栄養が多く農業に向く', obtain: '森で掘る', use: '埋め戻し・堆肥', store: '袋・箱', anim: 'dig', sound: 'soil' });
d('loam', 'ローム', 'raw', 'soil', [0.3, 0.15, 0.3], 'granular', { nutrient: 0.5, fill: 0.55, stack: 20, desc: '平原の標準的な土', obtain: '平原で掘る', use: '埋め戻し・整地', store: '袋・箱', anim: 'dig', sound: 'soil' });
d('clay', '粘土', 'raw', 'clay', [0.3, 0.15, 0.3], 'granular', { fill: 0.6, stack: 20, desc: '水を通しにくい。焼くとレンガになる', obtain: '表土の下を掘る', process: '炉で焼成→レンガ', use: '防水層・レンガ', store: '湿らせて保管', anim: 'dig', sound: 'mud' });
d('sand', '砂', 'raw', 'sand', [0.3, 0.15, 0.3], 'granular', { fill: 0.6, stack: 20, desc: '砂漠や川底の砂', obtain: '砂漠で掘る', process: '石英と炉でガラス', use: '埋め戻し・ガラス原料', anim: 'dig', sound: 'sand' });
d('gravel', '砂利', 'raw', 'gravel', [0.3, 0.15, 0.3], 'granular', { fill: 0.6, stack: 20, desc: '水はけの良い基礎材', obtain: '粘土層の下を掘る', use: '基礎の下地・道', anim: 'dig', sound: 'gravel' });
d('stone', '石', 'raw', 'stone', [0.2, 0.15, 0.15], 'box', { fill: 0.7, stack: 10, desc: '岩盤から割り出した石', obtain: '岩盤を掘る', process: '作業台で石材に整形', use: '基礎・石壁・炉', anim: 'dig', sound: 'stone' });
d('iron_ore', '鉄鉱石', 'raw', 'ore', [0.15, 0.12, 0.12], 'box', { metal: 'iron', purity: 0.55, massOverride: 7.6, fill: 0.7, stack: 10, desc: '赤褐色の鉱石。純度は鉱脈で異なる', obtain: '鉱脈を掘る', process: '炉で精錬→鉄インゴット', anim: 'dig', sound: 'stone' });
d('copper_ore', '銅鉱石', 'raw', 'ore', [0.15, 0.12, 0.12], 'box', { metal: 'copper', purity: 0.3, massOverride: 6.3, fill: 0.7, stack: 10, desc: '緑がかった鉱石', obtain: '鉱脈を掘る', process: '炉で精錬→銅インゴット', anim: 'dig', sound: 'stone' });
d('coal', '石炭', 'raw', 'coal', [0.12, 0.1, 0.1], 'box', { fill: 0.7, stack: 20, desc: '高温を出せる燃料', obtain: '鉱脈を掘る', use: '炉・ストーブの燃料', anim: 'dig', sound: 'stone' });
d('quartz', '石英', 'raw', 'glass', [0.08, 0.08, 0.08], 'box', { fill: 0.7, stack: 20, desc: '透明な結晶。ガラスの原料', obtain: '鉱脈を掘る', process: '砂と炉でガラス', anim: 'dig', sound: 'stone' });
d('log', '丸太', 'raw', 'wood_oak', [2, 0.3, 0.3], 'cyl', { instance: true, stack: 1, desc: '伐採した幹。樹種・長さ・直径・含水率は個体ごとに異なる', obtain: '伐採', process: '作業台とノコギリで角材・板材・柱に製材', use: '丸太小屋・燃料', store: '雨を避けて乾燥', repair: '—', anim: 'carry_heavy', sound: 'wood_heavy' });
d('branch', '枝', 'raw', 'wood_pine', [1.2, 0.05, 0.05], 'cyl', { stack: 20, desc: '伐採で出る枝', obtain: '伐採', process: '割って薪', use: '燃料・簡易材料', anim: 'pick', sound: 'wood_small' });
d('firewood', '薪', 'fuel', 'wood_oak', [0.4, 0.1, 0.1], 'box', { fill: 0.9, stack: 30, desc: '乾燥した薪。含水率が低いほどよく燃える', obtain: '枝・端材を割る', use: 'ストーブ・炉', store: '雨の当たらない場所で乾燥', anim: 'pick', sound: 'wood_small' });
d('fiber', '植物繊維', 'raw', 'fiber', [0.3, 0.05, 0.05], 'box', { fill: 0.4, stack: 50, desc: '野草から取れる繊維', obtain: '野草を採取', process: 'より合わせてロープ・織って布', anim: 'pick', sound: 'grass' });
d('resin', '樹脂', 'raw', 'resin', [0.06, 0.06, 0.06], 'sphere', { stack: 30, desc: 'マツやシラカバから採れる樹液が固まったもの', obtain: '樹液の流れる春に木から採取', process: '接着剤・ろうそく・松やに', anim: 'pick', sound: 'soft' });
d('nut', '木の実', 'food', 'food', [0.03, 0.03, 0.03], 'sphere', { stack: 50, calories: 8, water: 1, taste: 6, desc: 'ナラやシラカバの実', obtain: '結実した木から採取', use: '食べる', store: '乾燥した場所', anim: 'eat', sound: 'crunch' });
d('date', 'ナツメヤシの実', 'food', 'food', [0.04, 0.03, 0.03], 'sphere', { stack: 50, calories: 12, water: 3, taste: 10, desc: '甘い砂漠の果実', obtain: 'ナツメヤシから採取', use: '食べる', anim: 'eat', sound: 'soft' });
d('cactus_fruit', 'サボテンの実', 'food', 'food', [0.06, 0.05, 0.05], 'sphere', { stack: 30, calories: 6, water: 10, taste: 7, desc: '水分が多い', obtain: '開花後のサボテンから採取', use: '食べる', anim: 'eat', sound: 'soft' });
for (const [sp, n] of [['oak', 'ナラ'], ['pine', 'マツ'], ['birch', 'シラカバ'], ['palm', 'ナツメヤシ'], ['cactus', 'サボテン'], ['grass', '野草'], ['flower', '野花']]) {
  d(`seed_${sp}`, `種:${n}`, 'seed', 'food', [0.01, 0.01, 0.01], 'sphere', { stack: 99, species: sp, desc: `${n}の種。休眠後、水分と温度が揃うと発芽`, obtain: `${n}から採取`, use: '植える', store: '乾燥・冷暗所', anim: 'plant', sound: 'soft' });
}
// ---- 製材品（第58章：木材切断・部品加工） ----
d('plank_pine', '板材（マツ）', 'lumber', 'wood_pine', [2, 0.2, 0.02], 'box', { stack: 20, desc: '2m×20cm×2cm。軽く加工しやすい', obtain: 'マツ材を製材', use: '床・壁・屋根', repair: '削り直し', anim: 'carry', sound: 'wood' });
d('plank_oak', '板材（ナラ）', 'lumber', 'wood_oak', [2, 0.2, 0.03], 'box', { stack: 20, desc: '2m×20cm×3cm。硬く摩耗に強い床材', obtain: 'ナラ材を製材', use: '床・家具', anim: 'carry', sound: 'wood' });
d('beam_pine', '角材（マツ）', 'lumber', 'wood_pine', [2, 0.2, 0.1], 'box', { stack: 10, desc: '2m×10cm×20cmの梁材', obtain: '製材', use: '梁・筋交い', anim: 'carry', sound: 'wood' });
d('beam_oak', '角材（ナラ）', 'lumber', 'wood_oak', [2, 0.24, 0.12], 'box', { stack: 10, desc: '2m×12cm×24cmの強い梁材', obtain: '製材', use: '大きな荷重の梁', anim: 'carry', sound: 'wood' });
d('post_pine', '柱材（マツ）', 'lumber', 'wood_pine', [0.12, 3, 0.12], 'box', { stack: 10, desc: '3m×12cm角の柱', obtain: '製材', use: '柱', anim: 'carry', sound: 'wood' });
d('post_oak', '柱材（ナラ）', 'lumber', 'wood_oak', [0.15, 3, 0.15], 'box', { stack: 10, desc: '3m×15cm角の太い柱', obtain: '製材', use: '柱', anim: 'carry', sound: 'wood' });
d('stone_block', '石材', 'masonry', 'stone', [0.4, 0.2, 0.2], 'box', { stack: 10, desc: '整形した石のブロック', obtain: '石を作業台で整形', use: '基礎・石壁', anim: 'carry_heavy', sound: 'stone' });
d('brick', 'レンガ', 'masonry', 'brick', [0.21, 0.06, 0.1], 'box', { stack: 50, desc: '粘土を焼成したもの', obtain: '炉で粘土を焼成', use: '壁・炉・暖炉', anim: 'carry', sound: 'stone' });
d('thatch', 'かや束', 'roofing', 'fiber', [1, 0.15, 0.3], 'box', { fill: 0.5, stack: 20, desc: '野草を束ねた屋根材。断熱性が高い', obtain: '植物繊維を束ねる', use: '屋根', repair: '差しかや', anim: 'carry', sound: 'grass' });
// ---- 金属・ガラス（第54章：精錬・加工・再利用） ----
d('iron_ingot', '鉄インゴット', 'metal', 'iron', [0.2, 0.05, 0.08], 'box', { stack: 20, desc: '精錬した鉄', obtain: '炉で鉄鉱石を精錬', process: '釘・ネジ・鉄板・道具', use: '金属加工', anim: 'carry', sound: 'metal' });
d('copper_ingot', '銅インゴット', 'metal', 'copper', [0.2, 0.05, 0.08], 'box', { stack: 20, desc: '精錬した銅。電線の材料（電力網はフェーズ5）', obtain: '炉で銅鉱石を精錬', anim: 'carry', sound: 'metal' });
d('nail', '釘', 'fastener', 'iron', [0.075, 0.004, 0.004], 'cyl', { stack: 500, desc: '長さ75mm。1本あたりのせん断耐力 約0.6kN', obtain: '鉄インゴットから作業台で製作', use: '木材の接合', anim: 'hammer', sound: 'nail' });
d('screw', 'ネジ', 'fastener', 'iron', [0.06, 0.005, 0.005], 'cyl', { stack: 500, desc: '木ネジ。引き抜きに強く1本 約1.0kN', obtain: '鉄インゴットから作業台で製作', use: '木材の接合', anim: 'screw', sound: 'screw' });
d('glue', '接着剤', 'fastener', 'resin', [0.08, 0.12, 0.08], 'cyl', { stack: 10, desc: '樹脂から作る木工用接着剤。1本で接合部4か所', obtain: '樹脂を加熱', use: '接合の補強', store: '密閉', anim: 'glue', sound: 'soft' });
d('iron_sheet', '鉄板', 'roofing', 'iron', [2, 0.002, 1], 'box', { stack: 10, desc: '屋根やストーブに使う薄い鉄板', obtain: '鉄インゴットを加工', use: '屋根・ストーブ', repair: '防錆塗装', anim: 'carry', sound: 'metal' });
d('hinge', '蝶番', 'hardware', 'iron', [0.08, 0.1, 0.01], 'box', { stack: 20, desc: 'ドア・窓・引き出し用', obtain: '鉄から製作', anim: 'pick', sound: 'metal' });
d('glass_pane', '板ガラス', 'glazing', 'glass', [1, 1, 0.004], 'box', { stack: 10, desc: '1m角・4mm厚。熱貫流率は約5.8W/m²K', obtain: '炉で砂と石英から製作', use: '窓', repair: '交換', anim: 'carry', sound: 'glass' });
d('gear', '歯車', 'hardware', 'iron', [0.05, 0.05, 0.005], 'cyl', { stack: 20, desc: '時計や機械の部品', obtain: '鉄から製作', anim: 'pick', sound: 'metal' });
// ---- 布・ロープ・仕上げ材（第80章・第58章） ----
d('rope', 'ロープ', 'soft', 'fiber', [10, 0.012, 0.012], 'rope', { stack: 10, desc: '10m。破断荷重 約3kN', obtain: '植物繊維をより合わせる', use: '固定・吊り下げ・牽引', repair: '結び直し', anim: 'tie', sound: 'rope' });
d('cloth', '布', 'soft', 'cloth', [1, 0.002, 1], 'cloth', { stack: 20, desc: '1m²の織物', obtain: '植物繊維を織る', use: 'カーテン・寝具・衣服', repair: '裁縫', anim: 'carry', sound: 'cloth' });
d('insulation', '断熱材（繊維）', 'finish', 'fiber', [1, 0.1, 1], 'box', { fill: 0.15, stack: 20, desc: '繊維を詰めた断熱材。熱抵抗 約2.5m²K/W', obtain: '植物繊維から製作', use: '断熱工事', anim: 'carry', sound: 'cloth' });
d('pine_tar', '松やに（防水剤）', 'finish', 'resin', [0.1, 0.15, 0.1], 'cyl', { stack: 10, desc: '木材の防水処理。劣化速度を下げる', obtain: '炉でマツ材を乾留', use: '防水工事', anim: 'paint', sound: 'soft' });
d('paint', '塗料', 'finish', 'resin', [0.12, 0.15, 0.12], 'cyl', { stack: 10, desc: '粘土顔料と樹脂の塗料。紫外線と雨から守る', obtain: '粘土と樹脂から製作', use: '塗装', anim: 'paint', sound: 'soft' });
d('candle', 'ろうそく', 'light', 'resin', [0.03, 0.15, 0.03], 'cyl', { stack: 20, desc: '約6時間燃える', obtain: '樹脂と繊維から製作', use: '照明', anim: 'pick', sound: 'soft' });
d('lamp_oil', 'ランプ油', 'fuel', 'resin', [0.08, 0.15, 0.08], 'cyl', { stack: 10, desc: '0.5Lで約20時間点灯', obtain: '樹脂を精製', use: 'オイルランプ', anim: 'pour', sound: 'liquid' });
d('ice_block', '氷塊', 'raw', 'ice', [0.3, 0.3, 0.3], 'box', { stack: 5, desc: '凍った水辺から切り出す。保冷箱の冷却に使う', obtain: '凍結した川・湖で採取', use: '保冷', store: '断熱された場所（融ける）', anim: 'carry_heavy', sound: 'ice' });
d('bottle', '水筒', 'container', 'glass', [0.08, 0.25, 0.08], 'cyl', { stack: 1, capacity: 1, desc: '1L入る', obtain: '炉でガラスから製作', use: '水を汲んで持ち歩く', anim: 'drink', sound: 'glass' });
d('bucket', 'バケツ', 'container', 'wood_pine', [0.3, 0.3, 0.3], 'cyl', { fill: 0.15, stack: 1, capacity: 10, desc: '10L。掃除・水やり・消火に', obtain: '板材と鉄から製作', anim: 'carry', sound: 'wood' });
// ---- 道具（第73章：すべて作業専用。武器としては使用できない） ----
const T = (id, name, material, size, mass, o) => d(id, name, 'tool', material, size, 'tool', { massOverride: mass, stack: 1, durability: o.dur, workSpeed: o.speed, sharp: o.sharp ?? 0, jobs: o.jobs, desc: o.desc, obtain: o.obtain, repair: o.repair ?? '研ぐ・部品交換', anim: o.anim, sound: o.sound, toolOnly: true });
T('stone_axe', '石斧', 'stone', [0.5, 0.1, 0.03], 1.4, { dur: 120, speed: 0.6, sharp: 0.5, jobs: ['fell', 'split'], desc: '伐採・薪割り用（作業専用）', obtain: '石・枝・繊維から製作', anim: 'chop', sound: 'chop' });
T('iron_axe', '鉄斧', 'iron', [0.7, 0.15, 0.03], 1.6, { dur: 600, speed: 1.2, sharp: 1, jobs: ['fell', 'split'], desc: '伐採・薪割り用（作業専用）', obtain: '鉄と柄から製作', anim: 'chop', sound: 'chop' });
T('saw', 'ノコギリ', 'iron', [0.6, 0.12, 0.002], 0.6, { dur: 500, speed: 1, sharp: 1, jobs: ['cut'], desc: '木材の切断（作業専用）', obtain: '鉄板から製作', anim: 'saw', sound: 'saw' });
T('hammer', 'ハンマー', 'iron', [0.33, 0.1, 0.03], 0.7, { dur: 1500, speed: 1, jobs: ['nail', 'assemble'], desc: '釘打ち・組み立て（作業専用）', obtain: '鉄と柄から製作', anim: 'hammer', sound: 'hammer' });
T('screwdriver', 'ドライバー', 'iron', [0.22, 0.03, 0.03], 0.15, { dur: 1500, speed: 1, jobs: ['screw'], desc: 'ネジ止め（作業専用）', obtain: '鉄から製作', anim: 'screw', sound: 'screw' });
T('shovel', 'スコップ', 'iron', [1.1, 0.2, 0.05], 1.8, { dur: 1000, speed: 1.6, jobs: ['dig', 'level'], desc: '掘削・整地（作業専用）', obtain: '鉄板と柄から製作', anim: 'dig', sound: 'dig' });
T('pickaxe', 'つるはし', 'iron', [0.9, 0.4, 0.04], 2.5, { dur: 1000, speed: 1.5, jobs: ['mine'], desc: '岩盤・鉱脈の採掘（作業専用）', obtain: '鉄と柄から製作', anim: 'mine', sound: 'mine' });
T('chisel', 'ノミ', 'iron', [0.25, 0.03, 0.02], 0.2, { dur: 800, speed: 1, sharp: 1, jobs: ['shape', 'stone'], desc: 'ほぞ加工・石の整形（作業専用）', obtain: '鉄から製作', anim: 'chisel', sound: 'chisel' });
T('plane', 'カンナ', 'iron', [0.3, 0.08, 0.07], 0.9, { dur: 800, speed: 1, sharp: 1, jobs: ['shape'], desc: '木材の表面仕上げ（作業専用）', obtain: '鉄と木から製作', anim: 'plane', sound: 'plane' });
T('measure', '巻尺・水準器', 'iron', [0.1, 0.1, 0.05], 0.3, { dur: 5000, speed: 1, jobs: ['survey'], desc: '測量・水平確認（作業専用）', obtain: '鉄とガラスから製作', anim: 'survey', sound: 'click' });
T('brush', '刷毛', 'fiber', [0.25, 0.05, 0.02], 0.1, { dur: 300, speed: 1, jobs: ['paint', 'waterproof', 'clean'], desc: '塗装・防水処理・清掃（作業専用）', obtain: '繊維と木から製作', anim: 'paint', sound: 'brush' });
T('needle', '裁縫針', 'iron', [0.05, 0.001, 0.001], 0.01, { dur: 2000, speed: 1, jobs: ['sew'], desc: '布の縫製・修理（作業専用）', obtain: '鉄から製作', anim: 'sew', sound: 'soft' });
T('whetstone', '砥石', 'stone', [0.2, 0.05, 0.07], 0.8, { dur: 3000, speed: 1, jobs: ['sharpen'], desc: '刃物の切れ味を回復（作業専用）', obtain: '石を整形', anim: 'sharpen', sound: 'grind' });
// ---- 家具（第61章：設置すると機能する） ----
const F = (id, name, material, size, mass, o) => d(id, name, 'furniture', material, size, 'furniture', { massOverride: mass, stack: 1, furniture: o.kind, desc: o.desc, obtain: o.obtain ?? '作業台で製作', use: o.use, repair: o.repair ?? '部品交換・再塗装', anim: 'place', sound: o.sound ?? 'wood' });
F('workbench', '作業台', 'wood_oak', [1.6, 0.9, 0.7], 45, { kind: 'workbench', desc: '製材・部品加工・製作の作業場所', use: '製作・製材' });
F('furnace', '石の炉', 'stone', [1, 1.2, 1], 380, { kind: 'furnace', desc: '燃料で最大約1300℃。精錬・焼成・ガラス製作', use: '精錬・焼成', sound: 'stone' });
F('chest', '引き出し箪笥', 'wood_pine', [0.9, 1, 0.45], 35, { kind: 'drawers', desc: '3段の引き出し。各段に物を収納', use: '開閉して収納' });
F('shelf', '棚', 'wood_pine', [1, 1.8, 0.35], 25, { kind: 'shelf', desc: '4段の棚。物を並べられる', use: '物を置く' });
F('chair', '椅子', 'wood_oak', [0.45, 0.9, 0.45], 6, { kind: 'chair', desc: '座ると疲労が回復する', use: '座る' });
F('table', 'テーブル', 'wood_oak', [1.2, 0.75, 0.8], 30, { kind: 'table', desc: '上に物を置ける', use: '物を置く・食事' });
F('bed', 'ベッド', 'wood_pine', [1, 0.5, 2], 40, { kind: 'bed', desc: '布の寝具付き。快適度0.9', use: '眠る' });
F('sofa', 'ソファ', 'wood_pine', [1.8, 0.85, 0.85], 45, { kind: 'sofa', desc: '布張り。休憩と音の吸収', use: '休む' });
F('icebox', '保冷箱', 'wood_pine', [0.8, 0.9, 0.6], 30, { kind: 'icebox', desc: '断熱箱に氷塊を入れて庫内を冷やす（電気冷蔵庫は電力網と同時にフェーズ5）', use: '食材の保存' });
F('clock', '振り子時計', 'wood_oak', [0.35, 0.6, 0.15], 4, { kind: 'clock', desc: 'ゲーム内時刻を指す。ぜんまいは約8日で巻き直し', use: '時刻確認・ぜんまいを巻く' });
F('oil_lamp', 'オイルランプ', 'glass', [0.15, 0.35, 0.15], 1.2, { kind: 'lamp', desc: '約60W相当の明るさ。ランプ油を消費', use: '点灯・消灯', sound: 'glass' });
F('curtain', 'カーテン', 'cloth', [2, 2.4, 0.05], 3, { kind: 'curtain', desc: '窓辺に設置。開閉で採光・断熱・音が変化', use: '開閉', sound: 'cloth' });
F('rain_barrel', '雨水タンク（蛇口付き）', 'wood_oak', [0.6, 1, 0.6], 25, { kind: 'barrel', desc: '200L。雨を集め、蛇口から水が出る', use: '蛇口をひねる' });
F('cupboard', '食器棚', 'wood_oak', [1, 1.8, 0.4], 40, { kind: 'cupboard', desc: 'ガラス戸付きの収納', use: '開閉して収納' });
F('wood_stove', '薪ストーブ', 'iron', [0.6, 0.8, 0.6], 90, { kind: 'stove', desc: '最大約8kWの暖房。薪を消費', use: '火を入れる・薪をくべる', sound: 'metal' });
F('washtub', '洗濯たらい', 'wood_pine', [0.7, 0.35, 0.7], 8, { kind: 'washtub', desc: '水を張って手洗い。電動洗濯機は電力網と同時にフェーズ5', use: '洗う' });

export const ITEMS = Object.fromEntries(DEFS.map((x) => {
  const m = MATERIALS[x.material];
  const vol = x.size[0] * x.size[1] * x.size[2] * (x.shape === 'cyl' || x.shape === 'rope' ? Math.PI / 4 : x.shape === 'sphere' ? Math.PI / 6 : 1) * (x.fill ?? 1);
  const mass = x.massOverride ?? +(m.density * vol).toFixed(4);
  return [x.id, {
    ...x, mass, density: m.density, strength: m.strength, maxDurability: x.durability ?? Math.round(m.durability * 1000),
    physics: { friction: m.friction, elasticity: m.elasticity, conductivity: m.conductivity, absorb: m.absorb, flammability: m.flammability, floats: (x.massOverride ? x.massOverride / Math.max(1e-6, x.size[0] * x.size[1] * x.size[2]) : m.density * (x.fill ?? 1)) < 1000 },
    textureHint: `${x.material}_${x.shape}`, model: x.shape,
    sync: x.instance ? 'entity' : 'stack', // 第95章：個体はホストがIDで管理、スタックは数量差分で同期
  }];
}));
export const ITEM_IDS = Object.keys(ITEMS);
export function itemByName(name) { return Object.values(ITEMS).find((i) => i.name === name); }
export function itemMass(id, inst) { return inst?.mass ?? ITEMS[id]?.mass ?? 0; }
