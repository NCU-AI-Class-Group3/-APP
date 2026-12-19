import { describe, expect, it } from 'vitest';
import { vec3 } from '../core/vector';
import { conceptualOval, auroraVisibility, AURORAL_EMISSIONS, conceptualStoppingAltitudeKm } from './earth/aurora';
import { dipoleFieldRatio, earthDipoleFieldT, invariantLatitudeRad, lShell, traceDipoleLine } from './earth/dipole';
import { chapmanDensityM3, chapmanPeak, densityFromPlasmaFrequencyM3, maximumUsableFrequencyHz, plasmaFrequencyHz, reflectionHeightKm, TEACHING_LAYERS, electronDensityM3, fountainRelativeDensity } from './earth/ionosphere';
import { bowShockStandoffRe, classifyRegion, magnetopauseRadiusRe, pressureBalanceStandoffRe, shue1998 } from './earth/magnetopause';
import { angularSpeedRadS, createParkerWind, criticalRadiusM, dynamicPressureNPa, isothermalSoundSpeedMS, parkerMach, parkerResidual, parkerSpiralAngleRad, parkerSpiralLongitudeRad } from './heliosphere/parker';
import { ELECTRON, PROTON, borisStep, gyroFrequencyRadS, gyroRadiusM, integrateTrajectory, magneticMoment, rk4Step, speedFromKineticEnergy, type ParticleState } from './particles/boris';
import { dipoleLossConeRad, earthDipoleFieldSI, equatorialLaunchState, isTrapped, lossConeAngleRad, mirrorLatitudeRad } from './particles/mirror';
import { PHYSICS } from './physics';
import { SOURCES } from './sources';
import { dbmArrival, dbmDistanceKm, dbmSpeedKmS, DBM_UNITS } from './spaceweather/dbm';
import { SPACE_WEATHER_EVENTS } from './spaceweather/events';
import { dstStormClass, flareClassToFlux, fluxToFlareClass, gScaleFromKp, rScaleFromXrayFlux, sScaleFromProtonFlux } from './spaceweather/scales';
import { CONVECTION_ZONE_BASE_R, MODEL_S_SAMPLE, interiorAt, interiorZone, ppChainEnergy } from './sun/interior';
import * as science from './index';

const DEG = Math.PI / 180;

describe('太陽內部 Model S 抽樣', () => {
  it('表列單調、中心與表面值與原始表一致', () => {
    for (let i = 1; i < MODEL_S_SAMPLE.length; i += 1) {
      expect(MODEL_S_SAMPLE[i]!.r).toBeGreaterThan(MODEL_S_SAMPLE[i - 1]!.r);
      expect(MODEL_S_SAMPLE[i]!.temperatureK).toBeLessThan(MODEL_S_SAMPLE[i - 1]!.temperatureK);
      expect(MODEL_S_SAMPLE[i]!.densityGCm3).toBeLessThan(MODEL_S_SAMPLE[i - 1]!.densityGCm3);
    }
    expect(interiorAt(0).temperatureK).toBe(1.566847e7);
    expect(interiorAt(0).densityGCm3).toBe(153.88936);
    expect(interiorAt(1).temperatureK).toBeCloseTo(5777.5075, 4);
  });
  it('內插落在相鄰列之間；節點上精確', () => {
    const p = interiorAt(0.5);
    expect(p.temperatureK).toBeGreaterThan(3.9811025e6 * 0.99);
    expect(p.temperatureK).toBeLessThan(3.9811025e6 * 1.01);
    expect(interiorAt(0.7126379).densityGCm3).toBeCloseTo(0.18869531, 8);
  });
  it('理想氣體一致性：p ≈ ρ c²/Γ1（表內自洽，1% 內）', () => {
    for (const r of MODEL_S_SAMPLE) expect((r.densityGCm3 * r.soundSpeedCmS ** 2) / r.gamma1 / r.pressureDynCm2).toBeCloseTo(1, 2);
  });
  it('分區與邊界；超出範圍拋錯', () => {
    expect(interiorZone(0.1)).toBe('core');
    expect(interiorZone(0.5)).toBe('radiative');
    expect(interiorZone(0.8)).toBe('convective');
    expect(CONVECTION_ZONE_BASE_R.status).toBe('secondary');
    expect(() => interiorAt(1.01)).toThrow(RangeError);
    expect(() => interiorAt(NaN)).toThrow(RangeError);
  });
  it('pp 鏈：質量虧損約 0.7%、每次約 26.7 MeV', () => {
    const e = ppChainEnergy();
    expect(e.massDefectFraction).toBeCloseTo(0.0071, 3);
    expect(e.energyMeV).toBeCloseTo(26.73, 1);
  });
});

describe('Parker 等溫太陽風', () => {
  it('臨界點：r=r_c 時 M=1；兩側分支正確', () => {
    expect(parkerMach(1)).toBe(1);
    expect(parkerMach(0.5)).toBeLessThan(1);
    expect(parkerMach(2)).toBeGreaterThan(1);
    expect(parkerMach(2, 'subsonic')).toBeLessThan(1);
    expect(parkerMach(0.5, 'supersonic')).toBeGreaterThan(1);
  });
  it('求根殘差 ≤ 1e-10（三個分支、r/r_c 跨 5 個數量級）', () => {
    for (const b of ['transonic', 'subsonic', 'supersonic'] as const) {
      for (const x of [0.01, 0.1, 0.5, 0.99, 1.01, 2, 10, 100, 1000]) {
        const m = parkerMach(x, b);
        expect(Math.abs(parkerResidual(x, m)), `${b} ${x}`).toBeLessThan(1e-10);
      }
    }
  });
  it('跨音速解單調遞增、在臨界點連續', () => {
    let prev = 0;
    for (let x = 0.05; x < 50; x *= 1.07) {
      const m = parkerMach(x);
      expect(m).toBeGreaterThan(prev);
      prev = m;
    }
    expect(parkerMach(1 - 1e-6)).toBeCloseTo(1, 2);
    expect(parkerMach(1 + 1e-6)).toBeCloseTo(1, 2);
  });
  it('遠場漸近：M² ≈ 4 ln(r/r_c)（r≫r_c，相對誤差 < 15%）', () => {
    const x = 1e4;
    expect(parkerMach(x) ** 2 / (4 * Math.log(x))).toBeGreaterThan(0.85);
    expect(parkerMach(x) ** 2 / (4 * Math.log(x))).toBeLessThan(1.25);
  });
  it('T=1 MK（μ=0.6）：c_s≈117 km/s、r_c 為數個太陽半徑、1 AU 風速數百 km/s', () => {
    const cs = isothermalSoundSpeedMS(1e6);
    expect(cs / 1e3).toBeGreaterThan(110);
    expect(cs / 1e3).toBeLessThan(125);
    const rc = criticalRadiusM(cs) / PHYSICS.rSunM;
    expect(rc).toBeGreaterThan(5);
    expect(rc).toBeLessThan(8);
    const w = createParkerWind(1e6);
    expect(w.speedAt1AuMS / 1e3).toBeGreaterThan(300);
    expect(w.speedAt1AuMS / 1e3).toBeLessThan(600);
  });
  it('質量通量 n r² v 守恆（1e-12）且 1 AU 邊界條件成立', () => {
    const w = createParkerWind(1.5e6, 7e6);
    const f = (r: number): number => { const p = w.at(r); return p.numberDensityM3 * r * r * p.speedMS; };
    const ref = f(PHYSICS.auM);
    for (const r of [2, 5, 10, 50, 215, 1000]) expect(f(r * PHYSICS.rSunM) / ref).toBeCloseTo(1, 12);
    expect(w.at(PHYSICS.auM).numberDensityM3).toBeCloseTo(7e6, 3);
    expect(() => w.at(0)).toThrow(RangeError);
  });
  it('Parker 螺旋：400 km/s、1 AU 約 45°；風速加倍 tanψ 減半；極區為 0', () => {
    const om = angularSpeedRadS(25.38);
    const psi = parkerSpiralAngleRad(PHYSICS.auM, 4e5, om);
    expect(psi / DEG).toBeGreaterThan(43);
    expect(psi / DEG).toBeLessThan(48);
    expect(Math.tan(parkerSpiralAngleRad(PHYSICS.auM, 8e5, om)) / Math.tan(psi)).toBeCloseTo(0.5, 12);
    expect(parkerSpiralAngleRad(PHYSICS.auM, 4e5, om, 0)).toBe(0);
    // 螺線幾何：dφ/dr = −tanψ/r
    const dr = 1e6;
    const dphi = parkerSpiralLongitudeRad(PHYSICS.auM + dr, 4e5, om) - parkerSpiralLongitudeRad(PHYSICS.auM, 4e5, om);
    expect((-dphi / dr) * PHYSICS.auM).toBeCloseTo(Math.tan(psi), 9);
  });
  it('動壓：n=5 cm⁻³、v=400 km/s ≈ 1.34 nPa', () => {
    expect(dynamicPressureNPa(5, 400)).toBeCloseTo(1.338, 2);
  });
});

describe('地球偶極與 L 殼', () => {
  it('赤道場北向 B_E、極區 2B_E 向下、|B| ∝ r⁻³', () => {
    const eq = earthDipoleFieldT(vec3(1, 0, 0));
    expect(eq.z).toBeCloseTo(PHYSICS.bEqEarthT, 12);
    expect(eq.x).toBeCloseTo(0, 15);
    expect(earthDipoleFieldT(vec3(0, 0, 1)).z).toBeCloseTo(-2 * PHYSICS.bEqEarthT, 12);
    expect(earthDipoleFieldT(vec3(4, 0, 0)).z).toBeCloseTo(PHYSICS.bEqEarthT / 64, 14);
    expect(() => earthDipoleFieldT(vec3(0, 0, 0))).toThrow(RangeError);
  });
  it('∇·B ≈ 0（中央差分）', () => {
    const h = 1e-4;
    const p = vec3(2.3, -1.1, 0.7);
    const d = (ax: 'x' | 'y' | 'z'): number => {
      const a = { ...p, [ax]: p[ax] + h }, b = { ...p, [ax]: p[ax] - h };
      return (earthDipoleFieldT(a)[ax] - earthDipoleFieldT(b)[ax]) / (2 * h);
    };
    expect(Math.abs(d('x') + d('y') + d('z'))).toBeLessThan(1e-12);
  });
  it('L 殼：解析線上各點 L 不變；L=4 不變緯度 60°；傾角一致', () => {
    const tilt = 21 * DEG;
    const pts = traceDipoleLine(4, 0.3, tilt, 64);
    expect(pts.length).toBe(65);
    for (const p of pts) expect(lShell(p, tilt)!).toBeCloseTo(4, 9);
    expect(Math.hypot(pts[0]!.x, pts[0]!.y, pts[0]!.z)).toBeCloseTo(1, 12);
    expect(invariantLatitudeRad(4) / DEG).toBeCloseTo(60, 10);
    expect(lShell(vec3(Math.sin(tilt), 0, Math.cos(tilt)), tilt)).toBeNull();
  });
  it('解析線切向與 B 平行', () => {
    const pts = traceDipoleLine(3, 0, 0, 400);
    const i = 150;
    const t = vec3(pts[i + 1]!.x - pts[i - 1]!.x, 0, pts[i + 1]!.z - pts[i - 1]!.z);
    const b = earthDipoleFieldT(pts[i]!);
    const crossY = t.z * b.x - t.x * b.z;
    expect(Math.abs(crossY) / (Math.hypot(t.x, t.z) * Math.hypot(b.x, b.z))).toBeLessThan(1e-4);
  });
  it('L ≤ 1 回傳空折線（消費端須處理）；場強比在赤道為 1', () => {
    expect(traceDipoleLine(1)).toEqual([]);
    expect(traceDipoleLine(0.5)).toEqual([]);
    expect(dipoleFieldRatio(0)).toBe(1);
  });
});

describe('Shue 1998 磁層頂與弓形震波', () => {
  it('標稱條件（Bz=0、Dp=2 nPa）r0≈10.3 R_E、α≈0.59', () => {
    const p = shue1998(0, 2);
    expect(p.standoffRe).toBeCloseTo((10.22 + 1.29 * Math.tanh(0.184 * 8.14)) * 2 ** (-1 / 6.6), 12);
    expect(p.standoffRe).toBeGreaterThan(10);
    expect(p.standoffRe).toBeLessThan(10.6);
    expect(p.alpha).toBeCloseTo(0.58 * (1 + 0.024 * Math.log(2)), 12);
  });
  it('動壓增加 → 壓縮（Dp^(−1/6.6)）；南向 Bz → 日下點內移、磁尾張開', () => {
    expect(shue1998(0, 8).standoffRe / shue1998(0, 2).standoffRe).toBeCloseTo(4 ** (-1 / 6.6), 12);
    expect(shue1998(-10, 2).standoffRe).toBeLessThan(shue1998(5, 2).standoffRe);
    expect(shue1998(-10, 2).alpha).toBeGreaterThan(shue1998(5, 2).alpha);
  });
  it('外形：θ=0 為 r0、θ=90° 為 r0·2^α；不合法輸入拋錯', () => {
    const p = shue1998(0, 2);
    expect(magnetopauseRadiusRe(p, 0)).toBe(p.standoffRe);
    expect(magnetopauseRadiusRe(p, Math.PI / 2)).toBeCloseTo(p.standoffRe * 2 ** p.alpha, 12);
    expect(() => shue1998(0, 0)).toThrow(RangeError);
    expect(() => magnetopauseRadiusRe(p, Math.PI)).toThrow(RangeError);
  });
  it('弓形震波在磁層頂外；強震波極限 Δ/r0 → 1.1·(γ−1)/(γ+1)=0.275', () => {
    expect(bowShockStandoffRe(10, 8)).toBeGreaterThan(10);
    expect(bowShockStandoffRe(10, 99) / 10 - 1).toBeCloseTo(0.275, 2);
    expect(() => bowShockStandoffRe(10, 1)).toThrow(RangeError);
  });
  it('壓力平衡估計與 Shue 同量級（8–12 R_E）且 ∝ P^(−1/6)', () => {
    expect(pressureBalanceStandoffRe(2)).toBeGreaterThan(8);
    expect(pressureBalanceStandoffRe(2)).toBeLessThan(12);
    expect(pressureBalanceStandoffRe(128) / pressureBalanceStandoffRe(2)).toBeCloseTo(0.5, 12);
  });
  it('區域分類', () => {
    const p = shue1998(0, 2);
    const bs = bowShockStandoffRe(p.standoffRe, 8);
    expect(classifyRegion(0.5, 0, p, bs)).toBe('earth');
    expect(classifyRegion(5, 0, p, bs)).toBe('magnetosphere');
    expect(classifyRegion((p.standoffRe + bs) / 2, 0, p, bs)).toBe('magnetosheath');
    expect(classifyRegion(30, 0, p, bs)).toBe('solarWind');
  });
});

describe('帶電粒子：Boris 與 RK4', () => {
  const B0 = 1e-6;
  const uniform = () => vec3(0, 0, B0);
  it('均勻場迴旋：Boris 半徑與解析一致、|u| 守恆到機器精度', () => {
    const v = 1e5;
    const s0: ParticleState = { positionM: vec3(0, 0, 0), uMS: vec3(v, 0, 0) };
    const w = gyroFrequencyRadS(PROTON, B0);
    const dt = (2 * Math.PI) / w / 200;
    const tr = integrateTrajectory(s0, PROTON, uniform, { dtS: dt, maxSteps: 2000 });
    expect(tr.maxSpeedDrift).toBeLessThan(1e-12);
    let minY = 0, maxY = 0;
    for (let i = 0; i < tr.sampleCount; i += 1) { minY = Math.min(minY, tr.positionsM[i * 3 + 1]!); maxY = Math.max(maxY, tr.positionsM[i * 3 + 1]!); }
    expect((maxY - minY) / 2 / gyroRadiusM(PROTON, v, B0)).toBeCloseTo(1, 3);
    expect(maxY).toBeLessThan(1); // 質子（正電荷）在 +Z 場中由 +X 偏向 −Y
  });
  it('電子與質子迴旋方向相反、頻率比 = 質量比', () => {
    const e = borisStep({ positionM: vec3(0, 0, 0), uMS: vec3(1e5, 0, 0) }, ELECTRON, 1e-9, uniform);
    const p = borisStep({ positionM: vec3(0, 0, 0), uMS: vec3(1e5, 0, 0) }, PROTON, 1e-6, uniform);
    expect(e.uMS.y).toBeGreaterThan(0);
    expect(p.uMS.y).toBeLessThan(0);
    expect(gyroFrequencyRadS(ELECTRON, B0) / gyroFrequencyRadS(PROTON, B0)).toBeCloseTo(PHYSICS.mp / PHYSICS.me, 9);
  });
  it('RK4 對照：能量漂移大於 Boris；步長減半誤差約降 16 倍以上', () => {
    const s0: ParticleState = { positionM: vec3(0, 0, 0), uMS: vec3(1e5, 0, 2e4) };
    const w = gyroFrequencyRadS(PROTON, B0);
    const run = (n: number, integ: 'boris' | 'rk4') => integrateTrajectory(s0, PROTON, uniform, { integrator: integ, dtS: (2 * Math.PI) / w / n, maxSteps: n * 20 });
    const r20 = run(20, 'rk4'), r40 = run(40, 'rk4');
    expect(r20.maxSpeedDrift).toBeGreaterThan(run(20, 'boris').maxSpeedDrift * 1e3);
    expect(r20.maxSpeedDrift / r40.maxSpeedDrift).toBeGreaterThan(16);
    expect(rk4Step(s0, PROTON, 1e-6, uniform).positionM.z).toBeCloseTo(2e4 * 1e-6, 7);
  });
  it('E×B 漂移：平均漂移速度 = E/B（垂直於兩者）', () => {
    const E = 1e-3;
    const w = gyroFrequencyRadS(PROTON, B0);
    const n = 200, turns = 10;
    const dt = (2 * Math.PI) / w / n;
    const tr = integrateTrajectory({ positionM: vec3(0, 0, 0), uMS: vec3(0, 0, 0) }, PROTON, uniform, { dtS: dt, maxSteps: n * turns, eField: () => vec3(0, E, 0) });
    expect(tr.finalState.positionM.x / (n * turns * dt)).toBeCloseTo(E / B0, -1);
    expect(tr.finalState.positionM.x / (n * turns * dt) / (E / B0)).toBeCloseTo(1, 2);
  });
  it('相對論：1 MeV 電子 γ≈2.957、v<c', () => {
    const { gamma, speedMS } = speedFromKineticEnergy(1e6, ELECTRON);
    expect(gamma).toBeCloseTo(2.957, 3);
    expect(speedMS).toBeLessThan(PHYSICS.c);
  });
  it('有界與取消：maxSteps 上限、shouldCancel、非法輸入', () => {
    const s0: ParticleState = { positionM: vec3(0, 0, 0), uMS: vec3(1e5, 0, 0) };
    expect(() => integrateTrajectory(s0, PROTON, uniform, { dtS: 1e-6, maxSteps: 3_000_000 })).toThrow(RangeError);
    expect(() => integrateTrajectory(s0, PROTON, uniform, { dtS: NaN, maxSteps: 10 })).toThrow(RangeError);
    const c = integrateTrajectory(s0, PROTON, uniform, { dtS: 1e-6, maxSteps: 5000, shouldCancel: () => true });
    expect(c.end).toBe('cancelled');
    expect(c.steps).toBeLessThan(1100);
    const nf = integrateTrajectory(s0, PROTON, () => vec3(NaN, 0, 0), { dtS: 1e-6, maxSteps: 10 });
    expect(nf.end).toBe('nonFinite');
    expect(nf.sampleCount).toBe(1);
  });
});

describe('磁鏡與損失錐', () => {
  it('鏡比與損失錐：R=4 → 30°；偶極 L=4 地表損失錐約 5.4°', () => {
    expect(lossConeAngleRad(4) / DEG).toBeCloseTo(30, 10);
    const a = dipoleLossConeRad(4);
    expect(Math.sin(a) ** 2).toBeCloseTo(1 / (64 * Math.sqrt(4 - 3 / 4)), 12);
    expect(a / DEG).toBeGreaterThan(5);
    expect(a / DEG).toBeLessThan(6);
    expect(isTrapped(45 * DEG, 4)).toBe(true);
    expect(isTrapped(3 * DEG, 4)).toBe(false);
    expect(isTrapped(177 * DEG, 4)).toBe(false);
  });
  it('鏡點緯度：α=90° 在赤道；解析反算一致', () => {
    expect(mirrorLatitudeRad(Math.PI / 2)).toBe(0);
    const lam = mirrorLatitudeRad(30 * DEG);
    expect(dipoleFieldRatio(lam)).toBeCloseTo(4, 8);
  });
  it('Boris 數值鏡點與絕熱解析鏡點一致（1 MeV 質子、L=3、α_eq=45°；|Δλ| < 1°），磁矩近似守恆', () => {
    const L = 3, alpha = 45 * DEG;
    const s0 = equatorialLaunchState(L, 1e6, alpha, PROTON);
    const field = earthDipoleFieldSI();
    const { gamma } = speedFromKineticEnergy(1e6, PROTON);
    const dt = (2 * Math.PI) / gyroFrequencyRadS(PROTON, PHYSICS.bEqEarthT / L ** 3, gamma) / 60;
    const tr = integrateTrajectory(s0, PROTON, field, { dtS: dt, maxSteps: 12000 });
    let maxLat = 0;
    for (let i = 0; i < tr.sampleCount; i += 1) {
      const x = tr.positionsM[i * 3]!, y = tr.positionsM[i * 3 + 1]!, z = tr.positionsM[i * 3 + 2]!;
      maxLat = Math.max(maxLat, Math.abs(Math.atan2(z, Math.hypot(x, y))));
    }
    expect(tr.maxSpeedDrift).toBeLessThan(1e-10);
    expect(Math.abs(maxLat - mirrorLatitudeRad(alpha)) / DEG).toBeLessThan(1);
    const mu0 = magneticMoment(s0.uMS, field(s0.positionM), PROTON);
    const mu1 = magneticMoment(tr.finalState.uMS, field(tr.finalState.positionM), PROTON);
    expect(Math.abs(mu1 / mu0 - 1)).toBeLessThan(0.15);
  });
});

describe('電離層', () => {
  const E = TEACHING_LAYERS[1]!;
  it('Chapman：χ=0 峰值在 z_m0、為 n_m0；峰值 ∝ √cosχ、峰高上移 H ln secχ', () => {
    expect(chapmanDensityM3(E.peakHeightKm, 0, E)).toBeCloseTo(E.peakDensityM3, 0);
    const chi = 60 * DEG;
    const pk = chapmanPeak(chi, E);
    expect(pk.densityM3 / E.peakDensityM3).toBeCloseTo(Math.sqrt(0.5), 12);
    expect(chapmanDensityM3(pk.heightKm, chi, E)).toBeCloseTo(pk.densityM3, 0);
    expect(chapmanDensityM3(pk.heightKm + 2, chi, E)).toBeLessThan(pk.densityM3);
    expect(chapmanDensityM3(pk.heightKm - 2, chi, E)).toBeLessThan(pk.densityM3);
    expect(() => chapmanDensityM3(100, 89 * DEG, E)).toThrow(RangeError);
  });
  it('電漿頻率：f_p ≈ 8.98√n；n=1e12 m⁻³ ≈ 8.98 MHz；可逆', () => {
    expect(plasmaFrequencyHz(1e12) / 1e6).toBeCloseTo(8.98, 2);
    expect(densityFromPlasmaFrequencyM3(plasmaFrequencyHz(3.3e11))).toBeCloseTo(3.3e11, -2);
  });
  it('MUF 正割定律；反射高度隨頻率升高；超過 foF2 穿透', () => {
    expect(maximumUsableFrequencyHz(9e6, 60 * DEG)).toBeCloseTo(18e6, 3);
    const h3 = reflectionHeightKm(3e6, 0)!, h6 = reflectionHeightKm(6e6, 0)!;
    expect(h6).toBeGreaterThan(h3);
    expect(reflectionHeightKm(30e6, 0)).toBeNull();
  });
  it('日夜差異：夜間 D／E 層大幅減弱、F2 殘留', () => {
    expect(electronDensityM3(80, 0, 0) / electronDensityM3(80, 0, 1)).toBeLessThan(0.05);
    expect(electronDensityM3(300, 0, 0) / electronDensityM3(300, 0, 1)).toBeGreaterThan(0.2);
  });
  it('赤道噴泉概念剖面：無上抬為單峰、有上抬為雙峰且對稱', () => {
    expect(fountainRelativeDensity(0, 0)).toBeGreaterThan(fountainRelativeDensity(15, 0));
    expect(fountainRelativeDensity(15, 1)).toBeGreaterThan(fountainRelativeDensity(0, 1));
    expect(fountainRelativeDensity(15, 0.7)).toBeCloseTo(fountainRelativeDensity(-15, 0.7), 12);
  });
});

describe('極光（概念模型與譜線）', () => {
  it('Kp 增加 → 橢圓向赤道擴張；午夜側低於正午側', () => {
    expect(conceptualOval(7, 0).equatorwardDeg).toBeLessThan(conceptualOval(2, 0).equatorwardDeg);
    expect(conceptualOval(3, 0).equatorwardDeg).toBeLessThan(conceptualOval(3, 12).equatorwardDeg);
    expect(conceptualOval(9, 0).polewardDeg).toBeLessThanOrEqual(89);
    expect(auroraVisibility(1, 40)).toBe('none');
    expect(auroraVisibility(9, 50)).toBe('overhead');
  });
  it('譜線：557.7／630.0／427.8 nm；狀態不為 verified（未讀一手）', () => {
    const w = AURORAL_EMISSIONS.value.map((e) => e.wavelengthNm);
    expect(w).toEqual(expect.arrayContaining([557.7, 630.0, 427.8]));
    expect(AURORAL_EMISSIONS.status).toBe('secondary');
    expect(conceptualStoppingAltitudeKm(10)).toBeLessThan(conceptualStoppingAltitudeKm(1));
  });
});

describe('太空天氣：等級、DBM、事件', () => {
  it('NOAA G／R／S 門檻；缺資料回傳 null', () => {
    expect([4, 5, 6, 7, 8, 9].map((k) => gScaleFromKp(k))).toEqual([0, 1, 2, 3, 4, 5]);
    expect(gScaleFromKp(null)).toBeNull();
    expect(rScaleFromXrayFlux(flareClassToFlux('M1'))).toBe(1);
    expect(rScaleFromXrayFlux(flareClassToFlux('X1'))).toBe(3);
    expect(rScaleFromXrayFlux(flareClassToFlux('X20'))).toBe(5);
    expect(rScaleFromXrayFlux(null)).toBeNull();
    expect(sScaleFromProtonFlux(9)).toBe(0);
    expect(sScaleFromProtonFlux(1e4)).toBe(4);
    expect(flareClassToFlux('X9.3')).toBeCloseTo(9.3e-4, 12);
    expect(flareClassToFlux('Z1')).toBeNull();
    expect(fluxToFlareClass(9.3e-4)).toBe('X9.3');
    expect(dstStormClass(-412)).toBe('super');
    expect(dstStormClass(-60)).toBe('moderate');
    expect(dstStormClass(null)).toBeNull();
  });
  it('模組不存在由 CME 速度推定 Kp／G 的函式', () => {
    const names = [...Object.keys(science.swScales), ...Object.keys(science.dbm)].join(' ');
    expect(names).not.toMatch(/kpFrom|gScaleFromSpeed|dstFrom|stormFromCme/i);
  });
  it('DBM：解析解與數值積分一致；v→w；快 CME 減速、慢 CME 加速', () => {
    const inp = { r0Rsun: 20, v0KmS: 1500, windKmS: 450, gammaPerKm: 0.5e-7 };
    let v = inp.v0KmS, r = inp.r0Rsun * DBM_UNITS.RSUN_KM;
    const dt = 10, T = 2e5;
    for (let t = 0; t < T; t += dt) {
      const a = (x: number): number => -inp.gammaPerKm * (x - inp.windKmS) * Math.abs(x - inp.windKmS);
      const k1 = a(v), k2 = a(v + 0.5 * dt * k1), k3 = a(v + 0.5 * dt * k2), k4 = a(v + dt * k3);
      r += dt * (v + (dt / 6) * (k1 + k2 + k3)); // 位置以 RK4 的速度增量積分
      v += (dt / 6) * (k1 + 2 * k2 + 2 * k3 + k4);
    }
    expect(dbmSpeedKmS(inp, T)).toBeCloseTo(v, 6);
    expect(dbmDistanceKm(inp, T) / r).toBeCloseTo(1, 6);
    expect(dbmSpeedKmS(inp, 1e7)).toBeCloseTo(450, -1);
    expect(dbmSpeedKmS({ ...inp, v0KmS: 300 }, 1e5)).toBeGreaterThan(300);
  });
  it('DBM 到達：r(t)=1 AU；快 CME 早到；範圍外拋錯', () => {
    const fast = dbmArrival({ r0Rsun: 20, v0KmS: 2000, windKmS: 450, gammaPerKm: 0.2e-7 });
    const slow = dbmArrival({ r0Rsun: 20, v0KmS: 500, windKmS: 450, gammaPerKm: 0.2e-7 });
    expect(fast.transitS).toBeLessThan(slow.transitS);
    expect(dbmDistanceKm({ r0Rsun: 20, v0KmS: 2000, windKmS: 450, gammaPerKm: 0.2e-7 }, fast.transitS) / DBM_UNITS.AU_KM).toBeCloseTo(1, 9);
    expect(fast.transitS / 3600).toBeGreaterThan(15);
    expect(slow.transitS / 3600).toBeLessThan(120);
    expect(() => dbmArrival({ r0Rsun: 20, v0KmS: 1e5, windKmS: 450, gammaPerKm: 1e-7 })).toThrow(RangeError);
  });
  it('歷史事件：全部 secondary、來源存在、無資料為 null（不補值）', () => {
    expect(SPACE_WEATHER_EVENTS.length).toBeGreaterThanOrEqual(5);
    for (const e of SPACE_WEATHER_EVENTS) {
      expect(e.status).toBe('secondary');
      for (const s of e.sourceIds) expect(SOURCES).toHaveProperty(s);
      expect(e.note.length).toBeGreaterThan(10);
      if (e.kpMax !== null) expect(gScaleFromKp(e.kpMax)).not.toBeNull();
    }
    const c = SPACE_WEATHER_EVENTS.find((e) => e.id === 'carrington-1859')!;
    expect(c.dstMinNt).toBeNull();
    expect(c.kpMax).toBeNull();
    expect(gScaleFromKp(c.kpMax)).toBeNull();
  });
});
