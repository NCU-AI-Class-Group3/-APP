import { boris, earthDipole, magnetopause, mirror, parker, physics } from '../science';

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
  /** true＝磁力線改用平面鏡像偶極（Chapman–Ferraro 概念）追蹤，呈現日側壓縮；預設為純偶極。 */
  readonly compressed?: boolean;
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
      const pts = p.compressed ? earthDipole.traceCompressedLine(earthDipole.invariantLatitudeRad(l), (k * Math.PI) / 6, mp.standoffRe).points : earthDipole.traceDipoleLine(l, (k * Math.PI) / 6, 0, 64);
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

// ── 捕獲粒子軌跡（3D）────────────────────────────────────────────────

export interface TrappedParticleParams {
  readonly species: 'proton' | 'electron';
  readonly energyEv: number;
  readonly l: number;
  readonly pitchDeg: number;
}

export interface TrappedParticleData {
  readonly positions: Float32Array;
  readonly colors: Float32Array;
  readonly stats: {
    readonly steps: number;
    readonly end: boris.TrajectoryEnd;
    /** 軌跡掃過的經度（度；正＝向東）。 */
    readonly driftDeg: number;
    readonly simulatedS: number;
    readonly driftPeriodApproxS: number;
    /** 因步數上限而沒有積分滿一圈漂移。 */
    readonly truncated: boolean;
    readonly maxSpeedDrift: number;
    readonly segments: number;
  };
}

export const PARTICLE_MAX_STEPS = 200_000;
const C_PARTICLE: readonly [number, number, number] = [0.29, 0.87, 0.5];

/**
 * 以相對論 Boris 積分偶極場中的帶電粒子約一圈經向漂移，輸出線段（與磁層圖層同一座標：+Z 為偶極軸、單位 R_E）。
 * 這是逐步數值積分的真實軌跡（`simulated`），不是裝飾粒子；但場是靜態純偶極、無電場、無碰撞。
 * 抵達 100 km 高度即停止（沉降）。
 */
export function buildTrappedParticle(p: TrappedParticleParams): TrappedParticleData {
  const species = p.species === 'proton' ? boris.PROTON : boris.ELECTRON;
  physics.requireFinite(p.pitchDeg, 'pitchDeg', 1, 90);
  const alpha = (p.pitchDeg * Math.PI) / 180;
  const { speedMS, gamma } = boris.speedFromKineticEnergy(p.energyEv, species);
  const gyroT = (2 * Math.PI) / boris.gyroFrequencyRadS(species, mirror.equatorialFieldT(p.l), gamma);
  const dt = gyroT / 20;
  const driftT = mirror.driftPeriodApproxS(p.l, speedMS, gamma, alpha, species);
  const wanted = Math.ceil((1.02 * driftT) / dt);
  const maxSteps = Math.min(PARTICLE_MAX_STEPS, Math.max(400, wanted));
  const re = physics.PHYSICS.rEarthM;
  const atmosphere = re + 100e3;
  const sampleEvery = Math.max(1, Math.ceil(maxSteps / 24_000));
  const traj = boris.integrateTrajectory(mirror.equatorialLaunchState(p.l, p.energyEv, alpha, species), species, mirror.earthDipoleFieldSI(), {
    dtS: dt,
    maxSteps,
    sampleEvery,
    stopWhen: (s) => Math.hypot(s.positionM.x, s.positionM.y, s.positionM.z) <= atmosphere,
  });
  const n = traj.sampleCount;
  const segs = Math.max(0, n - 1);
  const positions = new Float32Array(segs * 6);
  const colors = new Float32Array(segs * 6);
  let drift = 0;
  let prevPhi = 0;
  for (let i = 0; i < n; i += 1) {
    const x = traj.positionsM[i * 3]! / re;
    const y = traj.positionsM[i * 3 + 1]! / re;
    const z = traj.positionsM[i * 3 + 2]! / re;
    const phi = Math.atan2(y, x);
    if (i > 0) {
      let d = phi - prevPhi;
      if (d > Math.PI) d -= 2 * Math.PI;
      if (d < -Math.PI) d += 2 * Math.PI;
      drift += d;
      const w = (i - 1) * 6;
      positions[w + 3] = x;
      positions[w + 4] = y;
      positions[w + 5] = z;
      // 由暗到亮表示時間先後
      const k = 0.45 + (0.55 * i) / n;
      for (let c = 0; c < 6; c += 1) colors[w + c] = C_PARTICLE[c % 3]! * k;
    }
    if (i < n - 1) {
      const w = i * 6;
      positions[w] = x;
      positions[w + 1] = y;
      positions[w + 2] = z;
    }
    prevPhi = phi;
  }
  return {
    positions,
    colors,
    stats: { steps: traj.steps, end: traj.end, driftDeg: (drift * 180) / Math.PI, simulatedS: traj.steps * dt, driftPeriodApproxS: driftT, truncated: traj.end === 'maxSteps' && wanted > maxSteps, maxSpeedDrift: traj.maxSpeedDrift, segments: segs },
  };
}

/** 合併多組線段（同一圖層一次送入）。 */
export function mergeSegments(...parts: readonly ({ positions: Float32Array; colors: Float32Array } | null)[]): { positions: Float32Array; colors: Float32Array } {
  const ok = parts.filter((x): x is { positions: Float32Array; colors: Float32Array } => x !== null);
  const total = ok.reduce((s, x) => s + x.positions.length, 0);
  const positions = new Float32Array(total);
  const colors = new Float32Array(total);
  let o = 0;
  for (const x of ok) {
    positions.set(x.positions, o);
    colors.set(x.colors, o);
    o += x.positions.length;
  }
  return { positions, colors };
}
