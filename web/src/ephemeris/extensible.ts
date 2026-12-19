import type { EphemerisProvider, JdTdbRange } from '../contracts/ephemeris';
import type { BodyId, CelestialBody, StateVector } from '../core/types';

/**
 * 可替換實作的星曆提供者：預設完全等同 `base`。動態載入的 world 模組（Batch G）把 `impl` 換成
 * 「base ＋擴充目錄（衛星、矮行星、小行星、彗星）」的合成提供者；合成邏輯不進首屏 chunk。
 */
export class ExtensibleProvider implements EphemerisProvider {
  readonly id: string;
  readonly provenance;
  impl: EphemerisProvider;

  constructor(readonly base: EphemerisProvider) {
    this.impl = base;
    this.id = base.id;
    this.provenance = base.provenance;
  }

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
