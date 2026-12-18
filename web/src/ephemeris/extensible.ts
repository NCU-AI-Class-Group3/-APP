import type { EphemerisProvider, JdTdbRange } from '../contracts/ephemeris';
import type { BodyId, CelestialBody, StateVector } from '../core/types';

/** 擴充目錄（Batch G）：由動態載入的 world 模組提供，不進首屏 chunk。 */
export interface WorldExtension {
  readonly bodies: readonly CelestialBody[];
  getState(bodyId: BodyId, jdTdb: number, base: EphemerisProvider): StateVector;
}

/**
 * 可擴充的星曆提供者：預設完全等同 `base`；`extend()` 之後，目錄多出擴充天體（衛星、矮行星、小行星、彗星）。
 * 擴充天體的狀態為二體近似（ephemeris-approx），由擴充模組如實標示；既有天體一律仍由 `base` 計算。
 */
export class ExtensibleProvider implements EphemerisProvider {
  readonly id: string;
  readonly provenance;
  private ext: WorldExtension | null = null;
  private all: readonly CelestialBody[] | null = null;
  private readonly byId = new Map<BodyId, CelestialBody>();

  constructor(readonly base: EphemerisProvider) {
    this.id = base.id;
    this.provenance = base.provenance;
  }

  extend(ext: WorldExtension): void {
    this.ext = ext;
    this.all = [...this.base.listBodies(), ...ext.bodies];
    for (const b of ext.bodies) this.byId.set(b.id, b);
  }

  private extra(id: BodyId): CelestialBody | undefined {
    return this.byId.get(id);
  }

  listBodies(): readonly CelestialBody[] {
    return this.all ?? this.base.listBodies();
  }

  getBody(id: BodyId): CelestialBody {
    return this.extra(id) ?? this.base.getBody(id);
  }

  getState(id: BodyId, jdTdb: number): StateVector {
    return this.ext && this.extra(id) ? this.ext.getState(id, jdTdb, this.base) : this.base.getState(id, jdTdb);
  }

  coverage(id: BodyId): JdTdbRange | null {
    const c = this.base.coverage;
    if (!c) return null;
    return this.extra(id) ? c.call(this.base, 'sun') : c.call(this.base, id);
  }
}
