/**
 * 畫質檔位與動態解析度（SpaceLab P1A）。純 TypeScript、無 Three.js，可單元測試。
 * 設計依據：docs/spacelab/TECHNICAL_DESIGN.md §5、§7.3。數值為**視覺預設**，不是科學資料。
 */
export type QualityLevel = 'low' | 'medium' | 'high' | 'ultra';
export const QUALITY_LEVELS: readonly QualityLevel[] = ['low', 'medium', 'high', 'ultra'];

export interface QualityPreset {
  /** 幀時間預算（ms，P95）：與 ROADMAP §3.5 的 A2／A3 一致（Medium／Low 為 P0 建議值）。 */
  readonly budgetMs: number;
  /** 起始渲染比例（相對 drawing buffer）。 */
  readonly baseRenderScale: number;
  /** 後處理（HDR＋Bloom＋色調映射）；Low 關閉並改用 shader 內建的軟裁切。 */
  readonly post: boolean;
  readonly bloomStrength: number;
  readonly bloomRadius: number;
  readonly bloomThreshold: number;
  /** 太陽表面：Worley 細胞層數（0＝僅 fBm）、fBm octave。 */
  readonly cellLayers: 0 | 1 | 2 | 3;
  readonly fbmOctaves: number;
  /** 舊加法光暈精靈的不透明度（有 Bloom 時降低以免重複發光）。 */
  readonly glowOpacity: number;
  /** 太陽大氣（P1C：色球、日冕、日冕環、日珥）；null＝關閉（Low 改用光暈精靈）。 */
  readonly atmosphere: AtmospherePreset | null;
}

/** 太陽大氣 ray march 的成本旋鈕（視覺預設，非科學資料）。 */
export interface AtmospherePreset {
  /** 大氣 RT 相對主 HDR RT 的解析度比例（0.5＝半解析度）。 */
  readonly resolutionScale: number;
  /** 日冕步數（每像素）。 */
  readonly steps: number;
  /** 每條日冕環／日珥包圍區間的步數。 */
  readonly arcSteps: number;
  /** 日冕細絲層數（1–3）。 */
  readonly octaves: 1 | 2 | 3;
}

export const QUALITY_PRESETS: Readonly<Record<QualityLevel, QualityPreset>> = {
  low: { budgetMs: 10, baseRenderScale: 0.75, post: false, bloomStrength: 0, bloomRadius: 0, bloomThreshold: 1, cellLayers: 0, fbmOctaves: 3, glowOpacity: 1, atmosphere: null },
  medium: { budgetMs: 10, baseRenderScale: 1, post: true, bloomStrength: 0.55, bloomRadius: 0.5, bloomThreshold: 1.0, cellLayers: 1, fbmOctaves: 4, glowOpacity: 0, atmosphere: { resolutionScale: 0.5, steps: 16, arcSteps: 20, octaves: 1 } },
  high: { budgetMs: 14, baseRenderScale: 1, post: true, bloomStrength: 0.7, bloomRadius: 0.65, bloomThreshold: 1.0, cellLayers: 3, fbmOctaves: 5, glowOpacity: 0, atmosphere: { resolutionScale: 0.5, steps: 28, arcSteps: 32, octaves: 2 } },
  ultra: { budgetMs: 28, baseRenderScale: 1, post: true, bloomStrength: 0.8, bloomRadius: 0.75, bloomThreshold: 0.95, cellLayers: 3, fbmOctaves: 7, glowOpacity: 0, atmosphere: { resolutionScale: 0.75, steps: 40, arcSteps: 48, octaves: 3 } },
};

export function isQualityLevel(v: unknown): v is QualityLevel {
  return typeof v === 'string' && (QUALITY_LEVELS as readonly string[]).includes(v);
}

/** WebGL renderer 字串是否像內顯（雙 GPU 筆電預設可能跑在內顯，見 PERFORMANCE_BASELINE §1）。 */
export function looksLikeIntegratedGpu(rendererString: string): boolean {
  const s = rendererString.toLowerCase();
  if (/nvidia|geforce|rtx|gtx|quadro/.test(s)) return false;
  if (/radeon rx|radeon pro|arc a\d|arc b\d/.test(s)) return false;
  return /intel|uhd|iris|radeon\(tm\)|radeon \d{3}m|radeon graphics|vega|swiftshader|llvmpipe|basic render/.test(s);
}

/** WebGL renderer 字串是否為軟體渲染（沒有 GPU：SwiftShader、llvmpipe、Microsoft Basic Render）。 */
export function looksLikeSoftwareRenderer(rendererString: string): boolean {
  return /swiftshader|llvmpipe|software|basic render/i.test(rendererString);
}

/**
 * 動態解析度的起始階。
 * 軟體渲染一開始就用最低階（0.5）：這種環境每一幀都超過 250 ms，而調節器把超過 250 ms 的幀
 * 視為分頁隱藏而忽略（無法與背景節流區分），所以永遠不會自己降階——實測 SwiftShader 下
 * 主場景幀間隔 290 ms（比例 1）→ 90 ms（0.5），太陽風實驗約 3 s → 0.45 s。
 */
export function governorStartStep(baseRenderScale: number, softwareRenderer: boolean): number {
  if (softwareRenderer) return RENDER_SCALE_STEPS.length - 1;
  return baseRenderScale < 1 ? 2 : 0;
}

/** 降階門檻的下限：60 Hz 螢幕上健康的幀（16.7 ms）不得被誤判為過載。 */
export const VSYNC_60_FLOOR_MS = 18;

export const RENDER_SCALE_STEPS = [1, 0.85, 0.7, 0.6, 0.5] as const;

export interface GovernorOptions {
  readonly windowFrames?: number;
  readonly downCooldownS?: number;
  readonly upHeadroom?: number;
  readonly upStableS?: number;
  readonly upCooldownS?: number;
  readonly maxChangesPerMinute?: number;
  /** 頁面持續可見時，連續多少幀超過 250 ms 就直接降到最低階（R-05）。 */
  readonly slowFramesToFloor?: number;
}

/**
 * 動態解析度狀態機（TECHNICAL_DESIGN §7.3）。離散階、降階與升階門檻不同（滯後）、冷卻、每分鐘最多調整次數。
 * 以 rAF 幀間隔為輸入（幀間隔被垂直同步量化）。降階條件：P95 同時超過「預算」與 18 ms（60 Hz 健康幀不誤判）。
 * 因此在 60 Hz 螢幕上不會自動升階（P95≈16.7 ms 高於升階門檻），屬保守設計；無 GPU 計時器，這不是 GPU 實測。
 */
export class ResolutionGovernor {
  private readonly o: Required<GovernorOptions>;
  private readonly frames: number[] = [];
  private stepIndex = 0;
  private lastChangeS = Number.NEGATIVE_INFINITY;
  private lowSinceS: number | null = null;
  private readonly changes: number[] = [];
  private lockedFlag = false;
  private slowRun = 0;

  constructor(private budgetMs: number, opts: GovernorOptions = {}, startStep = 0) {
    this.o = { windowFrames: 30, downCooldownS: 3, upHeadroom: 0.7, upStableS: 10, upCooldownS: 30, maxChangesPerMinute: 2, slowFramesToFloor: 8, ...opts };
    this.stepIndex = Math.min(RENDER_SCALE_STEPS.length - 1, Math.max(0, startStep));
  }

  get scale(): number {
    return RENDER_SCALE_STEPS[this.stepIndex] ?? 1;
  }
  get locked(): boolean {
    return this.lockedFlag;
  }
  setBudget(budgetMs: number): void {
    this.budgetMs = budgetMs;
    this.reset();
  }
  reset(): void {
    this.frames.length = 0;
    this.lowSinceS = null;
    this.lockedFlag = false;
    this.slowRun = 0;
  }

  private static p95(a: readonly number[]): number {
    const s = [...a].sort((x, y) => x - y);
    return s[Math.min(s.length - 1, Math.floor(0.95 * s.length))] ?? 0;
  }

  /**
   * 送入一幀（毫秒）；回傳新的 renderScale（有變更時）或 null。
   * 超過 250 ms 的長幀：呼叫端無法保證頁面在這一幀期間持續可見時（pageVisible＝false，預設）一律忽略，
   * 因為分頁隱藏／背景節流也會造成長幀。頁面確定持續可見時，連續 slowFramesToFloor 幀都超過 250 ms
   * 代表 GPU 真的跟不上（低於 4 fps），直接降到最低階——逐階降太慢（每階要先湊滿一個視窗，
   * 而且每分鐘只允許調整兩次）。這是單向的一次性動作，不受冷卻與震盪鎖定限制。
   */
  push(frameMs: number, nowS: number, pageVisible = false): number | null {
    if (!(frameMs > 0)) return null;
    if (frameMs > 250) {
      if (!pageVisible) {
        this.slowRun = 0;
        return null;
      }
      this.slowRun += 1;
      const floor = RENDER_SCALE_STEPS.length - 1;
      if (this.slowRun < this.o.slowFramesToFloor || this.stepIndex >= floor) return null;
      this.stepIndex = floor;
      this.slowRun = 0;
      this.lastChangeS = nowS;
      this.lowSinceS = null;
      this.changes.push(nowS);
      this.frames.length = 0;
      return this.scale;
    }
    this.slowRun = 0;
    this.frames.push(frameMs);
    if (this.frames.length > this.o.windowFrames) this.frames.shift();
    if (this.frames.length < this.o.windowFrames || this.lockedFlag) return null;

    const p95 = ResolutionGovernor.p95(this.frames);
    const overBudget = p95 > Math.max(this.budgetMs, VSYNC_60_FLOOR_MS);

    while (this.changes.length && nowS - (this.changes[0] ?? 0) > 60) this.changes.shift();

    if (overBudget) {
      this.lowSinceS = null;
      if (nowS - this.lastChangeS >= this.o.downCooldownS && this.stepIndex < RENDER_SCALE_STEPS.length - 1) return this.change(nowS, +1);
      return null;
    }
    if (p95 < this.o.upHeadroom * this.budgetMs && this.stepIndex > 0) {
      this.lowSinceS ??= nowS;
      if (nowS - this.lowSinceS >= this.o.upStableS && nowS - this.lastChangeS >= this.o.upCooldownS) return this.change(nowS, -1);
    } else {
      this.lowSinceS = null;
    }
    return null;
  }

  private change(nowS: number, delta: 1 | -1): number | null {
    if (this.changes.length >= this.o.maxChangesPerMinute) {
      this.lockedFlag = true; // 震盪保護：1 分鐘內調整過多 → 鎖定當前階
      return null;
    }
    this.stepIndex += delta;
    this.lastChangeS = nowS;
    this.lowSinceS = null;
    this.changes.push(nowS);
    this.frames.length = 0;
    return this.scale;
  }
}
