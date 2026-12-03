import type { EphemerisProvider } from '../contracts/ephemeris';
import { eclipticToIcrf, icrfToEcliptic } from '../core/frames';
import type { BodyId, StateVector } from '../core/types';
import { add, sub, vec3, type Vec3 } from '../core/vector';
import { getMockBody, MOCK_BODIES, MOCK_EPOCH_JD_TDB, MOCK_STATES_J2000 } from './mockBodies';

/**
 * Mock 星曆（負責人：A）：以 J2000 位置為起點，繞母天體在「黃道面上」做等速圓周運動。
 * 讓 B（渲染）、D（UI）在 C 完成真實星曆前就能開發時間動畫。
 * ⚠️ 不具科學準確性：沒有偏心率、傾角，週期取自 mockOrbitalPeriodDays。
 */
export class MockEphemerisProvider implements EphemerisProvider {
  readonly id = 'mock-circular';
  readonly provenance = 'mock' as const;

  listBodies() {
    return MOCK_BODIES;
  }

  getBody(bodyId: BodyId) {
    return getMockBody(bodyId);
  }

  getState(bodyId: BodyId, jdTdb: number): StateVector {
    return {
      bodyId,
      frame: 'ICRF',
      centerId: 'sun',
      epochJdTdb: jdTdb,
      positionKm: this.helioPosition(bodyId, jdTdb),
      provenance: 'mock',
    };
  }

  private helioPosition(bodyId: BodyId, jdTdb: number): Vec3 {
    const body = getMockBody(bodyId);
    const at0 = j2000Position(bodyId);
    if (body.parentId === null || body.mockOrbitalPeriodDays === null) return at0;

    const parentAt0 = j2000Position(body.parentId);
    const relEcl = icrfToEcliptic(sub(at0, parentAt0));
    const angle = (2 * Math.PI * (jdTdb - MOCK_EPOCH_JD_TDB)) / body.mockOrbitalPeriodDays;
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    // 繞黃北極（ECLIPJ2000 +Z）逆時針旋轉 = 太陽系天體的順行方向
    const rotated = vec3(c * relEcl.x - s * relEcl.y, s * relEcl.x + c * relEcl.y, relEcl.z);
    return add(this.helioPosition(body.parentId, jdTdb), eclipticToIcrf(rotated));
  }
}

function j2000Position(bodyId: BodyId): Vec3 {
  const s = MOCK_STATES_J2000.find((st) => st.bodyId === bodyId);
  if (!s) throw new Error(`No mock state for ${bodyId}`);
  return s.positionKm;
}
