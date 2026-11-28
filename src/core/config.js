// 第97章：リアル度8段階 / 第99章：完全自由設定
// すべてのレベルで戦闘・病気・ケガは存在しない（そもそも該当システムを実装しない）。
export const REALISM_LEVELS = [
  { id: 1, name: 'EASY',                 needs: 0.25, physics: 'low',    structural: 'auto',   detail: 1 },
  { id: 2, name: 'NORMAL',               needs: 0.5,  physics: 'low',    structural: 'auto',   detail: 2 },
  { id: 3, name: 'SURVIVAL',             needs: 0.75, physics: 'medium', structural: 'auto',   detail: 3 },
  { id: 4, name: 'HARD SURVIVAL',        needs: 1.0,  physics: 'medium', structural: 'assist', detail: 4 },
  { id: 5, name: 'REALISTIC',            needs: 1.0,  physics: 'high',   structural: 'assist', detail: 5 },
  { id: 6, name: 'SUPER REALISTIC',      needs: 1.15, physics: 'high',   structural: 'manual', detail: 6 },
  { id: 7, name: 'ULTIMATE REALISTIC',   needs: 1.3,  physics: 'ultra',  structural: 'manual', detail: 7 },
  { id: 8, name: 'REALISTIC × 8 GOD',    needs: 1.5,  physics: 'ultra',  structural: 'manual', detail: 8 },
];

// 個別ON/OFF可能な設定（第99章）。値は true/false または 0..1 の精度。
export function defaultSettings(level = 5) {
  const L = REALISM_LEVELS[level - 1];
  return {
    realismLevel: level,
    graphics: 'auto',            // auto / low / medium / high / ultra
    physicsPrecision: L.physics,
    natureDetail: Math.min(1, L.detail / 6),
    farmingRealism: L.detail,
    buildingRealism: L.detail,
    cookingRealism: L.detail,
    machineRealism: L.detail,
    animalAIDetail: L.detail,
    hunger: true,
    thirst: true,
    bodyTemperature: level >= 2,
    fatigue: level >= 2,
    sleep: level >= 3,
    carryWeight: level >= 3,
    durability: level >= 2,
    foodSpoilage: level >= 3,
    disasters: {                 // 第83章：災害は個別にOFF可能
      heavyRain: level >= 2, strongWind: level >= 2, blizzard: level >= 3, sandstorm: level >= 3,
      flood: level >= 4, avalanche: level >= 5, landslide: level >= 5, lightning: level >= 4, wildfire: level >= 6,
    },
    timeFlow: true,
    seasons: true,
    realTimeClock: false,        // 第81章：現実時間と連動
    timeScale: 60,               // ゲーム秒 / 実秒（60 = 1実秒で1分）
    infiniteItems: false,
    flight: false,
    freeBuild: level === 1,
    p2p: true,
    cameraShake: true,           // 第88章：画面酔い対策でOFF可能
    motionBlur: false,
    fov: 70,
    directControl: false,
    wakeHour: 6,                 // 第72章：起床時間
    mouseSensitivity: 1,         // 第88章：カメラ感度
    depthOfField: false,
    photoMode: false,        // 第91章：直接操作（ON）と簡単操作（OFF）の切り替え
  };
}

export function needsMultiplier(settings) {
  return REALISM_LEVELS[settings.realismLevel - 1].needs;
}
