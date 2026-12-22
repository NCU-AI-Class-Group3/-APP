import type { EphemerisProvider, JdTdbRange } from '../contracts/ephemeris';
import type { BodyId, CelestialBody, StateVector } from '../core/types';

/**
 * 可替換實作的星曆提供者：預設完全等同 `base`。動態載入的 world 模組（Batch G）把 `impl` 換成
 * 「base ＋擴充目錄（衛星、矮行星、小行星、彗星）」的合成提供者；合成邏輯不進首屏 chunk。
 */
export class ExtensibleProvider implements EphemerisProvider {
  readonly id: string;
  readonly provenance;
  private current: EphemerisProvider;
  private readonly listeners = new Set<() => void>();

  constructor(readonly base: EphemerisProvider) {
    this.current = base;
    this.id = base.id;
    this.provenance = base.provenance;
  }

  get impl(): EphemerisProvider {
    return this.current;
  }

  /** 替換實作並通知訂閱者：本物件的參考不變，只比較 provider 參考的 UI 不會知道目錄變了（BUG-01）。 */
  set impl(next: EphemerisProvider) {
    if (next === this.current) return;
    this.current = next;
    for (const l of [...this.listeners]) l();
  }

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  listBodies(): readonly CelestialBody[] {
    return this.impl.listBodies();
  }

  getBody(id: BodyId): CelestialBody {
    return this.impl.getBody(id);
  }

  getState(id: BodyId, jdTdb: number): StateVector {
    return this.impl.getState(id, jdTdb);
  }

  coverage(id: BodyId): JdTdbRange | null {
    return this.impl.coverage?.(id) ?? null;
  }
}
