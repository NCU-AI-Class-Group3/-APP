import { earthDipole, magnetopause, parker } from '../science';

/**
 * 地球磁層 3D 概念圖層的資料（純函式，不依賴 three）：偶極磁力線、Shue 1998 磁層頂與概念弓形震波的線框。
 * 座標：+X 朝太陽、+Z 為偶極軸（此處取黃道北，無傾角）、單位 R_E。
 *
 * 限制（UI 必須呈現）：磁力線是未受壓縮的偶極場，只是把超出磁層頂的部分裁掉——真實磁層的日側被壓縮、
 * 夜側被拉成磁尾，這裡沒有計算；偶極軸未含約 11° 傾角與自轉軸傾角。
 */
export interface MagnetosphereSceneParams {
  readonly densityCm3: number;
  readonly speedKmS: number;
  readonly bzNt: number;
  /** 上游磁聲馬赫數（決定弓形震波距離）。 */
  readonly mach: number;
}

export interface MagnetosphereSceneData {
  readonly positions: Float32Array;
  readonly colors: Float32Array;
  readonly stats: {
    readonly dynamicPressureNPa: number;
    readonly standoffRe: number;
    readonly alpha: number;
    readonly bowShockRe: number;
    readonly fieldLines: number;
    /** 有一部分超出磁層頂而被裁切的磁力線數。 */
    readonly clippedLines: number;
    readonly segments: number;
  };
}

export const MAGNETOSPHERE_L_SHELLS = [2, 3, 4, 6, 8, 10] as const;
const TAIL_LIMIT_RE = -40;
const C_FIELD: readonly [number, number, number] = [0.3, 0.79, 0.94];
const C_PAUSE: readonly [number, number, number] = [1.0, 0.72, 0.01];
const C_SHOCK: readonly [number, number, number] = [0.75, 0.3, 0.3];

export function buildMagnetosphereScene(p: MagnetosphereSceneParams): MagnetosphereSceneData {
  const pdyn = parker.dynamicPressureNPa(p.densityCm3, p.speedKmS);
  const mp = magnetopause.shue1998(p.bzNt, pdyn);
  const bow = magnetopause.bowShockStandoffRe(mp.standoffRe, p.mach);
  const pos: number[] = [];
  const col: number[] = [];
  const seg = (a: readonly [number, number, number], b: readonly [number, number, number], c: readonly [number, number, number], k = 1): void => {
    pos.push(a[0], a[1], a[2], b[0], b[1], b[2]);
    col.push(c[0] * k, c[1] * k, c[2] * k, c[0] * k, c[1] * k, c[2] * k);
  };
  const thetaMax = (175 * Math.PI) / 180;
  const inside = (x: number, y: number, z: number): boolean => {
    const r = Math.hypot(x, y, z);
    if (r === 0) return true;
    return r <= magnetopause.magnetopauseRadiusRe(mp, Math.min(Math.acos(Math.max(-1, Math.min(1, x / r))), thetaMax));
  };

  // 偶極磁力線：超出磁層頂的線段不畫
  let lines = 0;
  let clipped = 0;
  for (const l of MAGNETOSPHERE_L_SHELLS) {
    for (let k = 0; k < 12; k += 1) {
      const pts = earthDipole.traceDipoleLine(l, (k * Math.PI) / 6, 0, 64);
      if (pts.length < 2) continue;
      lines += 1;
      let cut = false;
      const dim = 0.55 + 0.45 * (1 - (l - 2) / 8);
      for (let i = 1; i < pts.length; i += 1) {
        const a = pts[i - 1]!;
        const b = pts[i]!;
        if (inside(a.x, a.y, a.z) && inside(b.x, b.y, b.z)) seg([a.x, a.y, a.z], [b.x, b.y, b.z], C_FIELD, dim);
        else cut = true;
      }
      if (cut) clipped += 1;
    }
  }

  // 繞日地連線的旋轉面線框：子午線＋等 θ 圓環
  const surface = (radius: (theta: number) => number, color: readonly [number, number, number], meridians: number, maxDeg: number, k: number): void => {
    const pt = (theta: number, phi: number): [number, number, number] | null => {
      const r = radius(theta);
      const x = r * Math.cos(theta);
      return x < TAIL_LIMIT_RE ? null : [x, r * Math.sin(theta) * Math.cos(phi), r * Math.sin(theta) * Math.sin(phi)];
    };
    for (let m = 0; m < meridians; m += 1) {
      const phi = (m * 2 * Math.PI) / meridians;
      for (let d = 0; d < maxDeg; d += 5) {
        const a = pt((d * Math.PI) / 180, phi);
        const b = pt(((d + 5) * Math.PI) / 180, phi);
        if (a && b) seg(a, b, color, k);
      }
    }
    for (let d = 30; d <= maxDeg; d += 30) {
      for (let m = 0; m < 48; m += 1) {
        const a = pt((d * Math.PI) / 180, (m * 2 * Math.PI) / 48);
        const b = pt((d * Math.PI) / 180, ((m + 1) * 2 * Math.PI) / 48);
        if (a && b) seg(a, b, color, k);
      }
    }
  };
  surface((t) => magnetopause.magnetopauseRadiusRe(mp, t), C_PAUSE, 16, 150, 1);
  surface((t) => magnetopause.bowShockRadiusRe(bow, t), C_SHOCK, 8, 120, 0.8);

  return {
    positions: new Float32Array(pos),
    colors: new Float32Array(col),
    stats: { dynamicPressureNPa: pdyn, standoffRe: mp.standoffRe, alpha: mp.alpha, bowShockRe: bow, fieldLines: lines, clippedLines: clipped, segments: pos.length / 6 },
  };
}
