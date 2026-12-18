/**
 * 小天體族群的統計生成（Batch G3/G4；純資料，不依賴 three）。
 * **這些點不是真實目錄天體**：軌道要素依已發表的分布特徵以固定種子抽樣，用於呈現族群的空間結構。
 * 真實天體（穀神星、灶神星、智神星、愛神星…）來自 worldCatalog（JPL 要素），兩者在 UI 中分開標示。
 *
 * 依據（分布特徵，非逐顆資料）：
 * - 主帶 2.06–3.28 AU；Kirkwood 空隙位於與木星的 4:1、3:1、5:2、7:3、2:1 平均運動共振
 *   （a ≈ 2.06、2.50、2.82、2.96、3.28 AU；Murray & Dermott 1999 §9；空隙位置由 a = a_J·(q/p)^(2/3) 計算）。
 * - 離心率、傾角近似 Rayleigh 分布（主帶 ⟨e⟩≈0.15、⟨i⟩≈8°；量級取自 JPL SBDB 主帶統計）。
 * - 特洛伊群：與木星 1:1 共振，分布在 L4／L5（領先／落後 60°）附近；以木星的平均運動共轉（不模擬蝌蚪形天平動）。
 * - 古柏帶：冥族小天體（3:2，a≈39.4 AU）、古典帶 42–48 AU、離散盤（q≈33–38 AU、a 50–120 AU）為概念分布。
 */
export interface BeltPopulation {
  readonly id: string;
  readonly label: string;
  readonly kind: 'statistical-main' | 'statistical-trojan' | 'concept-kuiper';
  readonly count: number;
  /** 每點：a（AU）、e、i（rad）、Ω（rad）。 */
  readonly orbit: Float32Array;
  /** 每點：ω（rad）、M0（rad，J2000）、大小係數。 */
  readonly phase: Float32Array;
  readonly color: readonly [number, number, number];
  readonly opacity: number;
  /** 特洛伊群：固定以木星的平均運動共轉（rad/day）。 */
  readonly fixedMeanMotionRadPerDay?: number;
}

/** 木星半長軸（AU）：JPL「Approximate Positions of the Planets」Table 1（J2000）。 */
export const JUPITER_A_AU = 5.20288700;
const GAUSS_K = 0.01720209895;
const TWO_PI = Math.PI * 2;

/** p:q 平均運動共振（小天體繞 p 圈、木星繞 q 圈）的半長軸。 */
export function resonanceAu(p: number, q: number): number {
  return JUPITER_A_AU * Math.pow(q / p, 2 / 3);
}

/** Kirkwood 空隙：共振半長軸與半寬（AU；寬度為視覺化用的近似）。 */
export const KIRKWOOD_GAPS: ReadonlyArray<{ readonly name: string; readonly aAu: number; readonly halfWidthAu: number }> = [
  { name: '4:1', aAu: resonanceAu(4, 1), halfWidthAu: 0.02 },
  { name: '3:1', aAu: resonanceAu(3, 1), halfWidthAu: 0.022 },
  { name: '5:2', aAu: resonanceAu(5, 2), halfWidthAu: 0.016 },
  { name: '7:3', aAu: resonanceAu(7, 3), halfWidthAu: 0.014 },
  { name: '2:1', aAu: resonanceAu(2, 1), halfWidthAu: 0.035 },
];

export function inKirkwoodGap(aAu: number): boolean {
  return KIRKWOOD_GAPS.some((g) => Math.abs(aAu - g.aAu) < g.halfWidthAu);
}

function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}
const rayleigh = (r: () => number, sigma: number) => sigma * Math.sqrt(-2 * Math.log(1 - r() * 0.999999));
const gauss = (r: () => number) => Math.sqrt(-2 * Math.log(1 - r() * 0.999999)) * Math.cos(TWO_PI * r());

function fill(count: number, gen: (i: number) => [number, number, number, number, number, number, number]): { orbit: Float32Array; phase: Float32Array } {
  const orbit = new Float32Array(count * 4);
  const phase = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const [a, e, inc, node, peri, m0, size] = gen(i);
    orbit.set([a, e, inc, node], i * 4);
    phase.set([peri, m0, size], i * 3);
  }
  return { orbit, phase };
}

export function makeMainBelt(count: number, seed = 20261218): BeltPopulation {
  const r = rng(seed);
  const data = fill(count, () => {
    let a = 0;
    for (;;) {
      // 三個密度峰（內、中、外主帶）的混合
      const pick = r();
      a = pick < 0.3 ? 2.15 + r() * 0.33 : pick < 0.72 ? 2.52 + r() * 0.3 : 2.84 + r() * 0.42;
      if (!inKirkwoodGap(a)) break;
    }
    const e = Math.min(0.33, rayleigh(r, 0.1));
    const inc = Math.min(0.5, rayleigh(r, 0.11));
    return [a, e, inc, r() * TWO_PI, r() * TWO_PI, r() * TWO_PI, 0.6 + r() * r() * 1.6];
  });
  return { id: 'main-belt', label: '主小行星帶（統計生成）', kind: 'statistical-main', count, ...data, color: [0.72, 0.66, 0.58], opacity: 0.7 };
}

export function makeTrojans(count: number, jupiterLonJ2000Rad: number, seed = 5202): BeltPopulation {
  const r = rng(seed);
  const data = fill(count, (i) => {
    const lead = i % 5 < 3 ? 1 : -1; // L4 群較 L5 群多（觀測到的數量不對稱約 1.4–1.6:1）
    const a = JUPITER_A_AU + gauss(r) * 0.04;
    const e = Math.min(0.18, rayleigh(r, 0.05));
    const inc = Math.min(0.6, rayleigh(r, 0.17));
    const node = r() * TWO_PI;
    const peri = r() * TWO_PI;
    const lon = jupiterLonJ2000Rad + lead * (Math.PI / 3) + gauss(r) * 0.2;
    return [a, e, inc, node, peri, lon - node - peri, 0.6 + r() * 1.2];
  });
  return { id: 'jupiter-trojans', label: '木星特洛伊群 L4／L5（統計生成）', kind: 'statistical-trojan', count, ...data, color: [0.6, 0.5, 0.42], opacity: 0.65, fixedMeanMotionRadPerDay: GAUSS_K / Math.pow(JUPITER_A_AU, 1.5) };
}

export function makeKuiper(count: number, seed = 39448): BeltPopulation {
  const r = rng(seed);
  const data = fill(count, () => {
    const pick = r();
    let a: number;
    let e: number;
    let inc: number;
    if (pick < 0.25) {
      a = 39.4 + gauss(r) * 0.15; // 冥族小天體（3:2）
      e = 0.1 + r() * 0.2;
      inc = rayleigh(r, 0.17);
    } else if (pick < 0.8) {
      a = 42 + r() * 6; // 古典帶
      e = Math.min(0.15, rayleigh(r, 0.05));
      inc = rayleigh(r, 0.07);
    } else {
      a = 50 + r() * r() * 70; // 離散盤
      const q = 33 + r() * 5;
      e = Math.max(0, 1 - q / a);
      inc = rayleigh(r, 0.3);
    }
    return [a, e, Math.min(inc, 0.9), r() * TWO_PI, r() * TWO_PI, r() * TWO_PI, 0.6 + r() * 1.3];
  });
  return { id: 'kuiper-belt', label: '古柏帶與離散盤（概念分布）', kind: 'concept-kuiper', count, ...data, color: [0.55, 0.65, 0.8], opacity: 0.55 };
}

/** `density`：點數倍率（低階畫質用較少的點）。 */
export function makeBeltPopulations(jupiterLonJ2000Rad: number, density = 1): BeltPopulation[] {
  const n = (x: number) => Math.max(200, Math.round(x * density));
  return [makeMainBelt(n(14000)), makeTrojans(n(2400), jupiterLonJ2000Rad), makeKuiper(n(5000))];
}
