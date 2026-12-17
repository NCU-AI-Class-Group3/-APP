/**
 * GPU pass 計時（`EXT_disjoint_timer_query_webgl2`）。**僅供效能驗收／除錯**，預設關閉；不可用時 `supported=false`，
 * 呼叫端必須標「不支援」，不得估算。查詢物件在 dispose 時釋放；待處理查詢上限 8，避免無限累積。
 */
interface TimerExt { TIME_ELAPSED_EXT: number; GPU_DISJOINT_EXT: number }

export class GpuTimer {
  readonly supported: boolean;
  enabled = false;
  private readonly gl: WebGL2RenderingContext;
  private readonly ext: TimerExt | null;
  private pending: WebGLQuery[] = [];
  private active: WebGLQuery | null = null;
  /** 最近的結果（毫秒，環狀緩衝）。 */
  private readonly samples: number[] = [];
  private static readonly MAX_SAMPLES = 2000;

  constructor(gl: WebGL2RenderingContext) {
    this.gl = gl;
    this.ext = gl.getExtension('EXT_disjoint_timer_query_webgl2') as TimerExt | null;
    this.supported = this.ext !== null;
  }

  begin(): void {
    if (!this.enabled || !this.ext || this.active || this.pending.length >= 8) return;
    const q = this.gl.createQuery();
    if (!q) return;
    this.gl.beginQuery(this.ext.TIME_ELAPSED_EXT, q);
    this.active = q;
  }

  end(): void {
    if (!this.ext || !this.active) return;
    this.gl.endQuery(this.ext.TIME_ELAPSED_EXT);
    this.pending.push(this.active);
    this.active = null;
  }

  /** 收集已完成的查詢（每幀呼叫一次）。 */
  poll(): void {
    if (!this.ext) return;
    const gl = this.gl;
    const disjoint = gl.getParameter(this.ext.GPU_DISJOINT_EXT) as boolean;
    while (this.pending.length > 0) {
      const q = this.pending[0]!;
      if (!gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE)) break;
      this.pending.shift();
      if (!disjoint) {
        const ns = gl.getQueryParameter(q, gl.QUERY_RESULT) as number;
        this.samples.push(ns / 1e6);
        if (this.samples.length > GpuTimer.MAX_SAMPLES) this.samples.shift();
      }
      gl.deleteQuery(q);
    }
  }

  reset(): void {
    this.samples.length = 0;
  }

  summary(): { supported: boolean; samples: number; msAvg: number | null; msP50: number | null; msP95: number | null; msMax: number | null } {
    if (!this.supported || this.samples.length === 0) return { supported: this.supported, samples: 0, msAvg: null, msP50: null, msP95: null, msMax: null };
    const a = [...this.samples].sort((x, y) => x - y);
    const p = (q: number): number => a[Math.min(a.length - 1, Math.floor(q * a.length))]!;
    return { supported: true, samples: a.length, msAvg: a.reduce((s, v) => s + v, 0) / a.length, msP50: p(0.5), msP95: p(0.95), msMax: a[a.length - 1]! };
  }

  dispose(): void {
    if (this.active && this.ext) { this.gl.endQuery(this.ext.TIME_ELAPSED_EXT); this.gl.deleteQuery(this.active); this.active = null; }
    for (const q of this.pending) this.gl.deleteQuery(q);
    this.pending = [];
    this.samples.length = 0;
  }
}
