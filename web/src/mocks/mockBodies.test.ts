import { Body, HelioVector, MakeTime } from 'astronomy-engine';
import { describe, expect, it } from 'vitest';
import { AU_KM } from '../core/units';
import { distance, length } from '../core/vector';
import { MOCK_BODIES, MOCK_STATES_J2000, getMockBody } from './mockBodies';

const stateOf = (id: string) => {
  const s = MOCK_STATES_J2000.find((st) => st.bodyId === id);
  if (!s) throw new Error(id);
  return s;
};

describe('mock bodies', () => {
  it('have unique ids, valid parents and a state each', () => {
    const ids = new Set(MOCK_BODIES.map((b) => b.id));
    expect(ids.size).toBe(MOCK_BODIES.length);
    for (const b of MOCK_BODIES) {
      expect(b.meanRadiusKm).toBeGreaterThan(0);
      if (b.parentId !== null) expect(ids.has(b.parentId)).toBe(true);
      expect(stateOf(b.id).frame).toBe('ICRF');
    }
    expect(() => getMockBody('pluto')).toThrow();
  });

  it('have physically plausible distances', () => {
    const earthAu = length(stateOf('earth').positionKm) / AU_KM;
    expect(earthAu).toBeGreaterThan(0.98);
    expect(earthAu).toBeLessThan(1.02);
    const earthMoonKm = distance(stateOf('earth').positionKm, stateOf('moon').positionKm);
    expect(earthMoonKm).toBeGreaterThan(356_000);
    expect(earthMoonKm).toBeLessThan(407_000);
  });

  it('match astronomy-engine at J2000 within 1 km (same frame: ICRF/EQJ)', () => {
    const t = MakeTime(new Date('2000-01-01T11:58:55.816Z'));
    for (const [id, body] of [
      ['earth', Body.Earth],
      ['moon', Body.Moon],
      ['mars', Body.Mars],
    ] as const) {
      const v = HelioVector(body, t);
      const ref = { x: v.x * AU_KM, y: v.y * AU_KM, z: v.z * AU_KM };
      expect(distance(stateOf(id).positionKm, ref)).toBeLessThan(1);
    }
  });
});
