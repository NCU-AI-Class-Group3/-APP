/**
 * 各天體的外觀設定（Batch F/G；純資料，不依賴 three）。
 * `tier`：textured＝以實測影像為底的貼圖（Solar System Scope，CC BY 4.0）；procedural＝程序化示意（非真實地表）。
 * 自轉軸：IAU WGCCRE 2015 報告（Archinal et al. 2018, Celest. Mech. Dyn. Astron. 130:22）的 α0、δ0（J2000，取至小數 2–3 位，
 * 未含歲差項；人工輸入、未以腳本核對——僅供視覺化）。未列出的天體以軌道面法向量代替（示意）。
 */
export type VisualTier = 'textured' | 'procedural';

export interface AtmosphereStyle {
  readonly top: number; // 大氣頂（半徑倍數；視覺放大）
  readonly rayleigh: readonly [number, number, number];
  readonly sunset: readonly [number, number, number];
  readonly density: number;
}

export interface RingStyle {
  readonly inner: number;
  readonly outer: number;
  readonly strength: number;
  readonly map?: string;
  readonly procSeed?: number;
}

export interface BodyStyle {
  readonly kind: 'rocky' | 'earth' | 'gas' | 'proc';
  readonly tier: VisualTier;
  readonly map?: string;
  readonly poleRaDecDeg?: readonly [number, number];
  readonly atmosphere?: AtmosphereStyle;
  readonly ring?: RingStyle;
  /** rocky */
  readonly bump?: number;
  readonly detail?: number;
  readonly haze?: readonly [number, number, number];
  readonly regolith?: number;
  /** gas */
  readonly flow?: number;
  readonly bands?: number;
  readonly turb?: number;
  readonly hex?: number;
  readonly storm?: number;
  readonly tint?: readonly [number, number, number];
  /** proc */
  readonly colA?: readonly [number, number, number];
  readonly colB?: readonly [number, number, number];
  readonly colC?: readonly [number, number, number];
  readonly feat?: readonly [number, number, number, number];
  readonly feat2?: readonly [number, number, number, number];
  readonly lumpy?: number;
  /** 說明（顯示於天體資訊與品質矩陣）。 */
  readonly note: string;
}

const T = 'textures/';

export const BODY_STYLES: Readonly<Record<string, BodyStyle>> = {
  mercury: { kind: 'rocky', tier: 'textured', map: `${T}mercury.jpg`, poleRaDecDeg: [281.01, 61.42], bump: 0.012, detail: 1, regolith: 1, note: 'MESSENGER 影像為底的貼圖＋近距程序化坑洞（示意）；無大氣。' },
  venus: { kind: 'gas', tier: 'textured', map: `${T}venus_atmosphere.jpg`, poleRaDecDeg: [272.76, 67.16], flow: 0.03, bands: 3, turb: 0.012, storm: 0, tint: [1.0, 0.9, 0.6], atmosphere: { top: 1.03, rayleigh: [1.0, 0.88, 0.6], sunset: [1.0, 0.6, 0.3], density: 0.9 }, note: '雲頂外觀貼圖＋超旋轉流動（示意）；可切換雷達地表教學視覺化。' },
  earth: { kind: 'earth', tier: 'textured', map: `${T}earth_day.jpg`, poleRaDecDeg: [0, 90], atmosphere: { top: 1.025, rayleigh: [0.32, 0.56, 1.0], sunset: [1.0, 0.45, 0.2], density: 1.25 }, note: 'Blue Marble 系列為底的日／夜／雲貼圖；雲流動、極光橢圓為示意；大氣為解析近似、高度經視覺放大。' },
  moon: { kind: 'rocky', tier: 'textured', map: `${T}moon.jpg`, poleRaDecDeg: [269.99, 66.54], bump: 0.014, detail: 1, regolith: 1, note: 'LRO 影像為底的貼圖＋近距程序化坑洞（示意）；潮汐鎖定朝向地球。' },
  mars: { kind: 'rocky', tier: 'textured', map: `${T}mars.jpg`, poleRaDecDeg: [317.68, 52.89], bump: 0.012, detail: 0.7, regolith: 0.35, haze: [0.85, 0.5, 0.3], atmosphere: { top: 1.018, rayleigh: [0.85, 0.55, 0.35], sunset: [0.35, 0.5, 0.9], density: 0.35 }, note: 'Viking 影像為底的貼圖（含極冠、峽谷、火山）；稀薄大氣與沙塵色為示意。' },
  jupiter: { kind: 'gas', tier: 'textured', map: `${T}jupiter.jpg`, poleRaDecDeg: [268.06, 64.5], flow: 0.05, bands: 15, turb: 0.01, tint: [0.9, 0.75, 0.55], atmosphere: { top: 1.012, rayleigh: [0.8, 0.7, 0.55], sunset: [0.9, 0.6, 0.35], density: 0.35 }, note: 'Cassini／Hubble 影像為底的貼圖；帶狀噴流剪切為示意風速。' },
  saturn: { kind: 'gas', tier: 'textured', map: `${T}saturn.jpg`, poleRaDecDeg: [40.59, 83.54], flow: 0.04, bands: 11, turb: 0.006, hex: 1, tint: [0.95, 0.85, 0.6], atmosphere: { top: 1.012, rayleigh: [0.9, 0.8, 0.6], sunset: [0.9, 0.6, 0.35], density: 0.3 }, ring: { inner: 1.239, outer: 2.327, strength: 1, map: `${T}saturn_ring.png` }, note: 'Cassini 影像為底的貼圖；環的徑向結構取自貼圖，環影與行星影為幾何計算；北極六角形為程序化示意。' },
  uranus: { kind: 'gas', tier: 'textured', map: `${T}uranus.jpg`, poleRaDecDeg: [257.31, -15.18], flow: 0.01, bands: 5, turb: 0.003, tint: [0.6, 0.9, 0.95], atmosphere: { top: 1.015, rayleigh: [0.55, 0.9, 0.95], sunset: [0.6, 0.8, 0.8], density: 0.4 }, ring: { inner: 1.64, outer: 2.0, strength: 0.5, procSeed: 3 }, note: '貼圖為底的淡青色大氣；自轉軸依 IAU 方向（約 98° 傾角）；細環位置為程序化示意。' },
  neptune: { kind: 'gas', tier: 'textured', map: `${T}neptune.jpg`, poleRaDecDeg: [299.36, 43.46], flow: 0.03, bands: 7, turb: 0.008, storm: 0.6, tint: [0.4, 0.55, 1.0], atmosphere: { top: 1.015, rayleigh: [0.35, 0.5, 1.0], sunset: [0.5, 0.6, 0.9], density: 0.45 }, ring: { inner: 1.69, outer: 2.54, strength: 0.3, procSeed: 8 }, note: 'Voyager 2 影像為底的貼圖（色彩較飽和；Irwin et al. 2024 指出真實色較接近天王星的淡藍綠）；暗斑與環為示意。' },

  io: { kind: 'proc', tier: 'procedural', colA: [0.93, 0.82, 0.32], colB: [0.72, 0.42, 0.14], colC: [0.96, 0.93, 0.8], feat: [0.05, 0, 1, 0], feat2: [0, 0, 1, 1], note: '程序化示意：硫質黃橙地表、火山沉積環與發光熱點。' },
  europa: { kind: 'proc', tier: 'procedural', colA: [0.9, 0.87, 0.8], colB: [0.78, 0.72, 0.62], colC: [0.5, 0.28, 0.18], feat: [0.05, 1, 0, 0], feat2: [0, 0, 0, 1], note: '程序化示意：明亮冰殼與紅褐色線狀裂紋。' },
  ganymede: { kind: 'proc', tier: 'procedural', colA: [0.42, 0.37, 0.33], colB: [0.68, 0.64, 0.6], colC: [0.82, 0.8, 0.78], feat: [0.5, 0.55, 0, 0], feat2: [0.35, 0, 0, 1], note: '程序化示意：暗區／亮區與溝槽地形。' },
  callisto: { kind: 'proc', tier: 'procedural', colA: [0.26, 0.22, 0.19], colB: [0.36, 0.31, 0.27], colC: [0.8, 0.78, 0.74], feat: [1.3, 0, 0, 0], feat2: [0, 0, 0, 1.4], note: '程序化示意：暗色、遍布撞擊坑的古老地表。' },
  titan: { kind: 'proc', tier: 'procedural', colA: [0.78, 0.52, 0.2], colB: [0.7, 0.45, 0.16], colC: [0.5, 0.3, 0.1], feat: [0, 0, 0, 0], feat2: [0, 0, 0, 0.6], haze: [0.9, 0.6, 0.25], atmosphere: { top: 1.14, rayleigh: [0.95, 0.6, 0.22], sunset: [0.45, 0.5, 0.9], density: 2.2 }, note: '程序化示意：濃密橙色霧霾遮蔽地表；大氣殼層高度為視覺放大。' },
  enceladus: { kind: 'proc', tier: 'procedural', colA: [0.96, 0.97, 1.0], colB: [0.86, 0.9, 0.96], colC: [0.45, 0.7, 0.95], feat: [0.25, 0.5, 0, 0], feat2: [0, 0, 0, 1], note: '程序化示意：高反照率冰面與藍色裂縫；南極噴流為示意。' },
  mimas: { kind: 'proc', tier: 'procedural', colA: [0.6, 0.6, 0.6], colB: [0.72, 0.72, 0.72], colC: [0.5, 0.5, 0.5], feat: [1.4, 0, 0, 0], feat2: [0, 0, 0, 0.8], note: '程序化示意：撞擊坑密布的冰質地表。' },
  tethys: { kind: 'proc', tier: 'procedural', colA: [0.8, 0.8, 0.8], colB: [0.9, 0.9, 0.9], colC: [0.6, 0.6, 0.6], feat: [1.0, 0.1, 0, 0], feat2: [0, 0, 0, 1], note: '程序化示意。' },
  dione: { kind: 'proc', tier: 'procedural', colA: [0.7, 0.7, 0.7], colB: [0.85, 0.85, 0.85], colC: [0.95, 0.95, 0.95], feat: [0.9, 0.3, 0, 0], feat2: [0, 0, 0, 1], note: '程序化示意：撞擊坑與明亮冰崖條紋。' },
  rhea: { kind: 'proc', tier: 'procedural', colA: [0.68, 0.68, 0.66], colB: [0.82, 0.82, 0.8], colC: [0.9, 0.9, 0.9], feat: [1.2, 0.1, 0, 0], feat2: [0, 0, 0, 1], note: '程序化示意。' },
  iapetus: { kind: 'proc', tier: 'procedural', colA: [0.85, 0.83, 0.78], colB: [0.75, 0.72, 0.66], colC: [0.12, 0.09, 0.07], feat: [1.0, 0, 0, 0.92], feat2: [0, 0, 0, 1], note: '程序化示意：前導半球暗、後隨半球亮的雙色外觀。' },
  miranda: { kind: 'proc', tier: 'procedural', colA: [0.55, 0.55, 0.57], colB: [0.75, 0.75, 0.76], colC: [0.9, 0.9, 0.9], feat: [0.7, 0.8, 0, 0], feat2: [0, 0, 0, 0.8], note: '程序化示意：破碎的溝槽地形。' },
  ariel: { kind: 'proc', tier: 'procedural', colA: [0.6, 0.6, 0.6], colB: [0.75, 0.75, 0.75], colC: [0.85, 0.85, 0.85], feat: [0.7, 0.45, 0, 0], feat2: [0, 0, 0, 1], note: '程序化示意。' },
  umbriel: { kind: 'proc', tier: 'procedural', colA: [0.3, 0.3, 0.31], colB: [0.4, 0.4, 0.41], colC: [0.7, 0.7, 0.7], feat: [1.1, 0, 0, 0], feat2: [0, 0, 0, 1], note: '程序化示意：暗色地表。' },
  titania: { kind: 'proc', tier: 'procedural', colA: [0.55, 0.52, 0.5], colB: [0.7, 0.67, 0.64], colC: [0.8, 0.8, 0.8], feat: [0.9, 0.35, 0, 0], feat2: [0, 0, 0, 1], note: '程序化示意。' },
  oberon: { kind: 'proc', tier: 'procedural', colA: [0.45, 0.4, 0.38], colB: [0.6, 0.55, 0.52], colC: [0.8, 0.8, 0.8], feat: [1.2, 0, 0, 0], feat2: [0, 0, 0, 1], note: '程序化示意。' },
  triton: { kind: 'proc', tier: 'procedural', colA: [0.72, 0.7, 0.68], colB: [0.62, 0.66, 0.68], colC: [0.95, 0.8, 0.76], feat: [0.3, 0.3, 0, 0], feat2: [-0.9, 0, 0, 1.6], note: '程序化示意：粉紅色南極冰冠與哈密瓜皮地形（示意）。' },
  nereid: { kind: 'proc', tier: 'procedural', colA: [0.5, 0.5, 0.5], colB: [0.6, 0.6, 0.6], colC: [0.5, 0.5, 0.5], feat: [1.0, 0, 0, 0], feat2: [0, 0, 0, 1], lumpy: 0.12, note: '程序化示意；形狀未知。' },
  proteus: { kind: 'proc', tier: 'procedural', colA: [0.35, 0.35, 0.35], colB: [0.45, 0.45, 0.45], colC: [0.5, 0.5, 0.5], feat: [1.1, 0, 0, 0], feat2: [0, 0, 0, 1], lumpy: 0.1, note: '程序化示意：不規則外形。' },
  phobos: { kind: 'proc', tier: 'procedural', colA: [0.36, 0.32, 0.29], colB: [0.46, 0.42, 0.38], colC: [0.3, 0.27, 0.25], feat: [1.3, 0.35, 0, 0], feat2: [0, 0, 0, 0.8], lumpy: 0.16, note: '程序化示意：三軸半徑取自 JPL；坑洞與溝槽為示意。' },
  deimos: { kind: 'proc', tier: 'procedural', colA: [0.42, 0.38, 0.34], colB: [0.5, 0.46, 0.42], colC: [0.4, 0.36, 0.33], feat: [0.6, 0, 0, 0], feat2: [0, 0, 0, 0.8], lumpy: 0.14, note: '程序化示意：三軸半徑取自 JPL。' },
  pluto: { kind: 'proc', tier: 'procedural', poleRaDecDeg: [132.99, -6.16], colA: [0.62, 0.44, 0.32], colB: [0.8, 0.68, 0.55], colC: [0.35, 0.2, 0.15], feat: [0.5, 0.15, 0, 0], feat2: [0, 1, 0, 1], atmosphere: { top: 1.04, rayleigh: [0.4, 0.55, 0.9], sunset: [0.4, 0.5, 0.8], density: 0.25 }, note: '程序化示意：紅褐地表與明亮氮冰盆地（位置示意）。' },
  charon: { kind: 'proc', tier: 'procedural', colA: [0.5, 0.49, 0.48], colB: [0.62, 0.61, 0.6], colC: [0.4, 0.25, 0.2], feat: [0.8, 0.3, 0, 0], feat2: [0.7, 0, 0, 1], note: '程序化示意：灰色地表與暗紅色北極區。' },
  ceres: { kind: 'proc', tier: 'procedural', colA: [0.3, 0.3, 0.3], colB: [0.38, 0.37, 0.36], colC: [0.8, 0.8, 0.8], feat: [1.3, 0, 0, 0], feat2: [0, 0, 0, 1], note: '程序化示意。' },
  vesta: { kind: 'proc', tier: 'procedural', colA: [0.5, 0.48, 0.45], colB: [0.62, 0.6, 0.56], colC: [0.7, 0.7, 0.7], feat: [1.2, 0.25, 0, 0], feat2: [0, 0, 0, 1], lumpy: 0.07, note: '程序化示意。' },
  pallas: { kind: 'proc', tier: 'procedural', colA: [0.4, 0.4, 0.42], colB: [0.5, 0.5, 0.52], colC: [0.6, 0.6, 0.6], feat: [1.1, 0, 0, 0], feat2: [0, 0, 0, 1], lumpy: 0.08, note: '程序化示意。' },
  eris: { kind: 'proc', tier: 'procedural', colA: [0.85, 0.85, 0.85], colB: [0.92, 0.92, 0.9], colC: [0.8, 0.8, 0.8], feat: [0.2, 0, 0, 0], feat2: [0, 0, 0, 1], note: '程序化示意；JPL 未提供半徑，尺寸為示意值。' },
  haumea: { kind: 'proc', tier: 'procedural', colA: [0.85, 0.85, 0.86], colB: [0.92, 0.92, 0.92], colC: [0.7, 0.4, 0.35], feat: [0.2, 0, 0, 0], feat2: [0, 0, 0, 1], note: '程序化示意；JPL 未提供半徑，尺寸為示意值（真實外形為拉長的橢球，未建模）。' },
  makemake: { kind: 'proc', tier: 'procedural', colA: [0.75, 0.6, 0.5], colB: [0.85, 0.72, 0.62], colC: [0.6, 0.4, 0.3], feat: [0.2, 0, 0, 0], feat2: [0, 0, 0, 1], note: '程序化示意；JPL 未提供半徑，尺寸為示意值。' },
  eros: { kind: 'proc', tier: 'procedural', colA: [0.5, 0.42, 0.34], colB: [0.6, 0.52, 0.44], colC: [0.5, 0.45, 0.4], feat: [1.0, 0, 0, 0], feat2: [0, 0, 0, 0.7], lumpy: 0.3, note: '程序化示意：拉長的不規則外形（非 NEAR 形狀模型）。' },
  bennu: { kind: 'proc', tier: 'procedural', colA: [0.14, 0.14, 0.15], colB: [0.2, 0.2, 0.21], colC: [0.3, 0.3, 0.3], feat: [0.5, 0, 0, 0], feat2: [0, 0, 0, 2.5], lumpy: 0.1, note: '程序化示意：暗色碎石堆（非 OSIRIS-REx 形狀模型）。' },
  ryugu: { kind: 'proc', tier: 'procedural', colA: [0.13, 0.13, 0.13], colB: [0.19, 0.19, 0.19], colC: [0.3, 0.3, 0.3], feat: [0.5, 0, 0, 0], feat2: [0, 0, 0, 2.5], lumpy: 0.1, note: '程序化示意：暗色碎石堆（非 Hayabusa2 形狀模型）。' },
};

/** 沒有專屬設定的天體（小衛星、彗核）：暗色不規則岩體（示意）。 */
export const DEFAULT_SMALL_BODY: BodyStyle = { kind: 'proc', tier: 'procedural', colA: [0.3, 0.29, 0.28], colB: [0.4, 0.39, 0.37], colC: [0.5, 0.5, 0.5], feat: [1.0, 0, 0, 0], feat2: [0, 0, 0, 0.8], lumpy: 0.2, note: '程序化示意：不規則小天體。' };
export const COMET_NUCLEUS: BodyStyle = { kind: 'proc', tier: 'procedural', colA: [0.1, 0.1, 0.1], colB: [0.16, 0.15, 0.14], colC: [0.3, 0.3, 0.3], feat: [0.7, 0, 0, 0], feat2: [0, 0, 0, 0.9], lumpy: 0.32, note: '程序化示意：暗色不規則彗核（非探測器形狀模型）。' };
