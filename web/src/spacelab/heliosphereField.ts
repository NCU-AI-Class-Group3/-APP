import { parker, physics } from '../science';

/**
 * Parker 螺旋 3D 圖層資料（純函式）：黃道面上的磁力線，其中一條通過觀測者（地球）。
 * 座標：+X 由太陽指向地球、+Z 黃道北、單位 R☉。太陽由北方看為逆時針自轉，磁力線向後（順時針）彎。
 *
 * 限制：定速、赤道面；以黃道面代替太陽赤道面（忽略 7.25° 傾角）；不含扇形結構、電流片起伏與 CME 擾動。
 */
export interface ParkerSceneParams {
  readonly speedKmS: number;
  readonly siderealPeriodDays: number;
  /** 太陽到地球的距離（R☉）。 */
  readonly earthDistanceRsun: number;
  readonly arms: number;
  readonly maxAu: number;
}

export interface ParkerSceneData {
  readonly positions: Float32Array;
  readonly colors: Float32Array;
  readonly stats: { readonly spiralAngleDeg: number; readonly connectionLongitudeDeg: number; readonly pathLengthAu: number; readonly segments: number };
}

const RSUN_PER_AU = physics.PHYSICS.auM / physics.PHYSICS.rSunM;
const C_ARM: readonly [number, number, number] = [0.22, 0.55, 0.7];
const C_EARTH: readonly [number, number, number] = [1.0, 0.72, 0.01];

export function buildParkerScene(p: ParkerSceneParams): ParkerSceneData {
  if (!Number.isSafeInteger(p.arms) || p.arms < 1 || p.arms > 64) throw new RangeError('arms 需為 1–64 的整數');
  physics.requireFinite(p.maxAu, 'maxAu', 0.1, 100);
  physics.requireFinite(p.earthDistanceRsun, 'earthDistanceRsun', 1, 1e5);
  const v = p.speedKmS * 1e3;
  const omega = parker.angularSpeedRadS(p.siderealPeriodDays);
  const rEarthM = p.earthDistanceRsun * physics.PHYSICS.rSunM;
  // 通過地球的那條線：φ(r_E) = 0 → 足點經度 φ0 = Ω r_E / v
  const foot = -parker.parkerSpiralLongitudeRad(rEarthM, v, omega, 0);
  const steps = 240;
  const rMax = p.maxAu * RSUN_PER_AU;
  const positions = new Float32Array(p.arms * steps * 6);
  const colors = new Float32Array(p.arms * steps * 6);
  let w = 0;
  for (let k = 0; k < p.arms; k += 1) {
    const phi0 = foot + (k * 2 * Math.PI) / p.arms;
    const c = k === 0 ? C_EARTH : C_ARM;
    let px = 1;
    let py = 0;
    for (let i = 0; i <= steps; i += 1) {
      const r = 1 + ((rMax - 1) * i) / steps;
      const phi = parker.parkerSpiralLongitudeRad(r * physics.PHYSICS.rSunM, v, omega, phi0);
      const x = r * Math.cos(phi);
      const y = r * Math.sin(phi);
      if (i > 0) {
        positions.set([px, py, 0, x, y, 0], w);
        colors.set([c[0], c[1], c[2], c[0], c[1], c[2]], w);
        w += 6;
      }
      px = x;
      py = y;
    }
  }
  return {
    positions,
    colors,
    stats: {
      spiralAngleDeg: (parker.parkerSpiralAngleRad(rEarthM, v, omega) * 180) / Math.PI,
      connectionLongitudeDeg: parker.parkerConnectionLongitudeDeg(rEarthM, v, omega),
      pathLengthAu: parker.parkerSpiralPathLengthM(rEarthM, v, omega) / physics.PHYSICS.auM,
      segments: w / 6,
    },
  };
}
