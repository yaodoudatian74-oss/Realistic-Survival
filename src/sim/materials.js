// 第55章：素材の物理特性（実測値に基づく近似。密度 kg/m3、熱伝導率 W/mK）
export const MATERIALS = {
  wood_oak:  { density: 750,  hardness: 3.0, strength: 90,  elasticity: 11,  friction: 0.45, heatRes: 250,  conductivity: 0.17, absorb: 0.6,  dryRate: 0.020, flammability: 0.8, durability: 0.7, roughness: 0.7, reflectance: 0.15 },
  wood_pine: { density: 500,  hardness: 2.0, strength: 70,  elasticity: 9,   friction: 0.45, heatRes: 250,  conductivity: 0.12, absorb: 0.7,  dryRate: 0.030, flammability: 0.9, durability: 0.5, roughness: 0.75, reflectance: 0.18 },
  stone:     { density: 2600, hardness: 6.0, strength: 150, elasticity: 50,  friction: 0.6,  heatRes: 1000, conductivity: 2.5,  absorb: 0.05, dryRate: 0.10,  flammability: 0,   durability: 0.98, roughness: 0.8, reflectance: 0.25 },
  iron:      { density: 7870, hardness: 4.5, strength: 370, elasticity: 200, friction: 0.5,  heatRes: 1538, conductivity: 80,   absorb: 0,    dryRate: 1,     flammability: 0,   durability: 0.9, roughness: 0.3, reflectance: 0.55 },
  copper:    { density: 8960, hardness: 3.0, strength: 210, elasticity: 120, friction: 0.5,  heatRes: 1085, conductivity: 400,  absorb: 0,    dryRate: 1,     flammability: 0,   durability: 0.92, roughness: 0.2, reflectance: 0.65 },
  glass:     { density: 2500, hardness: 5.5, strength: 50,  elasticity: 70,  friction: 0.4,  heatRes: 500,  conductivity: 1.0,  absorb: 0,    dryRate: 1,     flammability: 0,   durability: 0.6, roughness: 0.02, reflectance: 0.08 },
  cloth:     { density: 300,  hardness: 0.1, strength: 20,  elasticity: 0.1, friction: 0.6,  heatRes: 150,  conductivity: 0.04, absorb: 0.9,  dryRate: 0.08,  flammability: 0.9, durability: 0.4, roughness: 0.9, reflectance: 0.1 },
  rubber:    { density: 1100, hardness: 0.5, strength: 15,  elasticity: 0.05,friction: 0.9,  heatRes: 180,  conductivity: 0.16, absorb: 0,    dryRate: 1,     flammability: 0.5, durability: 0.7, roughness: 0.6, reflectance: 0.05 },
  soil:      { density: 1300, hardness: 0.3, strength: 0.1, elasticity: 0.01,friction: 0.7,  heatRes: 1000, conductivity: 0.8,  absorb: 0.5,  dryRate: 0.010, flammability: 0,   durability: 1,   roughness: 0.95, reflectance: 0.12 },
  clay:      { density: 1800, hardness: 0.6, strength: 0.2, elasticity: 0.02,friction: 0.5,  heatRes: 1200, conductivity: 1.2,  absorb: 0.3,  dryRate: 0.004, flammability: 0,   durability: 1,   roughness: 0.6, reflectance: 0.2 },
  sand:      { density: 1600, hardness: 0.2, strength: 0.05,elasticity: 0.01,friction: 0.55, heatRes: 1700, conductivity: 0.3,  absorb: 0.25, dryRate: 0.05,  flammability: 0,   durability: 1,   roughness: 0.85, reflectance: 0.35 },
  gravel:    { density: 1700, hardness: 5.0, strength: 0.3, elasticity: 0.02,friction: 0.65, heatRes: 1000, conductivity: 0.7,  absorb: 0.1,  dryRate: 0.08,  flammability: 0,   durability: 1,   roughness: 0.95, reflectance: 0.2 },
  ice:       { density: 917,  hardness: 1.5, strength: 1,   elasticity: 9,   friction: 0.05, heatRes: 0,    conductivity: 2.2,  absorb: 0,    dryRate: 1,     flammability: 0,   durability: 0.5, roughness: 0.05, reflectance: 0.6 },
  snow:      { density: 150,  hardness: 0.05,strength: 0.01,elasticity: 0.001,friction: 0.2, heatRes: 0,    conductivity: 0.1,  absorb: 0,    dryRate: 1,     flammability: 0,   durability: 0.1, roughness: 0.7, reflectance: 0.85 },
  fiber:     { density: 350,  hardness: 0.1, strength: 30,  elasticity: 2,   friction: 0.6,  heatRes: 150,  conductivity: 0.05, absorb: 0.8,  dryRate: 0.1,   flammability: 1.0, durability: 0.3, roughness: 0.9, reflectance: 0.2 },
  resin:     { density: 1080, hardness: 1.0, strength: 10,  elasticity: 1,   friction: 0.8,  heatRes: 120,  conductivity: 0.2,  absorb: 0,    dryRate: 0.05,  flammability: 0.9, durability: 0.8, roughness: 0.1, reflectance: 0.3 },
  brick:     { density: 1900, hardness: 5.0, strength: 30,  elasticity: 15,  friction: 0.6,  heatRes: 1200, conductivity: 0.7,  absorb: 0.15, dryRate: 0.05,  flammability: 0,   durability: 0.95, roughness: 0.8, reflectance: 0.2 },
  coal:      { density: 1350, hardness: 2.0, strength: 5,   elasticity: 3,   friction: 0.5,  heatRes: 0,    conductivity: 0.3,  absorb: 0.1,  dryRate: 0.05,  flammability: 1.0, durability: 0.5, roughness: 0.6, reflectance: 0.05 },
  ore:       { density: 4000, hardness: 5.5, strength: 120, elasticity: 60,  friction: 0.6,  heatRes: 1500, conductivity: 3,    absorb: 0.02, dryRate: 0.1,   flammability: 0,   durability: 0.98, roughness: 0.8, reflectance: 0.25 },
  food:      { density: 900,  hardness: 0.3, strength: 0.5, elasticity: 0.1, friction: 0.5,  heatRes: 100,  conductivity: 0.5,  absorb: 0.3,  dryRate: 0.02,  flammability: 0.3, durability: 0.2, roughness: 0.4, reflectance: 0.2 },
  adobe:     { density: 1600, hardness: 1.5, strength: 2.5, elasticity: 1,   friction: 0.6,  heatRes: 900,  conductivity: 0.6,  absorb: 0.25, dryRate: 0.01,  flammability: 0,   durability: 0.6, roughness: 0.85, reflectance: 0.3 },
  concrete:  { density: 2350, hardness: 5.0, strength: 30,  elasticity: 30,  friction: 0.6,  heatRes: 1000, conductivity: 1.7,  absorb: 0.1,  dryRate: 0.02,  flammability: 0,   durability: 0.97, roughness: 0.7, reflectance: 0.3 },
  wood_birch: { density: 650, hardness: 2.8, strength: 100, elasticity: 13.5, friction: 0.45, heatRes: 250, conductivity: 0.15, absorb: 0.65, dryRate: 0.025, flammability: 0.85, durability: 0.25, roughness: 0.6, reflectance: 0.3 },
  wood_palm: { density: 550,  hardness: 1.5, strength: 45,  elasticity: 6,   friction: 0.5,  heatRes: 250,  conductivity: 0.13, absorb: 0.8,  dryRate: 0.03,  flammability: 0.8, durability: 0.3, roughness: 0.9, reflectance: 0.2 },
  water:     { density: 1000, hardness: 0,   strength: 0,   elasticity: 0,   friction: 0.01, heatRes: 100,  conductivity: 0.6,  absorb: 0,    dryRate: 1,     flammability: 0,   durability: 1,   roughness: 0,   reflectance: 0.06 },
};

// アルキメデスの原理：完全没水時の浮力比 (>1 なら浮く)
import { WOODS } from './catalog.js';
for (const [id, , dens, bend, E, decay] of WOODS) MATERIALS[`wood_${id}`] = { density: dens, hardness: dens / 250, strength: bend, elasticity: E, friction: 0.45, heatRes: 250, conductivity: 0.04 + dens * 0.00017, absorb: 0.6, dryRate: 0.012 + (900 - dens) * 0.00003, flammability: 0.85, durability: decay, roughness: 0.7, reflectance: 0.12 + (800 - dens) * 0.0002 };
export function floats(materialId) {
  return MATERIALS[materialId].density < MATERIALS.water.density;
}
export function massOf(materialId, volumeM3) {
  return MATERIALS[materialId].density * volumeM3;
}
