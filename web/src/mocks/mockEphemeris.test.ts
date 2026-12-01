import { describe, expect, it } from 'vitest';
import { distance } from '../core/vector';
import { MOCK_STATES_J2000 } from './mockBodies';
import { MockEphemerisProvider } from './mockEphemeris';

const p = new MockEphemerisProvider();
const J2000 = 2_451_545;

describe('MockEphemerisProvider', () => {
  it('matches the fixture at J2000', () => {
    for (const s of MOCK_STATES_J2000) {
      expect(distance(p.getState(s.bodyId, J2000).positionKm, s.positionKm)).toBeLessThan(1e-6);
    }
  });

  it('returns to the start after one mock period', () => {
    const a = p.getState('mars', J2000).positionKm;
    const b = p.getState('mars', J2000 + 686.98).positionKm;
    expect(distance(a, b)).toBeLessThan(1);
  });

  it('keeps orbital radius around the parent constant', () => {
    for (const dt of [0, 3.7, 100, 1000]) {
      const earth = p.getState('earth', J2000 + dt).positionKm;
      const moon = p.getState('moon', J2000 + dt).positionKm;
      expect(distance(earth, moon)).toBeCloseTo(distance(MOCK_STATES_J2000[1]!.positionKm, MOCK_STATES_J2000[2]!.positionKm), 3);
    }
  });

  it('moves Earth by ~1° per day and keeps the Sun fixed', () => {
    const d = distance(p.getState('earth', J2000).positionKm, p.getState('earth', J2000 + 1).positionKm);
    expect(d).toBeGreaterThan(2.5e6);
    expect(d).toBeLessThan(2.7e6);
    expect(p.getState('sun', J2000 + 500).positionKm).toEqual({ x: 0, y: 0, z: 0 });
  });

  it('throws on unknown bodies', () => {
    expect(() => p.getState('pluto', J2000)).toThrow();
  });
});
