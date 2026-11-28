// 第94章：アイテムの品質強化（固有ID・説明・材質・寸法・重量・耐久・入手/加工/使用/保存/修理方法・物理特性・アニメ・音・同期）
// 色違い・名前違いの水増しは禁止。すべて用途・物性・入手経路が異なる実在の物として定義する。
import { MATERIALS } from './materials.js';
import { CROPS, FRUIT_TREES } from './farming.js';
import { FISH } from './fishing.js';
import { FABRICS, GARMENTS, garmentProps } from './clothing.js';
import { SPECIES } from './plants.js';
import { ROCKS, ORES_EXT, METALS, WOODS, DISHES_EXT } from './catalog.js';

// d(id, name, category, material, size[m:x,y,z], shape, opts)
const DEFS = [];
function d(id, name, cat, material, size, shape, o = {}) { DEFS.push({ id, name, cat, material, size, shape, ...o }); }

// ---- 自然素材（入手：採取・掘削・伐採） ----
d('humus', '腐葉土', 'raw', 'soil', [0.3, 0.15, 0.3], 'granular', { nutrient: 0.9, fill: 0.55, stack: 20, desc: '森の表土。栄養が多く農業に向く', obtain: '森で掘る', use: '埋め戻し・堆肥', store: '袋・箱', anim: 'dig', sound: 'soil' });
d('loam', 'ローム', 'raw', 'soil', [0.3, 0.15, 0.3], 'granular', { nutrient: 0.5, fill: 0.55, stack: 20, desc: '平原の標準的な土', obtain: '平原で掘る', use: '埋め戻し・整地', store: '袋・箱', anim: 'dig', sound: 'soil' });
d('clay', '粘土', 'raw', 'clay', [0.3, 0.15, 0.3], 'granular', { fill: 0.6, stack: 20, desc: '水を通しにくい。焼くとレンガになる', obtain: '表土の下を掘る', process: '炉で焼成→レンガ', use: '防水層・レンガ', store: '湿らせて保管', anim: 'dig', sound: 'mud' });
d('sand', '砂', 'raw', 'sand', [0.3, 0.15, 0.3], 'granular', { fill: 0.6, stack: 20, desc: '砂漠や川底の砂', obtain: '砂漠で掘る', process: '石英と炉でガラス', use: '埋め戻し・ガラス原料', anim: 'dig', sound: 'sand' });
d('gravel', '砂利', 'raw', 'gravel', [0.3, 0.15, 0.3], 'granular', { fill: 0.6, stack: 20, desc: '水はけの良い基礎材', obtain: '粘土層の下を掘る', use: '基礎の下地・道', anim: 'dig', sound: 'gravel' });
d('stone', '石', 'raw', 'stone', [0.2, 0.15, 0.15], 'box', { fill: 0.7, stack: 10, tags: ['stone'], desc: '岩盤から割り出した石', obtain: '岩盤を掘る', process: '作業台で石材に整形', use: '基礎・石壁・炉', anim: 'dig', sound: 'stone' });
d('iron_ore', '鉄鉱石', 'raw', 'ore', [0.15, 0.12, 0.12], 'box', { metal: 'iron', purity: 0.55, massOverride: 7.6, fill: 0.7, stack: 10, desc: '赤褐色の鉱石。純度は鉱脈で異なる', obtain: '鉱脈を掘る', process: '炉で精錬→鉄インゴット', anim: 'dig', sound: 'stone' });
d('copper_ore', '銅鉱石', 'raw', 'ore', [0.15, 0.12, 0.12], 'box', { metal: 'copper', purity: 0.3, massOverride: 6.3, fill: 0.7, stack: 10, desc: '緑がかった鉱石', obtain: '鉱脈を掘る', process: '炉で精錬→銅インゴット', anim: 'dig', sound: 'stone' });
d('coal', '石炭', 'raw', 'coal', [0.12, 0.1, 0.1], 'box', { fill: 0.7, stack: 20, desc: '高温を出せる燃料', obtain: '鉱脈を掘る', use: '炉・ストーブの燃料', anim: 'dig', sound: 'stone' });
d('quartz', '石英', 'raw', 'glass', [0.08, 0.08, 0.08], 'box', { fill: 0.7, stack: 20, desc: '透明な結晶。ガラスの原料', obtain: '鉱脈を掘る', process: '砂と炉でガラス', anim: 'dig', sound: 'stone' });
d('log', '丸太', 'raw', 'wood_oak', [2, 0.3, 0.3], 'cyl', { instance: true, stack: 1, desc: '伐採した幹。樹種・長さ・直径・含水率は個体ごとに異なる', obtain: '伐採', process: '作業台とノコギリで角材・板材・柱に製材', use: '丸太小屋・燃料', store: '雨を避けて乾燥', repair: '—', anim: 'carry_heavy', sound: 'wood_heavy' });
d('branch', '枝', 'raw', 'wood_pine', [1.2, 0.05, 0.05], 'cyl', { stack: 20, desc: '伐採で出る枝', obtain: '伐採', process: '割って薪', use: '燃料・簡易材料', anim: 'pick', sound: 'wood_small' });
d('firewood', '薪', 'fuel', 'wood_oak', [0.4, 0.1, 0.1], 'box', { fill: 0.9, stack: 30, tags: ['firewood'], desc: '乾燥した薪。含水率が低いほどよく燃える', obtain: '枝・端材を割る', use: 'ストーブ・炉', store: '雨の当たらない場所で乾燥', anim: 'pick', sound: 'wood_small' });
d('fiber', '植物繊維', 'raw', 'fiber', [0.3, 0.05, 0.05], 'box', { fill: 0.4, stack: 50, desc: '野草から取れる繊維', obtain: '野草を採取', process: 'より合わせてロープ・織って布', anim: 'pick', sound: 'grass' });
d('resin', '樹脂', 'raw', 'resin', [0.06, 0.06, 0.06], 'sphere', { stack: 30, desc: 'マツやシラカバから採れる樹液が固まったもの', obtain: '樹液の流れる春に木から採取', process: '接着剤・ろうそく・松やに', anim: 'pick', sound: 'soft' });
d('nut', '木の実', 'food', 'food', [0.03, 0.03, 0.03], 'sphere', { stack: 50, calories: 8, water: 1, taste: 6, desc: 'ナラやシラカバの実', obtain: '結実した木から採取', use: '食べる', store: '乾燥した場所', anim: 'eat', sound: 'crunch' });
d('date', 'ナツメヤシの実', 'food', 'food', [0.04, 0.03, 0.03], 'sphere', { stack: 50, calories: 12, water: 3, taste: 10, desc: '甘い砂漠の果実', obtain: 'ナツメヤシから採取', use: '食べる', anim: 'eat', sound: 'soft' });
d('cactus_fruit', 'サボテンの実', 'food', 'food', [0.06, 0.05, 0.05], 'sphere', { stack: 30, calories: 6, water: 10, taste: 7, desc: '水分が多い', obtain: '開花後のサボテンから採取', use: '食べる', anim: 'eat', sound: 'soft' });
for (const { id: sp, name: n } of SPECIES) {
  d(`seed_${sp}`, `種:${n}`, 'seed', 'food', [0.01, 0.01, 0.01], 'sphere', { stack: 99, species: sp, desc: `${n}の種。休眠後、水分と温度が揃うと発芽`, obtain: `${n}から採取`, use: '植える', store: '乾燥・冷暗所', anim: 'plant', sound: 'soft' });
}
// ---- 製材品（第58章：木材切断・部品加工） ----
d('plank_pine', '板材（マツ）', 'lumber', 'wood_pine', [2, 0.2, 0.02], 'box', { tags: ['plank'], stack: 20, desc: '2m×20cm×2cm。軽く加工しやすい', obtain: 'マツ材を製材', use: '床・壁・屋根', repair: '削り直し', anim: 'carry', sound: 'wood' });
d('plank_oak', '板材（ナラ）', 'lumber', 'wood_oak', [2, 0.2, 0.03], 'box', { tags: ['plank'], stack: 20, desc: '2m×20cm×3cm。硬く摩耗に強い床材', obtain: 'ナラ材を製材', use: '床・家具', anim: 'carry', sound: 'wood' });
d('beam_pine', '角材（マツ）', 'lumber', 'wood_pine', [2, 0.2, 0.1], 'box', { tags: ['beam'], stack: 10, desc: '2m×10cm×20cmの梁材', obtain: '製材', use: '梁・筋交い', anim: 'carry', sound: 'wood' });
d('beam_oak', '角材（ナラ）', 'lumber', 'wood_oak', [2, 0.24, 0.12], 'box', { tags: ['beam'], stack: 10, desc: '2m×12cm×24cmの強い梁材', obtain: '製材', use: '大きな荷重の梁', anim: 'carry', sound: 'wood' });
d('post_pine', '柱材（マツ）', 'lumber', 'wood_pine', [0.12, 3, 0.12], 'box', { tags: ['post'], stack: 10, desc: '3m×12cm角の柱', obtain: '製材', use: '柱', anim: 'carry', sound: 'wood' });
d('post_oak', '柱材（ナラ）', 'lumber', 'wood_oak', [0.15, 3, 0.15], 'box', { tags: ['post'], stack: 10, desc: '3m×15cm角の太い柱', obtain: '製材', use: '柱', anim: 'carry', sound: 'wood' });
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

// ---- 第62〜67章：農業・果樹・畜産・釣り ----
// 作物（収穫物と種）：kcal/kgは実測値の近似。満腹度は100kcal≈5ポイント
const KCAL = { wheat: 3400, rice: 3600, corn: 3650, potato: 770, sweet_potato: 860, tomato: 180, eggplant: 250, pepper: 200, cabbage: 250, lettuce: 150, spinach: 230, carrot: 410, radish: 180, onion: 400, garlic: 1490, soybean: 4460, pea: 810, pumpkin: 260, cucumber: 150, watermelon: 300, strawberry: 320, sunflower: 5840, cotton: 0, flax: 0 };
const UNIT = { wheat: 0.5, rice: 0.5, corn: 0.3, potato: 0.15, sweet_potato: 0.25, tomato: 0.15, eggplant: 0.12, pepper: 0.04, cabbage: 1.2, lettuce: 0.4, spinach: 0.2, carrot: 0.12, radish: 0.9, onion: 0.2, garlic: 0.05, soybean: 0.5, pea: 0.3, pumpkin: 1.5, cucumber: 0.1, watermelon: 5, strawberry: 0.015, sunflower: 0.2, cotton: 0.1, flax: 0.3 };
for (const c of CROPS) {
  const u = UNIT[c.id] ?? c.unit, k = KCAL[c.id] ?? c.kcal ?? 0;
  if (c.fiber) d(`crop_${c.id}`, { cotton: '綿花', flax: '亜麻の茎', hemp: '麻の茎', jute: 'ジュートの茎' }[c.id], 'fiber_crop', 'fiber', [u * 2, 0.1, 0.1], 'box', { massOverride: u, stack: 50, crop: c.id, desc: `${c.name}から取れる繊維原料`, obtain: `${c.name}を栽培・収穫`, process: '紡いで糸・布に', use: '布・衣服の材料', store: '乾燥', anim: 'pick', sound: 'cloth' });
  else d(`crop_${c.id}`, c.name, 'food', 'food', [Math.cbrt(u / 900), Math.cbrt(u / 900), Math.cbrt(u / 900)], 'sphere', { massOverride: u, stack: 50, crop: c.id, calories: Math.round(k * u / 20), water: c.id === 'watermelon' || c.id === 'cucumber' ? 8 : 1, taste: 4, perishDays: ['wheat', 'rice', 'corn', 'soybean', 'sunflower', 'garlic', 'onion', 'pumpkin', 'sweet_potato', 'potato'].includes(c.id) || ['grain', 'oil'].includes(c.type) ? 180 : ['root', 'sugar'].includes(c.type) ? 60 : 10, herbType: c.type, desc: `${c.name}（${c.fam}科）。収穫時の品質と大きさは栽培条件で変わる`, obtain: `畑で栽培（播種適期：${c.seasons.map((x) => '春夏秋冬'[x]).join('・')}）`, use: '食べる・料理', store: '冷暗所・保冷箱', anim: 'eat', sound: 'crunch' });
  d(`cseed_${c.id}`, `種:${c.name}`, 'crop_seed', 'food', [0.005, 0.005, 0.005], 'sphere', { massOverride: 0.002, stack: 200, crop: c.id, desc: `${c.name}の種。親の形質（収量・成長速度・耐寒性）を受け継ぐ`, obtain: '収穫時に採種', use: '耕した畑に播く', store: '乾燥・冷暗所', anim: 'plant', sound: 'soft' });
}
const FKCAL = { apple: 540, pear: 430, peach: 400, cherry: 600, plum: 460, citrus: 450, lemon: 290, grape: 690, fig: 740, persimmon: 700, olive: 1150, blueberry: 570, kiwi: 610, chestnut: 1640, walnut: 6540 };
for (const t of FRUIT_TREES) {
  d(`fruit_${t.id}`, t.name, 'food', 'food', [0.08, 0.08, 0.08], 'sphere', { massOverride: 0.2, stack: 50, fruit: t.id, calories: Math.round((FKCAL[t.id] ?? t.kcal) * 0.2 / 20), water: 4, taste: 9, perishDays: ['chestnut', 'walnut'].includes(t.id) ? 120 : 14, desc: `${t.name}の果実。熟度・剪定・受粉で品質が変わる`, obtain: '果樹園で収穫', process: 'ジュース・ジャム・ドライフルーツ', use: '食べる', store: '冷暗所', anim: 'eat', sound: 'crunch' });
  d(`sapling_${t.id}`, `苗木:${t.name}`, 'sapling', 'wood_pine', [0.1, 1.2, 0.1], 'cyl', { massOverride: 1.5, stack: 10, fruit: t.id, desc: `${t.name}の苗木。実がなるまで約${t.juv}年`, obtain: '果実の種から育苗', use: '植える', anim: 'plant', sound: 'soft' });
}
for (const [sp, n, kg, kcal, fat] of [['cow', '牛乳', 1.03, 610, 3.7], ['goat', 'ヤギ乳', 1.03, 690, 4.1], ['camel', 'ラクダ乳', 1.03, 500, 3.0]]) d(`milk_${sp}`, n, 'food', 'water', [0.1, 0.2, 0.1], 'cyl', { massOverride: kg, stack: 20, fat, calories: Math.round(kcal / 20), water: 20, taste: 8, perishDays: 3, desc: `1L。乳脂肪・たんぱく質が動物ごとに異なる`, obtain: '授乳期のメスから搾乳', process: 'バター・チーズ・ヨーグルト', use: '飲む・料理', store: '保冷箱', anim: 'drink', sound: 'liquid' });
for (const [sp, n, kg] of [['chicken', '鶏卵', 0.06], ['duck', 'アヒルの卵', 0.08], ['goose', 'ガチョウの卵', 0.16], ['quail', 'ウズラの卵', 0.01]]) d(`egg_${sp}`, n, 'food', 'food', [Math.cbrt(kg / 1000) * 1.2, Math.cbrt(kg / 1000) * 1.5, Math.cbrt(kg / 1000) * 1.2], 'sphere', { massOverride: kg, stack: 30, calories: Math.round(kg * 1500 / 20), water: 1, taste: 5, perishDays: 21, desc: '生みたての卵（無精卵）', obtain: '巣・鶏小屋で集める', use: '料理', store: '冷暗所', anim: 'pick', sound: 'soft' });
for (const [sp, n, micron] of [['sheep', '羊毛', 24], ['alpaca', 'アルパカの毛', 20]]) d(`wool_${sp}`, n, 'fiber_crop', 'fiber', [0.3, 0.2, 0.3], 'box', { massOverride: 1, stack: 20, micron, clo: sp === 'alpaca' ? 1.15 : 1, desc: `1kg。${sp === 'alpaca' ? '細く軽く保温性が高い' : '弾力があり保温性が高い'}`, obtain: '毛刈りばさみで毛刈り（動物は傷つかない）', process: '紡いで毛糸・毛織物', use: '衣服・断熱材', anim: 'pick', sound: 'cloth' });
d('honey', 'はちみつ', 'food', 'food', [0.08, 0.12, 0.08], 'cyl', { massOverride: 0.5, stack: 20, calories: 76, water: 1, taste: 12, perishDays: 3650, desc: '腐らない天然の甘味', obtain: '巣箱から採蜜', use: '食べる・料理', anim: 'eat', sound: 'liquid' });
for (const f of FISH) d(`fish_${f.id}`, `${f.name}（生きた魚）`, 'live_fish', 'water', [Math.cbrt(f.w / 11) * 0.5, Math.cbrt(f.w / 11) * 0.12, Math.cbrt(f.w / 11) * 0.08], 'box', { instance: true, stack: 1, massOverride: f.w, fish: f.id, desc: `${f.name}。適水温${f.temp[0]}〜${f.temp[1]}℃・水深${f.depth[0]}〜${f.depth[1]}m`, obtain: '釣り', use: '逃がす（キャッチ＆リリース）・水槽で飼う', store: '水を張ったバケツ・水槽', anim: 'hold_fish', sound: 'splash' });
d('hay', '干し草', 'feed', 'fiber', [0.8, 0.4, 0.4], 'box', { fill: 0.2, stack: 20, desc: '乾燥させた草。家畜の冬の飼料', obtain: '植物繊維を乾燥', use: '給餌・寝わら', anim: 'carry', sound: 'grass' });
d('feed', '配合飼料', 'feed', 'food', [0.3, 0.4, 0.2], 'box', { fill: 0.6, stack: 20, desc: '穀物を混ぜた家畜・家禽用の飼料', obtain: '小麦・トウモロコシ・大豆から製作', use: '給餌器に入れる', anim: 'pour', sound: 'grain' });
d('compost', '堆肥', 'fertilizer', 'soil', [0.4, 0.3, 0.3], 'granular', { nutrient: 0.7, fill: 0.5, stack: 20, desc: '植物残さを発酵させた有機肥料（窒素・リン・カリ・有機物）', obtain: '腐葉土と植物繊維から製作', use: '畑にまく', anim: 'pour', sound: 'soil' });
d('manure', '厩肥', 'fertilizer', 'soil', [0.4, 0.3, 0.3], 'granular', { nutrient: 0.8, fill: 0.45, stack: 20, desc: '家畜小屋の敷きわらと排せつ物を熟成させた肥料', obtain: '家畜小屋の寝床から回収', use: '畑にまく', anim: 'pour', sound: 'soil' });
d('wood_ash', '木灰', 'fertilizer', 'soil', [0.2, 0.2, 0.2], 'granular', { nutrient: 0.3, fill: 0.3, massOverride: 1, stack: 20, desc: 'カリ分が多く土壌をアルカリ性にする', obtain: 'ストーブ・炉の燃えかす', use: '畑にまく（酸性土の改良）', anim: 'pour', sound: 'soil' });
d('lime', '石灰', 'fertilizer', 'stone', [0.2, 0.2, 0.2], 'granular', { nutrient: 0, fill: 0.5, stack: 20, desc: '酸性土壌のpHを上げる', obtain: '石を炉で焼成', use: '畑にまく', anim: 'pour', sound: 'soil' });
T('hoe', 'クワ', 'iron', [1.2, 0.2, 0.03], 1.5, { dur: 1200, speed: 1, jobs: ['till', 'weed'], desc: '耕す・除草（作業専用）', obtain: '鉄と柄から製作', anim: 'till', sound: 'dig' });
T('sickle', '鎌', 'iron', [0.45, 0.2, 0.02], 0.4, { dur: 800, speed: 1, sharp: 1, jobs: ['reap', 'weed'], desc: '収穫・除草（作業専用）', obtain: '鉄と柄から製作', anim: 'reap', sound: 'reap' });
T('shears', '毛刈りばさみ', 'iron', [0.3, 0.08, 0.02], 0.4, { dur: 600, speed: 1, sharp: 1, jobs: ['shear', 'prune'], desc: '毛刈り・剪定（動物は傷つかない／作業専用）', obtain: '鉄から製作', anim: 'shear', sound: 'shear' });
T('watering_can', 'じょうろ', 'iron', [0.5, 0.3, 0.15], 0.8, { dur: 3000, speed: 1, jobs: ['water'], desc: '8L。畑に均一に水をまく', obtain: '鉄板から製作', anim: 'water', sound: 'liquid' });
T('groom_brush', '動物用ブラシ', 'fiber', [0.2, 0.06, 0.08], 0.2, { dur: 1000, speed: 1, jobs: ['groom'], desc: 'ブラッシングで好感度と毛の品質が上がる（作業専用）', obtain: '繊維と木から製作', anim: 'brush', sound: 'brush' });
T('rod_bamboo', '竹の釣り竿', 'wood_pine', [3, 0.02, 0.02], 0.3, { dur: 400, speed: 1, jobs: ['fish'], desc: '最大15m・糸強度3kg。しなりが大きい', obtain: '枝と繊維から製作', anim: 'cast', sound: 'reel' });
T('rod_carbon', 'リール竿', 'iron', [2.7, 0.03, 0.03], 0.25, { dur: 1500, speed: 1.3, jobs: ['fish'], desc: '最大35m・糸強度8kg', obtain: '鉄と繊維から製作', anim: 'cast', sound: 'reel' });
F('feeder', '自動給餌器', 'wood_pine', [1.2, 0.8, 0.5], 20, { kind: 'feeder', desc: '飼料・干し草を入れると動物が自分で食べる', use: '飼料を補充' });
F('trough', '水飲み桶', 'wood_oak', [1.5, 0.5, 0.5], 25, { kind: 'trough', desc: '200L。雨水がたまり、水道につなぐと自動給水', use: '水を補充' });
F('straw_bed', '敷きわらの寝床', 'fiber', [2, 0.2, 2], 15, { kind: 'straw_bed', desc: '家畜小屋の寝床。使ううちに汚れ、厩肥になる', use: '交換・厩肥の回収' });
F('beehive', '巣箱', 'wood_pine', [0.5, 0.6, 0.5], 20, { kind: 'beehive', desc: 'ミツバチが住み、周囲の花と果樹の受粉を助ける。はちみつが貯まる', use: '採蜜' });
F('aquarium', '水槽', 'glass', [1.2, 0.6, 0.45], 40, { kind: 'aquarium', desc: '240L・魚20kgまで。水温は室温に従う', use: '釣った魚を飼う' });
F('hydro_bed', '水耕栽培槽', 'wood_pine', [2, 0.8, 1], 40, { kind: 'hydro_bed', desc: '培養液で土を使わず栽培（温室・室内向け）', use: '苗を植える・培養液を補充' });
F('drying_rack', '干し台', 'wood_pine', [1.5, 1.2, 0.5], 12, { kind: 'drying_rack', desc: '干し草・果物・衣類を干す。日射と風で乾く', use: '干す' });

// ---- 第68〜73章：料理・保存・衣服・睡眠・道具 ----
const P = (id, name, cat, mat, size, o) => d(id, name, cat, mat, size, o.shape ?? 'cyl', o);
P('rock_salt', '岩塩', 'raw', 'stone', [0.1, 0.08, 0.08], { shape: 'box', massOverride: 1.6, stack: 20, desc: '砂漠の地下で採れる塩の結晶', obtain: '砂漠の岩盤層を掘る', process: '砕いて食塩に', anim: 'dig', sound: 'stone' });
P('salt', '食塩', 'seasoning', 'stone', [0.06, 0.1, 0.06], { massOverride: 0.5, stack: 20, desc: '500g。料理の味付け・塩漬け保存', obtain: '岩塩を砕く', use: '味付け・保存', anim: 'pour', sound: 'grain' });
P('vinegar', '酢', 'seasoning', 'water', [0.07, 0.2, 0.07], { massOverride: 0.5, stack: 20, desc: '果汁を酢酸発酵させたもの。ピクルスに使う', obtain: '果汁を発酵', anim: 'pour', sound: 'liquid' });
P('yeast', '天然酵母', 'seasoning', 'food', [0.06, 0.08, 0.06], { massOverride: 0.1, stack: 20, perishDays: 14, desc: '果実から起こした酵母。パン生地を膨らませる', obtain: '果実と水で培養', anim: 'pour', sound: 'soft' });
P('sunflower_oil', 'ひまわり油', 'seasoning', 'resin', [0.07, 0.22, 0.07], { massOverride: 0.46, stack: 20, comp: { water: 0, starch: 0, protein: 0, sugar: 0, fat: 1, dens: 920 }, desc: '500mL。炒め物・揚げ物', obtain: 'ヒマワリの種を搾る', anim: 'pour', sound: 'liquid' });
P('olive_oil', 'オリーブ油', 'seasoning', 'resin', [0.07, 0.22, 0.07], { massOverride: 0.455, stack: 20, comp: { water: 0, starch: 0, protein: 0, sugar: 0, fat: 1, dens: 910 }, flavor: 'olive', desc: '500mL。香りが良い', obtain: 'オリーブの実を搾る', anim: 'pour', sound: 'liquid' });
for (const [id, n, src, kcal] of [['flour_wheat', '小麦粉', 'wheat', 3640], ['cornmeal', 'コーンミール', 'corn', 3700], ['rice_flour', '米粉', 'rice', 3660], ['soy_flour', 'きな粉', 'soybean', 4500]]) P(id, n, 'food', 'food', [0.12, 0.2, 0.08], { shape: 'box', massOverride: 1, stack: 20, comp: { water: 0.12, starch: 0.7, protein: 0.1, sugar: 0.01, fat: 0.02, dens: 600 }, grain: src, calories: Math.round(kcal / 20), perishDays: 240, desc: `${n}1kg`, obtain: '石臼でひく', use: 'パン・パンケーキ・料理', store: '密閉・乾燥', anim: 'pour', sound: 'grain' });
for (const [id, n, kcal, days, o] of [['butter', 'バター', 7170, 60, { fat: 0.81 }], ['cheese', 'チーズ', 4000, 120, { fat: 0.33 }], ['yogurt', 'ヨーグルト', 610, 14, { fat: 0.033 }], ['cream', '生クリーム', 3400, 5, { fat: 0.35 }], ['smoked_cheese', '燻製チーズ', 4100, 200, { fat: 0.34, preserve: 'smoked' }]]) P(id, n, 'food', 'food', [0.1, 0.06, 0.1], { shape: 'box', massOverride: 0.25, stack: 20, calories: Math.round(kcal * 0.25 / 20), taste: 10, perishDays: days, ...o, desc: `${n}250g`, obtain: '牛乳・ヤギ乳から加工', use: '食べる・料理', store: '保冷箱', anim: 'eat', sound: 'soft' });
const DRY = []; // 干し台で乾燥 → 乾物
for (const t of FRUIT_TREES) {
  P(`dried_${t.id}`, `干し${t.name}`, 'food', 'food', [0.05, 0.05, 0.02], { shape: 'box', massOverride: 0.05, stack: 50, fruit: t.id, preserve: 'dried', calories: Math.round((FKCAL[t.id] ?? t.kcal) * 4 * 0.05 / 20), taste: 8, perishDays: 300, desc: `${t.name}を干した保存食（水分約20%）`, obtain: '干し台で乾燥', use: '食べる', store: '乾燥した密閉容器', anim: 'eat', sound: 'soft' }); DRY.push([`fruit_${t.id}`, `dried_${t.id}`]);
  P(`jam_${t.id}`, `${t.name}ジャム`, 'food', 'food', [0.08, 0.1, 0.08], { massOverride: 0.3, stack: 20, fruit: t.id, preserve: 'canned', calories: Math.round(2500 * 0.3 / 20), taste: 11, perishDays: 365, desc: `糖度60%以上に煮詰めた${t.name}のジャム（瓶詰め）`, obtain: '果実をはちみつと煮詰める', use: '食べる', store: '開封後は保冷', anim: 'eat', sound: 'soft' });
  P(`juice_${t.id}`, `${t.name}ジュース`, 'food', 'water', [0.07, 0.2, 0.07], { massOverride: 0.5, stack: 20, fruit: t.id, calories: Math.round((FKCAL[t.id] ?? t.kcal) * 0.5 / 20 * 0.9), water: 15, taste: 9, perishDays: 4, desc: `${t.name}を搾った果汁500mL`, obtain: '果実を搾る', process: '発酵させて酢に', use: '飲む', store: '保冷箱', anim: 'drink', sound: 'liquid' });
}
const VEG = CROPS.filter((c) => c.type ? ['veg', 'root'].includes(c.type) : !c.fiber && !['wheat', 'rice', 'corn', 'soybean', 'sunflower'].includes(c.id));
export const VEG_IDS = VEG.map((c) => c.id);
for (const c of VEG) {
  P(`pickled_${c.id}`, `${c.name}の酢漬け`, 'food', 'food', [0.08, 0.12, 0.08], { massOverride: 0.4, stack: 20, crop: c.id, preserve: 'pickled', calories: Math.round((KCAL[c.id] ?? c.kcal) * 0.4 / 20), taste: 7, perishDays: 400, desc: `${c.name}を酢と塩で漬けた瓶詰め`, obtain: '酢・塩・瓶で漬ける', use: '食べる', store: '冷暗所', anim: 'eat', sound: 'crunch' });
  P(`canned_${c.id}`, `${c.name}の缶詰`, 'food', 'iron', [0.075, 0.11, 0.075], { massOverride: 0.45, stack: 20, crop: c.id, preserve: 'canned', calories: Math.round((KCAL[c.id] ?? c.kcal) * 0.4 / 20), taste: 5, perishDays: 1500, desc: `${c.name}を加熱殺菌して密封した缶詰`, obtain: '缶に詰めて煮沸', use: '食べる', store: '常温', anim: 'eat', sound: 'metal' });
}
// 料理（第68章：調理の結果で名前と品質・カロリーが決まる。数値は1皿ごとに記録）
let DISHES = { salad: 'サラダ', bread: 'パン', pancake: 'パンケーキ', rice_cooked: 'ご飯', porridge: 'おかゆ', fried_egg: '目玉焼き', omelette: '野菜オムレツ', boiled_egg: 'ゆで卵', veg_soup: '野菜スープ', potage: 'カボチャのポタージュ', nimono: '煮物', steamed: '蒸し煮', stir_fry: '野菜炒め', saute: 'ソテー', yaki_imo: '焼き芋', oven_bake: 'オーブン焼き' };
let DISH_DATA = { salad: [150, 0.25], bread: [530, 0.2], pancake: [450, 0.2], rice_cooked: [250, 0.15], porridge: [180, 0.3], fried_egg: [180, 0.1], omelette: [260, 0.2], boiled_egg: [80, 0.06], veg_soup: [120, 0.35], potage: [200, 0.3], nimono: [180, 0.3], steamed: [140, 0.3], stir_fry: [220, 0.3], saute: [200, 0.25], yaki_imo: [260, 0.2], oven_bake: [300, 0.3] };
for (const [k, n, kc, kg] of DISHES_EXT) { DISHES[k] = n; DISH_DATA[k] = [kc, kg]; }
// 野菜ごとの焼き物・スープ（材料が違えばカロリーも味も違う別の料理）
for (const c of VEG) { const kc = (KCAL[c.id] ?? c.kcal); DISHES[`grilled_${c.id}`] = `焼き${c.name}`; DISH_DATA[`grilled_${c.id}`] = [Math.round(kc * 0.25 * 1.3), 0.25]; DISHES[`soup_${c.id}`] = `${c.name}のスープ`; DISH_DATA[`soup_${c.id}`] = [Math.round(kc * 0.15 + 40), 0.35]; }
for (const [k, n] of Object.entries(DISHES)) P(`dish_${k}`, n, 'dish', 'food', [0.22, 0.05, 0.22], { shape: 'box', massOverride: DISH_DATA[k][1], stack: 10, dish: k, calories: Math.round(DISH_DATA[k][0] / 20), taste: 12, perishDays: 2, desc: `手作りの${n}。食感と味は調理の仕方で変わる`, obtain: '料理する', use: '食べる', store: '保冷箱', anim: 'eat', sound: 'soft' });
export const DISH_ID = Object.fromEntries(Object.entries(DISHES).map(([k, n]) => [n, `dish_${k}`]));
for (const c of CROPS.filter((x) => ['herb', 'drink'].includes(x.type))) DRY.push([`crop_${c.id}`, `dried_${c.id}`]);
export const DRIED_MAP = Object.fromEntries(DRY);
P('jar', 'ガラス瓶', 'container', 'glass', [0.08, 0.12, 0.08], { massOverride: 0.25, stack: 20, desc: '密閉できる瓶。酢漬け・ジャムに', obtain: '炉でガラスから製作', anim: 'pick', sound: 'glass' });
P('tin_can', '空き缶（ブリキ）', 'container', 'iron', [0.075, 0.11, 0.075], { massOverride: 0.06, stack: 50, desc: '缶詰用。鉄板から作る', obtain: '鉄板を加工', anim: 'pick', sound: 'metal' });
T('kitchen_knife', '包丁', 'iron', [0.3, 0.04, 0.01], 0.15, { dur: 2000, speed: 1, sharp: 1, jobs: ['cut_food'], desc: '食材を切る（調理専用）', obtain: '鉄から製作', anim: 'cut', sound: 'knife' });
P('cooking_pot', '鍋', 'cookware', 'iron', [0.24, 0.14, 0.24], { massOverride: 1.6, stack: 1, ware: 'pot', desc: '煮る・ゆでる・炊く', obtain: '鉄板から製作', anim: 'carry', sound: 'metal' });
P('frying_pan', 'フライパン', 'cookware', 'iron', [0.26, 0.05, 0.26], { massOverride: 1.2, stack: 1, ware: 'pan', desc: '焼く・炒める', obtain: '鉄から製作', anim: 'carry', sound: 'metal' });
// 布地（第71章）と衣服（種類×生地：実際の性能が異なる組み合わせのみ）
for (const [f, src] of Object.entries({ cotton: 'crop_cotton', linen: 'crop_flax', wool: 'wool_sheep', alpaca: 'wool_alpaca', felt: 'wool_sheep', canvas: 'crop_cotton', waxed: 'fabric_canvas', hemp: 'crop_hemp', straw: 'hay' })) {
  const fb = FABRICS[f];
  P(`fabric_${f}`, `${fb.name}の布`, 'fabric', 'cloth', [1, fb.mm / 1000, 1], { shape: 'cloth', massOverride: fb.gsm / 1000, stack: 50, gsm: fb.gsm, desc: `1m²・${fb.gsm}g/m²・厚さ${fb.mm}mm・透湿${Math.round(fb.breath * 100)}%・防水${Math.round(fb.waterproof * 100)}%`, obtain: `${src}から紡いで織る`, use: '衣服を縫う', repair: '—', anim: 'carry', sound: 'cloth' });
}
for (const [g, G] of Object.entries(GARMENTS)) for (const f of G.fabrics) {
  const pr = garmentProps(g, f);
  P(`garment_${g}_${f}`, `${FABRICS[f].name}の${G.name}`, 'clothing', 'cloth', [0.5, 0.05, Math.max(0.1, G.area / 2)], { shape: 'cloth', massOverride: +pr.mass.toFixed(3), stack: 5, garment: g, fabric: f, clo: +pr.clo.toFixed(3), desc: `断熱${pr.clo.toFixed(2)}clo・透湿${Math.round(pr.breath * 100)}%・防水${Math.round(pr.waterproof * 100)}%・${Math.round(pr.mass * 1000)}g`, obtain: '布を裁縫', use: '着る（重ね着可能）', store: 'たんす', repair: '裁縫針と布で修繕', anim: 'wear', sound: 'cloth' });
}
P('sleeping_bag', '寝袋', 'camp', 'cloth', [0.3, 0.3, 0.5], { massOverride: 1.8, stack: 1, clo: 4, desc: '快適温度5℃。キャンプでの睡眠の質が上がる', obtain: '布と断熱材から製作', use: '地面・テントで眠る', anim: 'carry', sound: 'cloth' });
F('tent', 'テント', 'cloth', [2.2, 1.3, 2.2], 4.5, { kind: 'tent', desc: '2人用。雨風を防ぎ、中は外より少し暖かい', use: '中で眠る' });
F('hammock', 'ハンモック', 'cloth', [2.8, 0.2, 1.2], 1.5, { kind: 'hammock', desc: '木や柱の間に張る。ロープのたるみで体を支える', use: '眠る・休む' });
F('campfire', 'たき火', 'stone', [1, 0.4, 1], 30, { kind: 'campfire', desc: '約5kWの調理・暖房。薪を消費', use: '火を入れる・料理', sound: 'stone' });
F('kitchen_stove', '料理用薪ストーブ', 'iron', [0.9, 0.85, 0.6], 120, { kind: 'kitchen_stove', desc: '天板で煮る・焼く、オーブン付き（最高300℃）', use: '料理', sound: 'metal' });
F('quern', '石臼', 'stone', [0.5, 0.3, 0.5], 40, { kind: 'quern', desc: '穀物をひいて粉にする（手回し）', use: '粉をひく', sound: 'stone' });
F('churn', 'バター撹拌器', 'wood_oak', [0.35, 0.8, 0.35], 8, { kind: 'churn', desc: '生クリームを撹拌してバターにする', use: '撹拌', sound: 'wood' });
F('smoker', '燻製器', 'iron', [0.5, 1, 0.5], 25, { kind: 'smoker', desc: 'チーズなどを燻して保存性を高める', use: '燻製', sound: 'metal' });
F('wardrobe', '洋服だんす', 'wood_oak', [1.2, 2, 0.6], 70, { kind: 'drawers', desc: '衣類を収納', use: '開閉して収納' });

// ---- 第74〜79章：機械・工場・電力・水道・乗り物・船 ----
P('copper_wire', '銅線（10m）', 'electrical', 'copper', [0.2, 0.05, 0.2], { shape: 'rope', massOverride: 0.22, stack: 50, desc: '断面積2.5mm²・10m。電気抵抗0.0067Ω/m', obtain: '銅インゴットを引き伸ばす', use: '電気機器の配線', anim: 'tie', sound: 'metal' });
P('iron_pipe', '鉄管（2m）', 'plumbing', 'iron', [2, 0.03, 0.03], { massOverride: 3.2, stack: 20, desc: '内径20mm・2m。水道配管', obtain: '鉄板を巻いて溶接', use: '水道の配管', anim: 'carry', sound: 'metal' });
P('valve', 'バルブ', 'plumbing', 'copper', [0.08, 0.08, 0.06], { shape: 'box', massOverride: 0.4, stack: 20, desc: '配管の開閉', obtain: '銅から製作', anim: 'pick', sound: 'metal' });
P('biodiesel', 'バイオ燃料（1L）', 'fuel', 'resin', [0.1, 0.18, 0.1], { massOverride: 0.88, stack: 50, desc: 'ひまわり油を木灰（アルカリ）でエステル化した燃料。発熱量約33MJ/L', obtain: 'ひまわり油と木灰から精製', use: 'エンジン・発電機・船外機・チェーンソー', anim: 'pour', sound: 'liquid' });
P('lubricant', '潤滑油', 'maintenance', 'resin', [0.08, 0.15, 0.08], { massOverride: 0.45, stack: 20, desc: '機械・エンジンの摩擦と摩耗を減らす', obtain: 'ひまわり油を精製', use: '機械の注油・エンジンオイル交換', anim: 'pour', sound: 'liquid' });
P('crate', '梱包箱', 'container', 'wood_pine', [0.6, 0.4, 0.4], { shape: 'box', massOverride: 6, stack: 10, desc: '自動梱包機で詰めた荷物（10個入り）', obtain: '自動梱包機', anim: 'carry_heavy', sound: 'wood' });
for (const [id, n, mat, mass, desc] of [['bearing', 'ベアリング', 'iron', 0.3, '回転軸を支える玉軸受。摩耗すると摩擦と発熱が増える'], ['gearbox', '歯車箱', 'iron', 6, '減速比を変える歯車装置'], ['v_belt', 'Vベルト', 'rubber', 0.2, '動力を伝えるベルト。摩耗すると滑る'], ['drive_shaft', 'シャフト', 'iron', 4, '動力を伝える回転軸']]) P(id, n, 'machine_part', mat, [0.2, 0.1, 0.1], { shape: 'box', massOverride: mass, stack: 20, desc, obtain: '鉄・ゴム（樹脂）から製作', use: '機械の部品交換', anim: 'pick', sound: 'metal' });
for (const [id, n, mass, desc] of [['tire_road', '一般タイヤ', 9, '舗装・乾いた地面向け'], ['tire_mud', 'マッドタイヤ', 12, '泥・砂でよく進む'], ['tire_snow', 'スノータイヤ', 10, '雪・氷で滑りにくい'], ['brake_pad', 'ブレーキパッド', 0.6, '摩耗するとブレーキが効かなくなる'], ['car_battery', '車のバッテリー', 14, 'エンジン始動用']]) P(id, n, 'vehicle_part', 'rubber', [0.6, 0.6, 0.2], { shape: 'box', massOverride: mass, stack: 4, desc, obtain: '作業台で製作', use: '車両の部品交換', anim: 'carry', sound: 'rubber' });
for (const [id, n, mass, desc] of [['oars', 'オール（一対）', 4, '手漕ぎボート用'], ['sail', '帆', 8, '9m²の帆布'], ['outboard_motor', '船外機', 25, '推力900N・燃料3L/h'], ['anchor', 'いかり', 12, '流されないよう船を留める']]) P(id, n, 'boat_part', id === 'sail' ? 'cloth' : 'iron', [1, 0.2, 0.2], { shape: 'box', massOverride: mass, stack: 2, desc, obtain: '作業台で製作', use: '船に装備', anim: 'carry', sound: 'metal' });
// 電気・水道・機械の設置物（家具として置き、配線・配管でつなぐ）
const DEV = (id, name, mat, size, mass, kind, desc) => F(id, name, mat, size, mass, { kind, desc, use: '設置して配線・配管' });
DEV('solar_panel', '太陽光パネル', 'glass', [1.7, 0.05, 1], 20, 'solar_panel', '330W・変換効率20%。日射・雲・雪・汚れで出力が変化');
DEV('wind_turbine', '風車発電機', 'iron', [3.2, 6, 0.5], 150, 'wind_turbine', '定格1.5kW・ローター直径3.2m。風速3m/sで発電開始');
DEV('water_wheel', '水車発電機', 'wood_oak', [2, 2, 1], 200, 'water_wheel', '川の流量×落差で発電（最大2kW）。機械の直接駆動にも使える');
DEV('generator', 'エンジン発電機', 'iron', [0.7, 0.5, 0.5], 55, 'generator', '3kW・バイオ燃料1.1L/h');
DEV('battery_bank', '蓄電池', 'iron', [0.6, 0.4, 0.3], 60, 'battery', '5kWh・最大2.5kW・効率92%');
DEV('power_panel', '配電盤', 'iron', [0.4, 0.5, 0.12], 8, 'power_panel', '主幹ブレーカー32A・電力メーター・自動電力管理');
DEV('electric_lamp', '電灯', 'glass', [0.2, 0.3, 0.2], 1, 'electric_lamp', '60W・約800lm');
DEV('fridge', '冷蔵庫', 'iron', [0.6, 1.5, 0.65], 55, 'fridge', '庫内3℃をサーモスタットで保つ（120W）');
DEV('freezer', '冷凍庫', 'iron', [0.6, 0.9, 0.65], 40, 'freezer', '庫内−18℃（150W）');
DEV('washing_machine', '洗濯機', 'iron', [0.6, 0.85, 0.6], 60, 'washing_machine', '500W・1回50L。衣類の汚れを落とす');
DEV('electric_stove', '電気コンロ', 'iron', [0.6, 0.85, 0.6], 35, 'electric_stove', '2kW。料理の熱源');
DEV('heater', '電気ヒーター', 'iron', [0.5, 0.6, 0.2], 6, 'heater', '1.5kWの暖房');
DEV('air_conditioner', 'エアコン（冷房）', 'iron', [0.8, 0.3, 0.25], 30, 'air_conditioner', '消費900W・成績係数3で2.7kWの冷房');
DEV('charger', '充電器', 'iron', [0.2, 0.1, 0.15], 1, 'charger', '電動工具のバッテリーを充電');
DEV('well', '井戸', 'stone', [1.2, 0.8, 1.2], 600, 'well', '地下水面まで掘った井戸。手押しポンプ（深さ7mまで）か電動ポンプで汲む');
DEV('river_intake', '取水口', 'iron', [0.5, 0.5, 0.5], 15, 'river_intake', '川や湖に置いて水を引く（濁りはろ過器で除去）');
DEV('water_tank', '貯水タンク', 'wood_oak', [1.2, 1.4, 1.2], 120, 'water_tank', '1000L。高い所に置くほど水圧が上がる。雨水も集まる');
DEV('hand_pump', '手押しポンプ', 'iron', [0.3, 1.1, 0.3], 25, 'hand_pump', '1回で約10L');
DEV('water_pump', '電動ポンプ', 'iron', [0.4, 0.3, 0.3], 18, 'water_pump', '750W・揚程約25m。水位センサーで自動運転');
DEV('sink', '流し台と蛇口', 'stone', [1, 0.85, 0.55], 40, 'sink', '毎分8L。蛇口を回して水を出す');
DEV('shower', 'シャワー', 'iron', [0.9, 2.1, 0.9], 25, 'shower', '毎分10L。給湯器につなぐとお湯が出る');
DEV('bathtub', '浴槽', 'stone', [1.6, 0.55, 0.75], 90, 'bathtub', '200L。入浴で汚れと疲労が取れる');
DEV('sprinkler', '自動散水機', 'iron', [0.2, 0.3, 0.2], 1.5, 'sprinkler', '半径6mの畑に散水。タイマー・センサーで制御');
DEV('water_filter', 'ろ過器', 'iron', [0.3, 0.6, 0.3], 12, 'water_filter', '砂と木炭のろ過で濁りを除去');
DEV('water_heater', '給湯器', 'iron', [0.5, 1, 0.5], 40, 'water_heater', '100L・2kW');
DEV('drain', '排水口', 'iron', [0.3, 0.1, 0.3], 3, 'drain', '使った水を地中へ流す');
for (const [id, n, size, mass, desc] of [['sawmill_machine', '自動製材機', [2.5, 1.2, 1], 300, '丸太を自動で板材・角材に'], ['crusher', '粉砕機', [1, 1.4, 1], 250, '石を砂利と砂に、鉱石を選鉱'], ['grain_mill', '製粉機', [1, 1.2, 1], 150, '穀物を粉に'], ['auto_miner', '自動採掘機', [1.5, 2, 1.5], 400, '真下を少しずつ掘り、出た素材を出力'], ['auto_harvester', '自動収穫機', [1.2, 1, 1.2], 200, '半径8mの熟した作物を収穫し再び植える'], ['packer', '自動梱包機', [1, 1, 1], 120, '10個ずつ梱包箱に詰める'], ['conveyor', 'ベルトコンベア（2m）', [0.6, 0.4, 2], 40, '毎秒0.5mで物を運ぶ'], ['sorter', '自動仕分け機', [1, 0.8, 1], 60, '種類で左右に振り分け'], ['warehouse', '自動倉庫', [2, 2.5, 2], 250, '近くの物を自動で取り込み在庫を管理']]) F(id, n, 'iron', size, mass, { kind: id === 'warehouse' ? 'warehouse' : 'machine', desc, use: '駆動源を選んで運転' });
for (const [id, n, desc] of [['item_sensor', '物体センサー', 'コンベア上の物を検知'], ['light_sensor', '照度センサー', '日の明るさで反応'], ['temp_sensor', '温度センサー', '気温で反応'], ['level_sensor', '水位センサー', 'タンクの水位で反応'], ['timer', 'タイマー', '設定した時刻の間ON'], ['switch', 'スイッチ', '手動でON/OFF'], ['controller', '制御装置', 'センサーの信号で機械・機器を制御']]) { F(id, n, 'iron', [0.15, 0.2, 0.1], 0.5, { kind: 'sensor', desc, use: '制御装置で機械とつなぐ' }); DEFS[DEFS.length - 1].sensor = id.replace('_sensor', ''); }
for (const [id, n, mass, desc] of [['motor_small', '小型モーター（0.75kW）', 12, '誘導モーター・同期1500rpm'], ['motor_large', '大型モーター（3.7kW）', 38, '誘導モーター・同期1500rpm'], ['engine_small', '小型エンジン（4kW）', 30, 'バイオ燃料1.4L/h']]) P(id, n, 'machine_part', 'iron', [0.4, 0.3, 0.3], { shape: 'box', massOverride: mass, stack: 4, desc, obtain: '銅線・鉄から製作', use: '機械の駆動源', anim: 'carry', sound: 'metal' });
for (const [id, n, mass] of [['vehicle_pickup', '軽トラック（組立キット）', 850], ['vehicle_van', 'キャンピングバン（組立キット）', 1900], ['vehicle_tractor', 'トラクター（組立キット）', 2200], ['vehicle_snowmobile', 'スノーモービル（組立キット）', 260], ['boat_rowboat', '手漕ぎボート', 120], ['boat_sailboat', '小型帆船', 350], ['boat_motorboat', '船外機付きボート', 280]]) P(id, n, 'vehicle', 'iron', [2, 1, 1], { shape: 'box', massOverride: mass, stack: 1, desc: `${n}。作業台で製作してその場に置く`, obtain: '作業台で製作', use: '乗る・運転する', anim: 'drive', sound: 'engine' });
T('chainsaw', 'チェーンソー', 'iron', [0.8, 0.25, 0.2], 5.5, { dur: 3000, speed: 4, sharp: 1, jobs: ['fell', 'cut', 'split'], desc: '伐採・切断（作業専用）。バイオ燃料を使う。振動12m/s²・105dB', obtain: '小型エンジンと鉄から製作', anim: 'chainsaw', sound: 'chainsaw' });
T('drill', '電動ドリル', 'iron', [0.25, 0.25, 0.08], 1.6, { dur: 4000, speed: 2.5, jobs: ['screw', 'nail', 'assemble'], desc: 'ネジ締め・穴あけ（作業専用）。充電式バッテリー。振動3m/s²', obtain: '銅線・鉄から製作', anim: 'drill', sound: 'drill' });

// ---- 第94章：実在データにもとづく拡張（岩石・鉱石・金属・樹種・道具・家具・建材・電気/水道部材） ----
for (const [id, n, dens, mohs, comp, k] of ROCKS) P(`rock_${id}`, n, 'raw', 'stone', [0.2, 0.15, 0.15], { shape: 'box', massOverride: +(dens * 0.2 * 0.15 * 0.15 * 0.7).toFixed(2), rockDensity: dens, mohs, compMPa: comp, conductivity: k, tags: ['stone'], stack: 10, desc: `密度${dens}kg/m³・モース硬度${mohs}・圧縮強度${comp}MPa・熱伝導率${k}W/mK`, obtain: 'その地域の岩盤を掘る', process: '作業台で石材・石臼・砥石に', use: '石材・炉・石壁の材料', anim: 'dig', sound: 'stone' });
for (const [id, n, metal, purity, dens] of ORES_EXT) P(id, n, 'raw', 'ore', [0.15, 0.12, 0.12], { shape: 'box', massOverride: +(dens * 0.15 * 0.12 * 0.12 * 0.7).toFixed(2), metal: metal ?? id, purity, stack: 10, desc: `純度${Math.round(purity * 100)}%`, obtain: '鉱脈を掘る', process: metal ? '炉で精錬' : '加工して利用', anim: 'dig', sound: 'stone' });
for (const [id, n, dens, ts, mp] of METALS) P(id, n, 'metal', 'iron', [0.2, 0.05, 0.08], { shape: 'box', massOverride: +(dens * 0.2 * 0.05 * 0.08).toFixed(3), tensile: ts, melt: mp, stack: 20, desc: `引張強度${ts}MPa・融点${mp}℃`, obtain: '炉で精錬・合金化', use: '工具・部品', anim: 'carry', sound: 'metal' });
P('charcoal', '木炭', 'fuel', 'coal', [0.1, 0.08, 0.08], { shape: 'box', massOverride: 0.25, stack: 50, fuelMJ: 30, desc: '木材を蒸し焼きにした燃料。発熱量30MJ/kgで、石炭がなくても鉄を精錬できる', obtain: '炉で薪を炭化', use: '炉・ストーブ・製鋼の炭素', anim: 'pick', sound: 'wood_small' });
// 樹種ごとの製材品（密度・強度が違い、建物の強さも変わる）と薪（硬い木ほど長く燃える）
const WOOD_KEYS = ['birch', 'palm', ...WOODS.map((w) => w[0])];
const woodName = (k) => SPECIES.find((s) => s.wood === `wood_${k}`)?.name ?? k;
for (const k of WOOD_KEYS) {
  const m = `wood_${k}`, wn = woodName(k);
  d(`plank_${k}`, `板材（${wn}）`, 'lumber', m, [2, 0.2, 0.02], 'box', { stack: 20, tags: ['plank'], desc: `2m×20cm×2cm。曲げ強度${MATERIALS[m].strength}MPa`, obtain: `${wn}の丸太を製材`, use: '床・壁・屋根・家具', anim: 'carry', sound: 'wood' });
  d(`beam_${k}`, `角材（${wn}）`, 'lumber', m, [2, 0.2, 0.1], 'box', { stack: 10, tags: ['beam'], desc: `2m×10cm×20cmの梁材`, obtain: '製材', use: '梁・筋交い', anim: 'carry', sound: 'wood' });
  d(`post_${k}`, `柱材（${wn}）`, 'lumber', m, [0.12, 3, 0.12], 'box', { stack: 10, tags: ['post'], desc: '3m×12cm角の柱', obtain: '製材', use: '柱', anim: 'carry', sound: 'wood' });
}
for (const k of ['oak', 'pine', ...WOOD_KEYS]) { const m = `wood_${k}`; d(`board_${k}`, `薄板（${woodName(k) ?? k}）`, 'lumber', m, [1, 0.15, 0.01], 'box', { stack: 30, tags: ['board'], desc: '1m×15cm×1cm。内装・家具・箱に', obtain: '製材', use: '内装・家具', anim: 'carry', sound: 'wood' }); }
for (const k of WOOD_KEYS.concat(['pine']).filter((x) => x !== 'oak')) { const m = `wood_${k}`; d(`firewood_${k}`, `薪（${woodName(k)}）`, 'fuel', m, [0.4, 0.1, 0.1], 'box', { fill: 0.9, stack: 30, tags: ['firewood'], fuelMJ: +(MATERIALS[m].density * 0.0036 * 0.9 * 0.04 * 0.1 * 0.1 * 18.5 / (MATERIALS[m].density * 0.0036 * 0.04 * 0.1 * 0.1)).toFixed(1), desc: `${woodName(k)}の薪。乾燥重量あたり約18.5MJ/kg・密度${MATERIALS[m].density}で燃焼時間が変わる`, obtain: '枝・端材を割る', use: '燃料', anim: 'pick', sound: 'wood_small' }); }
// 合金・鋼の道具（青銅は鉄より柔らかく、鋼は耐久2.5倍・速さ1.25倍）
for (const [metal, mn, durM, spdM] of [['bronze', '青銅', 0.8, 0.9], ['steel', '鋼', 2.5, 1.25]]) for (const [tool, tn, base] of [['axe', '斧', 'iron_axe'], ['saw', 'ノコギリ', 'saw'], ['hammer', 'ハンマー', 'hammer'], ['shovel', 'スコップ', 'shovel'], ['pickaxe', 'つるはし', 'pickaxe'], ['chisel', 'ノミ', 'chisel'], ['knife', '包丁', 'kitchen_knife'], ['hoe', 'クワ', 'hoe'], ['sickle', '鎌', 'sickle'], ['shears', 'はさみ', 'shears']]) {
  const b = DEFS.find((x) => x.id === base);
  d(`${metal}_${tool}`, `${mn}の${tn}`, 'tool', 'iron', b.size, 'tool', { massOverride: +(b.massOverride * (metal === 'bronze' ? 1.12 : 1)).toFixed(2), stack: 1, durability: Math.round(b.durability * durM), workSpeed: +(b.workSpeed * spdM).toFixed(2), sharp: b.sharp, jobs: b.jobs, desc: `${b.desc}。${metal === 'steel' ? '鋼は硬く粘り強い' : '青銅は加工しやすいが柔らかい'}`, obtain: `${mn}インゴットから製作`, repair: '研ぐ', anim: b.anim, sound: b.sound, toolOnly: true });
}
T('obsidian_knife', '黒曜石のナイフ', 'stone', [0.15, 0.03, 0.01], 0.08, { dur: 150, speed: 1.1, sharp: 1, jobs: ['cut_food'], desc: '刃先は非常に鋭いが欠けやすい（調理専用）', obtain: '黒曜石を割る', anim: 'cut', sound: 'knife' });
T('pumice_stone', '軽石の砥石', 'stone', [0.12, 0.05, 0.08], 0.05, { dur: 800, speed: 0.8, jobs: ['sharpen'], desc: '研磨材として刃物を研ぐ（作業専用）', obtain: '軽石を整形', anim: 'sharpen', sound: 'grind' });
// 家具の追加（すべて既存の機能に対応）
for (const [id, n, mat, size, mass, kind, desc] of [['bookshelf', '本棚', 'wood_oak', [0.9, 1.9, 0.3], 35, 'shelf', '5段の棚'], ['desk', '机', 'wood_oak', [1.2, 0.73, 0.6], 25, 'table', '作業や食事に'], ['bench', 'ベンチ', 'wood_pine', [1.5, 0.45, 0.4], 15, 'chair', '2人掛け'], ['stool', 'スツール', 'wood_pine', [0.35, 0.45, 0.35], 3, 'chair', '背もたれなし'], ['rocking_chair', 'ロッキングチェア', 'wood_oak', [0.6, 1, 0.9], 12, 'sofa', 'ゆったり休める'], ['dining_table', 'ダイニングテーブル', 'wood_oak', [1.8, 0.75, 0.9], 45, 'table', '6人掛け'], ['bunk_bed', '二段ベッド', 'wood_pine', [1, 1.6, 2], 70, 'bed', '2人分の寝床'], ['coat_rack', '物干し・コート掛け', 'wood_pine', [0.5, 1.7, 0.5], 6, 'drying_rack', '室内で衣類を干す'], ['fireplace', '暖炉', 'stone', [1.4, 1.2, 0.7], 900, 'stove', '石造りの暖房（2〜8kW）'], ['rug', 'ラグ', 'cloth', [2, 0.01, 1.4], 4, 'rug', '床の断熱と吸音'], ['flower_pot', 'プランター', 'clay', [0.6, 0.3, 0.3], 8, 'hydro_bed', '室内で野菜やハーブを育てる'], ['bird_feeder', '野鳥の餌台', 'wood_pine', [0.3, 1.5, 0.3], 3, 'feeder', '野鳥が餌を食べに来る'], ['pet_bed', 'ペットベッド', 'cloth', [0.7, 0.2, 0.5], 2, 'straw_bed', '犬や猫の寝床'], ['chicken_coop', '鶏小屋', 'wood_pine', [1.5, 1.2, 1.2], 60, 'coop', '中で眠った鶏の卵を自動で集める'], ['compost_bin', '堆肥箱', 'wood_pine', [1, 0.8, 1], 20, 'compost_bin', '植物くずと土から堆肥ができる'], ['backpack', 'リュックサック', 'cloth', [0.35, 0.5, 0.2], 1.2, 'none', '背負うと持てる量が10kg増える']]) { if (kind === 'none') P(id, n, 'gear', mat, size, { shape: 'box', massOverride: mass, stack: 1, carryBonus: 10, desc, obtain: '帆布から裁縫', use: '持つだけで効果', anim: 'wear', sound: 'cloth' }); else F(id, n, mat, size, mass, { kind, desc, use: '設置して使う' }); }
P('jute_sack', 'ジュートの袋', 'gear', 'fiber', [0.6, 0.9, 0.1], { shape: 'box', massOverride: 0.5, stack: 1, carryBonus: 5, desc: '担ぐと持てる量が5kg増える', obtain: 'ジュートの布から製作', use: '持つだけで効果', anim: 'wear', sound: 'cloth' });
// 建材（第57章の部品に使用）
for (const [id, n, mat, size, mass, desc] of [['adobe_brick', '日干しレンガ', 'adobe', [0.3, 0.1, 0.15], 7, '粘土と植物繊維を天日で乾かしたレンガ。砂漠の建築に'], ['concrete_mix', 'コンクリート（練り）', 'concrete', [0.3, 0.3, 0.3], 25, '石灰・砂・砂利と水を練ったもの。固まると圧縮に強い'], ['mortar', 'モルタル', 'concrete', [0.2, 0.2, 0.2], 12, '石灰と砂の接着材'], ['roof_tile', '瓦', 'brick', [0.3, 0.02, 0.3], 2.7, '粘土を焼いた屋根材'], ['slate_tile', 'スレート', 'stone', [0.4, 0.008, 0.25], 2.2, '粘板岩を薄く割った屋根材'], ['ceramic_tile', 'タイル', 'brick', [0.3, 0.01, 0.3], 1.8, '床・水回りの仕上げ材'], ['glulam_beam', '集成材の梁', 'wood_pine', [2, 0.3, 0.12], 40, '薄板を接着した強い梁（曲げ強度1.3倍）'], ['plywood', '合板', 'wood_pine', [2, 0.012, 1], 13, '水平耐力の高い壁材'], ['wooden_peg', '木栓', 'wood_oak', [0.1, 0.015, 0.015], 0.015, '釘の代わりに使う木の栓（1本0.4kN）'], ['galvanized_sheet', '亜鉛めっき鋼板', 'iron', [2, 0.002, 1], 31, '亜鉛めっきでサビにくい屋根材'], ['fence_rail', '柵の横木', 'wood_pine', [2, 0.1, 0.05], 5, '家畜を囲う柵']]) P(id, n, 'building', mat, size, { shape: 'box', massOverride: mass, stack: 50, desc, obtain: '作業台・炉で製作', use: '建築部品', anim: 'carry', sound: 'stone' });
// 電気・水道部材の種類（太さ・出力・容量が実際の計算に使われる）
for (const [id, n, mm2, mass] of [['wire_1_5', '銅線 1.5mm²（10m）', 1.5, 0.14], ['wire_4', '銅線 4mm²（10m）', 4, 0.36], ['wire_6', '銅線 6mm²（10m）', 6, 0.54]]) P(id, n, 'electrical', 'copper', [0.2, 0.05, 0.2], { shape: 'rope', massOverride: mass, mm2, stack: 50, desc: `断面積${mm2}mm²。抵抗${(1.68e-8 / (mm2 * 1e-6)).toFixed(4)}Ω/m`, obtain: '銅インゴットを引き伸ばす', use: '配線（太いほど電圧降下が小さい）', anim: 'tie', sound: 'metal' });
for (const [id, n, dia, mass] of [['pipe_13', '細い管 13mm（2m）', 13, 1.8], ['pipe_25', '太い管 25mm（2m）', 25, 4.6]]) P(id, n, 'plumbing', 'iron', [2, dia / 1000, dia / 1000], { massOverride: mass, dia, stack: 20, desc: `内径${dia}mm。太いほど圧力損失が小さい`, obtain: '鉄板を巻いて溶接', use: '配管', anim: 'carry', sound: 'metal' });
for (const [id, n, mat, size, mass, kind, desc] of [['led_lamp', 'LED電灯', 'glass', [0.15, 0.2, 0.15], 0.3, 'led_lamp', '10Wで800lm（白熱電灯の1/6の電力）'], ['solar_panel_poly', '多結晶太陽光パネル', 'glass', [1.7, 0.05, 1], 19, 'solar_panel_poly', '280W・効率17%（安価）'], ['battery_lead', '鉛蓄電池', 'iron', [0.5, 0.3, 0.3], 70, 'battery_lead', '2.4kWh・効率80%・重い'], ['pump_large', '大型ポンプ', 'iron', [0.5, 0.4, 0.4], 30, 'pump_large', '1.5kW・揚程約40m'], ['water_tank_large', '大型貯水タンク', 'concrete', [2, 1.8, 2], 900, 'water_tank_large', '3000L'], ['fan', '扇風機', 'iron', [0.4, 1, 0.4], 4, 'fan', '40W。風で体感温度を下げ、換気を増やす'], ['dehumidifier', '除湿機', 'iron', [0.35, 0.6, 0.25], 12, 'dehumidifier', '250W。室内の湿気を取って結露を防ぐ'], ['electric_kettle', '電気ケトル', 'iron', [0.2, 0.25, 0.15], 1, 'electric_kettle', '1.2kW。料理の熱源（湯沸かし）'], ['electric_oven', '電気オーブン', 'iron', [0.6, 0.5, 0.5], 25, 'electric_oven', '2kW・最高250℃のオーブン'], ['motor_medium', '中型モーター（2.2kW）', 'iron', [0.4, 0.3, 0.3], 22, 'none', '誘導モーター・同期1500rpm']]) { if (kind === 'none') P(id, n, 'machine_part', mat, size, { shape: 'box', massOverride: mass, stack: 4, desc, obtain: '銅線・鉄から製作', use: '機械の駆動源', anim: 'carry', sound: 'metal' }); else F(id, n, mat, size, mass, { kind, desc, use: '設置して配線・配管' }); }
// 加工食品・資材の追加
for (const c of CROPS.filter((x) => x.type === 'grain' && !['wheat'].includes(x.id))) P(`flour_${c.id}`, `${c.name}の粉`, 'food', 'food', [0.12, 0.2, 0.08], { shape: 'box', massOverride: 1, stack: 20, grain: c.id, calories: Math.round(c.kcal / 20), perishDays: 240, desc: `${c.name}をひいた粉1kg`, obtain: '石臼・製粉機でひく', use: 'パン・麺・料理', anim: 'pour', sound: 'grain' });
for (const [id, n, src] of [['peanut_oil', '落花生油', 'peanut'], ['sesame_oil', 'ごま油', 'sesame']]) P(id, n, 'seasoning', 'resin', [0.07, 0.22, 0.07], { massOverride: 0.46 + (src === 'sesame' ? 0.004 : 0), stack: 20, flavor: src, comp: { water: 0, starch: 0, protein: 0, sugar: 0, fat: 1, dens: 920 }, desc: '500mL', obtain: '種を搾る', use: '炒め物', anim: 'pour', sound: 'liquid' });
P('sugar', '砂糖', 'seasoning', 'food', [0.1, 0.15, 0.06], { shape: 'box', massOverride: 1, stack: 20, calories: 194, comp: { water: 0, starch: 0, protein: 0, sugar: 1, fat: 0, dens: 850 }, perishDays: 3650, desc: 'サトウキビ・テンサイの汁を煮詰めて結晶化', obtain: '製糖', use: '甘味・ジャム', anim: 'pour', sound: 'grain' });
for (const c of CROPS.filter((x) => ['herb', 'drink'].includes(x.type))) P(`dried_${c.id}`, `乾燥${c.name}`, 'seasoning', 'fiber', [0.1, 0.1, 0.05], { shape: 'box', massOverride: 0.05, stack: 30, herb: c.id, preserve: 'dried', perishDays: 365, desc: `${c.name}を干したもの。香り付け・お茶に`, obtain: '干し台で乾燥', use: '料理の香り・お茶', anim: 'pour', sound: 'grass' });
P('fertilizer', '化成肥料（NPK）', 'fertilizer', 'soil', [0.3, 0.4, 0.2], { shape: 'box', massOverride: 5, nutrient: 1, stack: 20, desc: '硝石（窒素）・リン灰石（リン）・木灰（カリ）を配合', obtain: '作業台で配合', use: '畑にまく', anim: 'pour', sound: 'grain' });
for (const [id, n, mass, desc] of [['vehicle_bicycle', '自転車', 13, '人力（約150W）。燃料不要'], ['vehicle_hand_cart', '手押し車', 25, '荷物200kgを押して運ぶ'], ['boat_canoe', 'カヌー', 30, 'パドルで漕ぐ軽い船'], ['boat_raft', 'いかだ', 300, '丸太をロープで組んだ船。浮力が大きく荷物を多く積める']]) P(id, n, 'vehicle', id === 'boat_raft' ? 'wood_pine' : 'iron', [2, 1, 1], { shape: 'box', massOverride: mass, stack: 1, desc, obtain: '作業台で製作', use: '乗る・運ぶ', anim: 'drive', sound: 'wood' });
for (const [id, n, kcal, days, fat] of [['cheese_goat', 'ヤギのチーズ', 3640, 90, 0.3], ['yogurt_goat', 'ヤギのヨーグルト', 690, 14, 0.04]]) P(id, n, 'food', 'food', [0.1, 0.06, 0.1], { shape: 'box', massOverride: 0.25, stack: 20, fat, calories: Math.round(kcal * 0.25 / 20), taste: 10, perishDays: days, desc: `${n}250g`, obtain: 'ヤギ乳から加工', use: '食べる・料理', store: '保冷箱', anim: 'eat', sound: 'soft' });
for (const [id, n, src, kcal] of [['juice_tomato', 'トマトジュース', 'tomato', 170], ['juice_carrot', 'ニンジンジュース', 'carrot', 400]]) P(id, n, 'food', 'water', [0.07, 0.2, 0.07], { massOverride: 0.5, stack: 20, crop: src, calories: Math.round(kcal * 0.5 / 20), water: 15, taste: 7, perishDays: 4, desc: `${n}500mL`, obtain: '野菜を搾る', use: '飲む', anim: 'drink', sound: 'liquid' });
F('bellows', 'ふいご', 'wood_oak', [0.6, 0.3, 0.4], 15, { kind: 'bellows', desc: '炉に空気を送り込み、温度を約150℃上げる', use: '炉の横に置く' });
P('beeswax', '蜜ろう', 'raw', 'resin', [0.08, 0.04, 0.08], { shape: 'box', massOverride: 0.2, density: 960, stack: 30, desc: '巣箱から採れるろう。ろうそく・防水に', obtain: '採蜜のときに採れる', use: 'ろうそく・ワックス', anim: 'pick', sound: 'soft' });
export const WOOD_KEYS_ALL = ['oak', 'pine', ...WOOD_KEYS];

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
