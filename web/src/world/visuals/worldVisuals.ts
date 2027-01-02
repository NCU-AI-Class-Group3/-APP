import * as THREE from 'three';
import type { EphemerisProvider } from '../../contracts/ephemeris';
import { icrfToEcliptic } from '../../core/frames';
import type { BodyId, CelestialBody } from '../../core/types';
import { AU_KM } from '../../core/units';
import { vec3, type Vec3 } from '../../core/vector';
import { eclipticToThreeAxes, SCALE_CONFIGS } from '../../render/renderSpace';
import type { RenderSceneController } from '../../render/sceneController';
import type { FrameBody, FrameModel } from '../../render/sceneLogic';
import { add, length } from '../../core/vector';
import { keplerState, sampleOrbitRelativeKm } from '../kepler';
import { CLEAR_TAU, currentDust, SEED_LAT_DEG, SEED_LON_DEG } from '../marsDust';
import { findWorldBody, orbitCenterOffset } from '../worldCatalog';
import { BODY_STYLES, COMET_NUCLEUS, DEFAULT_SMALL_BODY, type BodyStyle } from './bodyStyles';
import { ATMO_FRAG, ATMO_VERT, BELT_FRAG, BELT_VERT, BODY_VERT, EARTH_FRAG, GAS_FRAG, PROC_FRAG, RING_FRAG, RING_VERT, ROCKY_FRAG, TAIL_FRAG, TAIL_VERT } from './shaders';
import { makeBeltPopulations, type BeltPopulation } from './belts';

/**
 * 統一世界的視覺圖層（Batch E–I；動態載入）。掛在既有 SceneController 的同一個場景與相機上：
 * - 把既有的單色球體換成各天體專屬材質（貼圖或程序化），並依 IAU 自轉軸定向（含天王星的側躺）。
 * - 大氣殼層、行星環（含環影與行星影）、衛星／行星互相投影（日食、月食、衛星凌影；僅真實尺度）。
 * - 小天體族群（主帶含 Kirkwood 空隙、特洛伊群、古柏帶／離散盤）、彗髮與雙彗尾、銀河背景、衛星軌道線。
 * 所有位置都沿用場景每幀的相機相對座標（floating origin），不寫入絕對座標。
 */
export type DisplayMode = 'immersive' | 'cinematic' | 'science' | 'teaching';
export type BeltMode = 'teaching' | 'real';

export interface WorldSettings {
  mode: DisplayMode;
  beltMode: BeltMode;
  venusSurface: boolean;
  auroraLevel: number;
  populations: boolean;
  moonOrbits: boolean;
  /** 主世界的太陽觀測模式（M-09）：白光／Hα／EUV 合成外觀；未設定＝白光。 */
  sunBand?: 'white' | 'halpha' | 'euv';
}

interface Upgraded {
  readonly id: BodyId;
  readonly style: BodyStyle;
  readonly material: THREE.ShaderMaterial | null;
  readonly atmosphere: THREE.Mesh | null;
  readonly ring: THREE.Mesh | null;
  readonly poleQuat: THREE.Quaternion;
  readonly pole: THREE.Vector3;
  readonly x0: THREE.Vector3;
  readonly z0: THREE.Vector3;
  readonly occluders: BodyId[];
  readonly tidalParent: BodyId | null;
}

interface CometFx {
  readonly ion: THREE.Mesh;
  readonly dust: THREE.Mesh;
  readonly coma: THREE.Sprite;
}

const DEG = Math.PI / 180;
/** 沙塵起點在天體本地座標的方向（+Y＝北極；貼圖中央經線為 0°）。 */
const DUST_SEED = new THREE.Vector3(Math.cos(SEED_LAT_DEG * DEG) * Math.cos(SEED_LON_DEG * DEG), Math.sin(SEED_LAT_DEG * DEG), -Math.cos(SEED_LAT_DEG * DEG) * Math.sin(SEED_LON_DEG * DEG));
const smooth01 = (x: number): number => {
  const t = Math.min(1, Math.max(0, x));
  return t * t * (3 - 2 * t);
};
const icrfToThree = (v: Vec3): THREE.Vector3 => {
  const t = eclipticToThreeAxes(icrfToEcliptic(v));
  return new THREE.Vector3(t.x, t.y, t.z);
};
const raDec = (raDeg: number, decDeg: number): Vec3 => vec3(Math.cos(decDeg * DEG) * Math.cos(raDeg * DEG), Math.cos(decDeg * DEG) * Math.sin(raDeg * DEG), Math.sin(decDeg * DEG));

export class WorldVisuals {
  readonly settings: WorldSettings = { mode: 'science', beltMode: 'teaching', venusSurface: false, auroraLevel: 0.6, populations: true, moonOrbits: true };
  private readonly upgraded = new Map<BodyId, Upgraded>();
  private readonly comets = new Map<BodyId, CometFx>();
  private readonly moonOrbitLines = new Map<BodyId, THREE.Line>();
  private readonly textures = new Map<string, THREE.Texture>();
  private readonly owned: Array<{ dispose(): void }> = [];
  private readonly sphere: THREE.SphereGeometry;
  private readonly lumpSphere: THREE.SphereGeometry;
  /** 低階路徑：軟體渲染（SwiftShader／llvmpipe）或 Low 畫質——關閉程序化坑洞、雲擾動與極光，降低網格與族群點數。 */
  readonly low: boolean;
  /** 最小路徑：軟體渲染時完全不做視覺升級（見建構子說明）。 */
  readonly minimal: boolean;
  private populations: Array<BeltPopulation & { points: THREE.Points; mat: THREE.ShaderMaterial }> = [];
  private sky: THREE.Mesh | null = null;
  private timeS = 0;
  private disposed = false;
  private readonly tmp = new THREE.Vector3();
  private readonly tmp2 = new THREE.Vector3();
  private readonly spin = new THREE.Quaternion();
  private readonly yAxis = new THREE.Vector3(0, 1, 0);
  /** 每幀統計（驗證與除錯用）。 */
  stats = { low: false, minimal: false, upgraded: 0, texturesLoaded: 0, texturesFailed: 0, comets: 0, populationPoints: 0 };

  constructor(
    private readonly controller: RenderSceneController,
    private readonly provider: EphemerisProvider,
    private readonly baseUrl: string,
  ) {
    const rendererName = String(window.__ASTRO_DEBUG__?.renderer ?? '');
    const software = /swiftshader|llvmpipe|software|basic render/i.test(rendererName);
    const forcedLow = new URLSearchParams(window.location.search).has('worldLow');
    this.low = software || controller.getInternals().quality === 'low' || forcedLow;
    // 軟體渲染（沒有 GPU）：不載貼圖、不升級材質、不建立族群與天空——只保留擴充天體目錄與探索介面。
    // 實測：SwiftShader 下完整世界層讓每個頁面啟動多 3–4 秒（13 張 4096 貼圖的解碼與 mipmap 都在 CPU）。
    // `?worldLow` 可在軟體渲染下強制走低階視覺路徑（驗證 shader 能編譯）。
    this.minimal = software && !forcedLow;
    this.sphere = new THREE.SphereGeometry(1, this.low ? 48 : 160, this.low ? 24 : 80);
    this.lumpSphere = new THREE.SphereGeometry(1, this.low ? 40 : 96, this.low ? 20 : 48);
    this.owned.push(this.sphere, this.lumpSphere);
    this.stats.low = this.low;
    this.stats.minimal = this.minimal;
    if (!this.minimal) {
      this.buildSky();
      this.buildPopulations();
    }
    controller.frameHook = (m, dt) => this.frame(m, dt);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    if (this.controller.frameHook) this.controller.frameHook = null;
    const { scene } = this.controller.getInternals();
    for (const u of this.upgraded.values()) {
      u.material?.dispose();
      for (const m of [u.atmosphere, u.ring]) {
        if (!m) continue;
        m.removeFromParent();
        m.geometry.dispose();
        (m.material as THREE.Material).dispose();
      }
    }
    for (const c of this.comets.values()) for (const o of [c.ion, c.dust, c.coma]) {
      scene.remove(o);
      (o.material as THREE.Material).dispose();
      if ((o as THREE.Mesh).geometry) (o as THREE.Mesh).geometry.dispose();
    }
    for (const l of this.moonOrbitLines.values()) {
      scene.remove(l);
      l.geometry.dispose();
      (l.material as THREE.Material).dispose();
    }
    for (const p of this.populations) {
      scene.remove(p.points);
      p.points.geometry.dispose();
      p.mat.dispose();
    }
    if (this.sky) {
      scene.remove(this.sky);
      this.sky.geometry.dispose();
      (this.sky.material as THREE.Material).dispose();
    }
    for (const t of this.textures.values()) t.dispose();
    for (const o of this.owned) o.dispose();
    this.upgraded.clear();
    this.comets.clear();
    this.moonOrbitLines.clear();
    this.populations = [];
  }

  // ── 建立 ────────────────────────────────────────────────────────────

  private tex(path: string, srgb = true): THREE.Texture {
    let t = this.textures.get(path);
    if (t) return t;
    const tex = new THREE.Texture();
    t = tex;
    const img = new Image();
    img.onload = () => {
      if (this.disposed) return;
      tex.image = img;
      tex.needsUpdate = true;
      this.stats.texturesLoaded += 1;
    };
    img.onerror = () => (this.stats.texturesFailed += 1);
    img.src = this.baseUrl + path;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = THREE.RepeatWrapping;
    t.anisotropy = 8;
    this.textures.set(path, t);
    return t;
  }

  private commonUniforms(): Record<string, THREE.IUniform> {
    return {
      uSunDir: { value: new THREE.Vector3(1, 0, 0) },
      uCenter: { value: new THREE.Vector3() },
      uRadius: { value: 1 },
      uSunAng: { value: 0.005 },
      uOcc: { value: [new THREE.Vector4(), new THREE.Vector4(), new THREE.Vector4(), new THREE.Vector4()] },
      uTime: { value: 0 },
      uSeed: { value: 0 },
      uAmbient: { value: 0.004 },
      uShape: { value: new THREE.Vector3(1, 1, 1) },
      uLumpy: { value: 0 },
    };
  }

  private makeMaterial(body: CelestialBody, style: BodyStyle, seed: number): THREE.ShaderMaterial {
    const u = this.commonUniforms();
    (u['uSeed'] as THREE.IUniform).value = seed;
    const defines: Record<string, string> = this.low ? { WORLD_LOW: '' } : {};
    let frag = PROC_FRAG;
    const v3 = (a: readonly number[] | undefined, d: readonly number[]) => new THREE.Vector3(...((a ?? d) as [number, number, number]));
    const v4 = (a: readonly number[] | undefined, d: readonly number[]) => new THREE.Vector4(...((a ?? d) as [number, number, number, number]));
    if (style.kind === 'rocky') {
      frag = ROCKY_FRAG;
      Object.assign(u, { uMap: { value: this.tex(style.map as string) }, uBump: { value: style.bump ?? 0.01 }, uDetail: { value: style.detail ?? 0 }, uHaze: { value: v3(style.haze, [0, 0, 0]) }, uRegolith: { value: style.regolith ?? 0 }, uDust: { value: 0 }, uDustDir: { value: DUST_SEED }, uDustCos: { value: 2 }, uDustPhase: { value: 0 } });
    } else if (style.kind === 'earth') {
      frag = EARTH_FRAG;
      Object.assign(u, { uMap: { value: this.tex(style.map as string) }, uNight: { value: this.tex('textures/earth_night.jpg') }, uClouds: { value: this.tex('textures/earth_clouds.jpg', false) }, uPole: { value: new THREE.Vector3(0, 1, 0) }, uCloudShift: { value: 0 }, uAurora: { value: this.settings.auroraLevel } });
    } else if (style.kind === 'gas') {
      frag = GAS_FRAG;
      const ring = style.ring;
      Object.assign(u, {
        uMap: { value: this.tex(style.map as string) },
        uRingMap: { value: ring?.map ? this.tex(ring.map) : null },
        uFlow: { value: style.flow ?? 0 }, uBands: { value: style.bands ?? 8 }, uTurb: { value: style.turb ?? 0 }, uHex: { value: style.hex ?? 0 },
        uPole: { value: new THREE.Vector3(0, 1, 0) }, uRing: { value: new THREE.Vector3(ring?.inner ?? 1, ring?.outer ?? 1, ring?.map ? ring.strength : 0) },
        uTint: { value: v3(style.tint, [0, 0, 0]) }, uStorm: { value: style.storm ?? 0 },
      });
    } else {
      const wb = findWorldBody(body.id);
      if (style.lumpy) {
        defines['LUMPY'] = '';
        (u['uLumpy'] as THREE.IUniform).value = style.lumpy;
        const tri = wb?.triaxialRadiiKm;
        if (tri) (u['uShape'] as THREE.IUniform).value = new THREE.Vector3(tri[0] / body.meanRadiusKm, tri[2] / body.meanRadiusKm, tri[1] / body.meanRadiusKm);
        else if (body.id === 'eros') (u['uShape'] as THREE.IUniform).value = new THREE.Vector3(1.9, 0.65, 0.7);
      }
      Object.assign(u, { uColA: { value: v3(style.colA, [0.5, 0.5, 0.5]) }, uColB: { value: v3(style.colB, [0.6, 0.6, 0.6]) }, uColC: { value: v3(style.colC, [0.7, 0.7, 0.7]) }, uFeat: { value: v4(style.feat, [1, 0, 0, 0]) }, uFeat2: { value: v4(style.feat2, [0, 0, 0, 1]) }, uHaze: { value: v3(style.haze, [0, 0, 0]) } });
    }
    const m = new THREE.ShaderMaterial({ uniforms: u, vertexShader: BODY_VERT, fragmentShader: frag, defines });
    m.name = `world-${body.id}`;
    return m;
  }

  private upgrade(fb: FrameBody): void {
    const body = fb.body;
    if (body.kind === 'star') return;
    const o = this.controller.getInternals().bodies.get(body.id);
    if (!o) return;
    const style = BODY_STYLES[body.id] ?? (body.kind === 'comet' ? COMET_NUCLEUS : DEFAULT_SMALL_BODY);
    const wb = findWorldBody(body.id);
    // 自轉軸：IAU 值優先；否則用軌道面法向量（示意）
    const poleIcrf = style.poleRaDecDeg ? raDec(style.poleRaDecDeg[0], style.poleRaDecDeg[1]) : wb ? wb.basis.n : raDec(0, 90 - 23.4392911);
    const pole = icrfToThree(poleIcrf).normalize();
    // 節點方向 Q（RA = α0 + 90°，赤道面上；W 由此起算）
    const ra = style.poleRaDecDeg ? style.poleRaDecDeg[0] : Math.atan2(poleIcrf.y, poleIcrf.x) / DEG;
    let x0 = icrfToThree(vec3(-Math.sin(ra * DEG), Math.cos(ra * DEG), 0));
    x0 = x0.addScaledVector(pole, -x0.dot(pole)).normalize();
    const z0 = new THREE.Vector3().crossVectors(x0, pole);
    const poleQuat = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x0, pole, z0));

    const seed = [...body.id].reduce((s, c) => (s * 31 + c.charCodeAt(0)) % 997, 7) * 0.37;
    const material = this.makeMaterial(body, style, seed);
    const old = o.mesh.material as THREE.Material;
    const oldGeo = o.mesh.geometry;
    o.mesh.material = material;
    o.mesh.geometry = style.lumpy ? this.lumpSphere : this.sphere;
    old.dispose();
    oldGeo.dispose();
    if (o.ring) o.ring.visible = false; // 舊的示意土星環由新的環取代

    let atmosphere: THREE.Mesh | null = null;
    if (style.atmosphere) {
      const a = style.atmosphere;
      const mat = new THREE.ShaderMaterial({
        uniforms: { uSunDir: { value: new THREE.Vector3(1, 0, 0) }, uCenter: { value: new THREE.Vector3() }, uRadius: { value: 1 }, uTop: { value: a.top }, uRayleigh: { value: new THREE.Vector3(...a.rayleigh) }, uSunset: { value: new THREE.Vector3(...a.sunset) }, uDensity: { value: a.density } },
        vertexShader: ATMO_VERT, fragmentShader: ATMO_FRAG, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      });
      atmosphere = new THREE.Mesh(this.sphere, mat);
      atmosphere.name = `${body.id}-atmosphere`;
      atmosphere.renderOrder = 3;
      o.group.add(atmosphere);
    }
    let ring: THREE.Mesh | null = null;
    if (style.ring) {
      const r = style.ring;
      const geo = new THREE.RingGeometry(r.inner, r.outer, 256, 1);
      geo.rotateX(-Math.PI / 2);
      const mat = new THREE.ShaderMaterial({
        uniforms: { uRingMap: { value: r.map ? this.tex(r.map) : null }, uSunDir: { value: new THREE.Vector3(1, 0, 0) }, uCenter: { value: new THREE.Vector3() }, uRadius: { value: 1 }, uPole: { value: pole.clone() }, uRing: { value: new THREE.Vector3(r.inner, r.outer, r.strength) }, uSunAng: { value: 0.001 }, uProc: { value: r.procSeed ?? 0 }, uTime: { value: 0 } },
        vertexShader: RING_VERT, fragmentShader: RING_FRAG, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      });
      ring = new THREE.Mesh(geo, mat);
      ring.name = `${body.id}-ring`;
      ring.renderOrder = 2;
      o.group.add(ring);
    }

    const all = this.provider.listBodies();
    const occluders =
      body.kind === 'moon' && body.parentId
        ? [body.parentId]
        : all.filter((b) => b.parentId === body.id && b.kind === 'moon').sort((a, b) => b.meanRadiusKm - a.meanRadiusKm).slice(0, 4).map((b) => b.id);
    const tidal = body.id === 'moon' || wb?.tidallyLocked || ['titan', 'charon'].includes(body.id) ? body.parentId : null;
    this.upgraded.set(body.id, { id: body.id, style, material, atmosphere, ring, poleQuat, pole, x0, z0, occluders, tidalParent: tidal });
    this.stats.upgraded = this.upgraded.size;

    if (body.kind === 'comet') this.addComet(body.id);
    if (wb) this.addMoonOrbit(body.id);
  }

  private addComet(id: BodyId): void {
    const { scene } = this.controller.getInternals();
    // 彗尾四邊形（x∈[-0.5,0.5]、y∈[0,1]；uv.y＝沿尾巴的位置）
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0]), 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]), 2));
    geo.setIndex([0, 1, 2, 0, 2, 3]);
    const tail = (color: [number, number, number], width: number, streak: number) =>
      new THREE.Mesh(geo, new THREE.ShaderMaterial({
        uniforms: { uColor: { value: new THREE.Vector3(...color) }, uGain: { value: 0 }, uWidth: { value: width }, uTime: { value: 0 }, uStreak: { value: streak } },
        vertexShader: TAIL_VERT, fragmentShader: TAIL_FRAG, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      }));
    const ion = tail([0.35, 0.6, 1.0], 0.12, 1.0);
    const dust = tail([1.0, 0.92, 0.75], 0.5, 0.35);
    const comaTex = this.comaTexture();
    const coma = new THREE.Sprite(new THREE.SpriteMaterial({ map: comaTex, color: 0xbfe8ff, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 }));
    for (const o of [ion, dust]) {
      o.matrixAutoUpdate = false;
      o.frustumCulled = false;
      o.renderOrder = 4;
    }
    ion.name = `${id}-ion-tail`;
    dust.name = `${id}-dust-tail`;
    coma.name = `${id}-coma`;
    scene.add(ion, dust, coma);
    this.comets.set(id, { ion, dust, coma });
    this.stats.comets = this.comets.size;
  }

  private comaTex: THREE.Texture | null = null;
  private comaTexture(): THREE.Texture {
    if (this.comaTex) return this.comaTex;
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d');
    if (g) {
      const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
      grad.addColorStop(0, 'rgba(255,255,255,1)');
      grad.addColorStop(0.15, 'rgba(200,235,255,0.55)');
      grad.addColorStop(0.5, 'rgba(140,200,255,0.12)');
      grad.addColorStop(1, 'rgba(120,180,255,0)');
      g.fillStyle = grad;
      g.fillRect(0, 0, 128, 128);
    }
    this.comaTex = new THREE.CanvasTexture(c);
    this.comaTex.colorSpace = THREE.SRGBColorSpace;
    this.owned.push(this.comaTex);
    return this.comaTex;
  }

  private addMoonOrbit(id: BodyId): void {
    const wb = findWorldBody(id);
    if (!wb) return;
    const pts = sampleOrbitRelativeKm(wb.elements, wb.elements.eccentricity > 0.5 ? 720 : 240, wb.basis);
    const arr = new Float32Array(pts.length * 3);
    pts.forEach((p, i) => {
      const t = eclipticToThreeAxes(icrfToEcliptic(p));
      arr[i * 3] = t.x;
      arr[i * 3 + 1] = t.y;
      arr[i * 3 + 2] = t.z;
    });
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(arr, 3));
    const line = new THREE.Line(geo, new THREE.LineBasicMaterial({ color: 0x7fa8c9, transparent: true, opacity: 0.32, depthWrite: false }));
    line.frustumCulled = false;
    line.name = `${id}-orbit`;
    this.controller.getInternals().scene.add(line);
    this.moonOrbitLines.set(id, line);
  }

  private buildSky(): void {
    const { scene } = this.controller.getInternals();
    const mat = new THREE.MeshBasicMaterial({ map: this.tex('textures/stars_milky_way.jpg'), side: THREE.BackSide, depthWrite: false, depthTest: false, color: new THREE.Color(0.42, 0.42, 0.46), toneMapped: false, fog: false });
    const sky = new THREE.Mesh(new THREE.SphereGeometry(4e5, 64, 32), mat);
    sky.name = 'world-sky';
    sky.renderOrder = -10;
    sky.frustumCulled = false;
    // 假設貼圖為銀道座標等距圓柱投影、銀心置中：+X＝銀心、+Y＝北銀極（J2000：銀心 RA 266.405° Dec −28.936°；北銀極 RA 192.859° Dec 27.128°）
    const x = icrfToThree(raDec(266.405, -28.936)).normalize();
    const y = icrfToThree(raDec(192.859, 27.128)).normalize();
    const z = new THREE.Vector3().crossVectors(x, y).normalize();
    sky.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
    scene.add(sky);
    this.sky = sky;
  }

  private buildPopulations(): void {
    const { scene } = this.controller.getInternals();
    // 木星在 J2000 的黃經（特洛伊群相位用）
    let jupLon = 0;
    try {
      const e = icrfToEcliptic(this.provider.getState('jupiter', 2451545).positionKm);
      jupLon = Math.atan2(e.y, e.x);
    } catch {
      /* 沒有木星（測試用星曆）：相位取 0 */
    }
    for (const pop of makeBeltPopulations(jupLon, this.low ? 0.15 : 1)) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pop.count * 3), 3));
      geo.setAttribute('aOrbit', new THREE.BufferAttribute(pop.orbit, 4));
      geo.setAttribute('aPhase', new THREE.BufferAttribute(pop.phase, 3));
      const mat = new THREE.ShaderMaterial({
        uniforms: { uDays: { value: 0 }, uUnitsPerAu: { value: 100 }, uSunPos: { value: new THREE.Vector3() }, uPx: { value: 1.6 }, uBoost: { value: 1 }, uColor: { value: new THREE.Vector3(...pop.color) }, uOpacity: { value: pop.opacity }, uFixedN: { value: pop.fixedMeanMotionRadPerDay ?? 0 } },
        vertexShader: pop.fixedMeanMotionRadPerDay ? BELT_VERT.replace('float n = 0.01720209895/pow(a,1.5);', 'float n = uFixedN;').replace('uniform float uDays;', 'uniform float uDays;\nuniform float uFixedN;') : BELT_VERT,
        fragmentShader: BELT_FRAG, transparent: true, depthWrite: false,
      });
      const points = new THREE.Points(geo, mat);
      points.frustumCulled = false;
      points.name = `population-${pop.id}`;
      points.renderOrder = 1;
      scene.add(points);
      this.populations.push({ ...pop, points, mat });
      this.stats.populationPoints += pop.count;
    }
  }

  // ── 每幀 ────────────────────────────────────────────────────────────

  private frame(model: FrameModel, dtS: number): void {
    if (this.disposed || this.minimal) return;
    const int = this.controller.getInternals();
    const reduced = this.controller.getState().reducedMotion;
    if (!reduced) this.timeS += Math.min(dtS, 0.1);
    const byId = new Map<BodyId, FrameBody>();
    for (const fb of model.bodies) byId.set(fb.body.id, fb);
    const sun = byId.get('sun');
    const sunPos = sun ? this.tmp2.set(sun.renderPosition.x, sun.renderPosition.y, sun.renderPosition.z).clone() : new THREE.Vector3();
    const sunR = sun?.radiusUnits ?? 1;
    const real = model.scaleMode === 'real';
    const cfg = SCALE_CONFIGS[model.scaleMode];
    const jd = this.jd();
    const immersive = this.settings.mode === 'immersive' || this.settings.mode === 'cinematic';

    for (const fb of model.bodies) {
      if (!this.upgraded.has(fb.body.id)) this.upgrade(fb);
      const u = this.upgraded.get(fb.body.id);
      const o = int.bodies.get(fb.body.id);
      if (!u || !o) continue;
      const center = this.tmp.set(fb.renderPosition.x, fb.renderPosition.y, fb.renderPosition.z);
      const toSun = sunPos.clone().sub(center);
      const dSun = toSun.length() || 1;
      toSun.multiplyScalar(1 / dSun);

      // 姿態：自轉軸 × 自轉角（地球用 IAU W；潮汐鎖定衛星讓本初子午線朝向母星）
      let spinRad = fb.rotationRad;
      if (fb.body.id === 'earth') spinRad = ((190.147 + 360.9856235 * (jd - 2451545)) % 360) * DEG;
      const parent = u.tidalParent ? byId.get(u.tidalParent) : undefined;
      if (parent) {
        const dir = new THREE.Vector3(parent.renderPosition.x - center.x, parent.renderPosition.y - center.y, parent.renderPosition.z - center.z);
        spinRad = Math.atan2(-dir.dot(u.z0), dir.dot(u.x0));
      }
      o.group.quaternion.copy(u.poleQuat).multiply(this.spin.setFromAxisAngle(this.yAxis, spinRad));

      const dust = fb.body.id === 'mars' ? currentDust(jd) : null;
      const mat = u.material;
      if (mat) {
        const un = mat.uniforms;
        (un['uSunDir']!.value as THREE.Vector3).copy(toSun);
        (un['uCenter']!.value as THREE.Vector3).copy(center);
        un['uRadius']!.value = fb.radiusUnits;
        un['uSunAng']!.value = sunR / dSun;
        un['uTime']!.value = this.timeS;
        const occ = un['uOcc']!.value as THREE.Vector4[];
        for (let i = 0; i < 4; i++) {
          const ob = real ? byId.get(u.occluders[i] ?? '') : undefined;
          if (ob) occ[i]!.set(ob.renderPosition.x - center.x, ob.renderPosition.y - center.y, ob.renderPosition.z - center.z, ob.radiusUnits);
          else occ[i]!.set(0, 0, 0, 0);
        }
        if (un['uPole']) (un['uPole'].value as THREE.Vector3).copy(u.pole);
        if (un['uCloudShift']) un['uCloudShift'].value = (this.timeS * 0.0006) % 1;
        if (un['uAurora']) un['uAurora'].value = this.settings.auroraLevel;
        if (dust && un['uDust']) {
          un['uDust'].value = dust.tau - CLEAR_TAU;
          // 鋒面推到對蹠點之後再多一點，全球覆蓋時不留空洞
          un['uDustCos']!.value = dust.radiusDeg >= 180 ? -2 : Math.cos(dust.radiusDeg * DEG) + (dust.radiusDeg === 0 ? 1 : 0);
          un['uDustPhase']!.value = dust.days;
        }
        if (fb.body.id === 'venus' && un['uMap']) {
          const want = this.settings.venusSurface ? 'textures/venus_surface.jpg' : 'textures/venus_atmosphere.jpg';
          const t = this.tex(want);
          if (un['uMap'].value !== t) {
            un['uMap'].value = t;
            un['uFlow']!.value = this.settings.venusSurface ? 0 : 0.03;
            un['uTurb']!.value = this.settings.venusSurface ? 0 : 0.012;
          }
        }
      }
      if (u.atmosphere) {
        const am = u.atmosphere.material as THREE.ShaderMaterial;
        const top = u.style.atmosphere?.top ?? 1.02;
        u.atmosphere.scale.setScalar(fb.radiusUnits * top);
        (am.uniforms['uSunDir']!.value as THREE.Vector3).copy(toSun);
        (am.uniforms['uCenter']!.value as THREE.Vector3).copy(center);
        am.uniforms['uRadius']!.value = fb.radiusUnits;
        am.uniforms['uTop']!.value = fb.radiusUnits * top;
        if (dust) am.uniforms['uDensity']!.value = (u.style.atmosphere?.density ?? 0) * (1 + 0.4 * Math.min(4, dust.tau - CLEAR_TAU) * (dust.radiusDeg / 180));
        const inside = center.length() < fb.radiusUnits * top;
        const side = inside ? THREE.BackSide : THREE.FrontSide;
        if (am.side !== side) {
          am.side = side;
          am.depthTest = !inside;
          am.needsUpdate = true;
        }
        u.atmosphere.visible = !(fb.body.id === 'venus' && this.settings.venusSurface);
      }
      if (u.ring) {
        const rm = u.ring.material as THREE.ShaderMaterial;
        u.ring.scale.setScalar(fb.radiusUnits);
        (rm.uniforms['uSunDir']!.value as THREE.Vector3).copy(toSun);
        (rm.uniforms['uCenter']!.value as THREE.Vector3).copy(center);
        rm.uniforms['uRadius']!.value = fb.radiusUnits;
        rm.uniforms['uSunAng']!.value = sunR / dSun;
        rm.uniforms['uTime']!.value = this.timeS;
      }
    }

    this.updateComets(byId, sunPos, cfg.kmPerUnit, int.sizeCss.h || 800);
    this.updateMoonOrbits(byId, immersive, model, cfg.kmPerUnit);
    this.updatePopulations(sunPos, cfg.kmPerUnit, jd, real);

    // 選取環：天體在畫面上已有可辨識大小時不再顯示（會遮擋天體）；沉浸／電影模式一律隱藏
    if (int.highlight?.visible) {
      const sel = model.selectedId ? byId.get(model.selectedId) : undefined;
      if (immersive || !sel) int.highlight.visible = false;
      else {
        const d = Math.hypot(sel.renderPosition.x, sel.renderPosition.y, sel.renderPosition.z) || 1;
        const px = (sel.radiusUnits / (d * Math.tan((int.camera.fov * DEG) / 2))) * ((int.sizeCss.h || 800) / 2);
        if (px > 9) int.highlight.visible = false;
      }
    }

    // 動態 near plane：依相機到最近天體表面的距離，貼近小天體（半徑可小到 2.4e-4 單位）時不被近平面裁切，自由飛行也適用
    let gap = Infinity;
    for (const b of model.bodies) gap = Math.min(gap, Math.hypot(b.renderPosition.x, b.renderPosition.y, b.renderPosition.z) - b.radiusUnits);
    if (Number.isFinite(gap)) {
      const near = Math.min(1e-3, Math.max(1e-8, gap * 0.5));
      if (Math.abs(int.camera.near - near) > near * 0.1) {
        int.camera.near = near;
        int.camera.updateProjectionMatrix();
      }
    }
  }

  /** 模擬時間（TDB 儒略日）：取自控制器的診斷欄位（同一幀）。 */
  private jd(): number {
    return (this.controller as unknown as { jdTdbNow: number }).jdTdbNow;
  }

  private updateComets(byId: Map<BodyId, FrameBody>, sunPos: THREE.Vector3, kmPerUnit: number, heightPx: number): void {
    const cam = this.controller.getInternals().camera;
    const jd = this.jd();
    for (const [id, fx] of this.comets) {
      const fb = byId.get(id);
      if (!fb) continue;
      const p = new THREE.Vector3(fb.renderPosition.x, fb.renderPosition.y, fb.renderPosition.z);
      const fromSun = p.clone().sub(sunPos);
      const rUnits = fromSun.length() || 1;
      const rAu = (rUnits * kmPerUnit) / AU_KM;
      fromSun.multiplyScalar(1 / rUnits);
      // 活動度：水冰昇華在約 3 AU 以內才顯著（示意：r⁻² 趨勢、約 4 AU 以外歸零）
      const act = Math.min(1.6, Math.pow(1 / Math.max(rAu, 0.3), 2) * smooth01((4.2 - rAu) / 1.6));
      let velDir = new THREE.Vector3(0, 0, 1);
      try {
        const v = this.provider.getState(id, jd).velocityKmS;
        if (v) velDir = icrfToThree(v).normalize();
      } catch {
        /* 取不到速度：塵埃尾退化為反太陽方向 */
      }
      const viewDir = p.clone().normalize();
      const auUnits = AU_KM / kmPerUnit;
      const place = (mesh: THREE.Mesh, dir: THREE.Vector3, lenUnits: number, widthFrac: number) => {
        const side = new THREE.Vector3().crossVectors(dir, viewDir);
        if (side.lengthSq() < 1e-8) side.set(0, 1, 0).cross(dir);
        side.normalize();
        const nrm = new THREE.Vector3().crossVectors(side, dir);
        mesh.matrix.makeBasis(side.multiplyScalar(lenUnits * widthFrac), dir.clone().multiplyScalar(lenUnits), nrm);
        mesh.matrix.setPosition(p);
        mesh.matrixWorldNeedsUpdate = true;
        mesh.visible = act > 0.003;
      };
      // 離子尾：反太陽方向（太陽風帶走離子）；塵埃尾：落後於軌道運動而偏向反速度方向（示意的單一方向，真實為彎曲的同步線／等時線）
      place(fx.ion, fromSun.clone(), Math.min(1.2, 0.55 * act) * auUnits, 0.5);
      const dustDir = fromSun.clone().multiplyScalar(0.82).addScaledVector(velDir, -0.42).normalize();
      place(fx.dust, dustDir, Math.min(0.7, 0.3 * act) * auUnits, 1.0);
      // 相機進入彗髮（真實半徑約 10⁵ km）後淡出彗髮與彗尾：加法混合的薄霧從內部看會把整個畫面洗白，
      // 也會露出彗尾平面與彗核相交的硬邊。保留 2% 作為「身在彗髮中」的薄霧。
      const dCam = p.length() || 1;
      const inside = 0.02 + 0.98 * smooth01((dCam / (2e5 / kmPerUnit) - 0.3) / 2);
      (fx.ion.material as THREE.ShaderMaterial).uniforms['uGain']!.value = Math.min(1.2, act) * 0.9 * inside;
      (fx.dust.material as THREE.ShaderMaterial).uniforms['uGain']!.value = Math.min(1.2, act) * 0.75 * inside;
      (fx.ion.material as THREE.ShaderMaterial).uniforms['uTime']!.value = this.timeS;
      (fx.dust.material as THREE.ShaderMaterial).uniforms['uTime']!.value = this.timeS;
      const d = p.length() || 1;
      const unitsPerPx = (d * 2 * Math.tan((cam.fov * DEG) / 2)) / heightPx;
      const comaUnits = Math.max((2e5 / kmPerUnit) * Math.min(1, act), unitsPerPx * 14 * Math.min(1, act * 3));
      fx.coma.position.copy(p);
      fx.coma.scale.setScalar(Math.max(comaUnits, 1e-9));
      (fx.coma.material as THREE.SpriteMaterial).opacity = Math.min(1, act * 1.5) * inside;
      fx.coma.visible = act > 0.003;
    }
  }

  private updateMoonOrbits(byId: Map<BodyId, FrameBody>, immersive: boolean, model: FrameModel, kmPerUnit: number): void {
    const show = this.settings.moonOrbits && !immersive && this.controller.getState().orbitsVisible;
    for (const [id, line] of this.moonOrbitLines) {
      const wb = findWorldBody(id);
      const fb = byId.get(id);
      const parent = wb ? byId.get(wb.elements.centerId) : undefined;
      // 只在「該天體或其母星」為焦點／選取時顯示，避免預設畫面佈滿線條
      const relevant = wb && [model.focusId, model.selectedId].some((x) => x === id || (x === wb.elements.centerId && x !== 'sun'));
      if (!show || !relevant || !wb || !fb || !parent) {
        line.visible = false;
        continue;
      }
      line.position.set(parent.renderPosition.x, parent.renderPosition.y, parent.renderPosition.z);
      if (wb.elements.centerId === 'sun') line.scale.setScalar(1 / kmPerUnit);
      else {
        // 衛星：以「目前的場景距離／目前的真實距離」為比例，真實尺度與展示尺度（衛星距離放大）都能對上衛星位置
        const dUnits = Math.hypot(fb.renderPosition.x - parent.renderPosition.x, fb.renderPosition.y - parent.renderPosition.y, fb.renderPosition.z - parent.renderPosition.z);
        const el = wb.elements;
        if (el.barycentric) {
          // 繞質心的衛星：橢圓的中心是質心，用同一比例把質心位移與橢圓一起放大
          const jd = this.jd();
          const c = orbitCenterOffset(wb, jd).positionKm;
          const s = dUnits / Math.max(1, length(add(c, keplerState(el, jd, wb.basis).positionKm)));
          const t = eclipticToThreeAxes(icrfToEcliptic(c));
          line.scale.setScalar(s);
          line.position.set(parent.renderPosition.x + t.x * s, parent.renderPosition.y + t.y * s, parent.renderPosition.z + t.z * s);
          line.visible = true;
          continue;
        }
        const dKm = Math.max(1, (el.semiMajorAxisKm * (1 - el.eccentricity * el.eccentricity)) / (1 + el.eccentricity * Math.cos(this.trueAnomaly(wb, fb, parent))));
        line.scale.setScalar(dUnits / dKm);
      }
      line.visible = true;
    }
  }

  /** 衛星目前的真近點角（由場景位置反推；只用於軌道線比例）。 */
  private trueAnomaly(wb: NonNullable<ReturnType<typeof findWorldBody>>, fb: FrameBody, parent: FrameBody): number {
    const rel = new THREE.Vector3(fb.renderPosition.x - parent.renderPosition.x, fb.renderPosition.y - parent.renderPosition.y, fb.renderPosition.z - parent.renderPosition.z).normalize();
    const p = icrfToThree(wb.basis.p);
    const q = icrfToThree(wb.basis.q);
    return Math.atan2(rel.dot(q), rel.dot(p));
  }

  private updatePopulations(sunPos: THREE.Vector3, kmPerUnit: number, jd: number, _real: boolean): void {
    const immersiveBoost = 1;
    for (const p of this.populations) {
      const show = this.settings.populations && (this.settings.beltMode === 'teaching' || p.kind !== 'statistical-main');
      p.points.visible = show && this.settings.beltMode === 'teaching';
      const u = p.mat.uniforms;
      u['uDays']!.value = jd - 2451545;
      u['uUnitsPerAu']!.value = AU_KM / kmPerUnit;
      (u['uSunPos']!.value as THREE.Vector3).copy(sunPos);
      u['uBoost']!.value = immersiveBoost;
    }
  }

  /** 驗證用：某天體目前使用的外觀層級與設定說明。 */
  describe(id: BodyId): { tier: string; note: string } | null {
    const u = this.upgraded.get(id);
    return u ? { tier: u.style.tier, note: u.style.note } : null;
  }
}
