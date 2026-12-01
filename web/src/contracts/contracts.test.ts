import { describe, expect, it } from 'vitest';
import { EphemerisRangeError } from './ephemeris';
import { parseSceneCommand } from './scene';

describe('parseSceneCommand', () => {
  it('accepts valid camera commands', () => {
    expect(parseSceneCommand({ type: 'setCameraMode', mode: 'free' })).toEqual({ type: 'setCameraMode', mode: 'free' });
    expect(parseSceneCommand({ type: 'setFlySpeedScale', scale: 0.1 })).toEqual({ type: 'setFlySpeedScale', scale: 0.1 });
    expect(parseSceneCommand({ type: 'setFlySpeedScale', scale: 10 })).toEqual({ type: 'setFlySpeedScale', scale: 10 });
    expect(parseSceneCommand({ type: 'showOrbits', visible: false })).toEqual({ type: 'showOrbits', visible: false });
    expect(parseSceneCommand({ type: 'resetCamera', extra: 1 })).toEqual({ type: 'resetCamera' });
  });

  it('rejects out-of-range or malformed input', () => {
    for (const bad of [
      null,
      'resetCamera',
      { type: 'setCameraMode', mode: 'surface' },
      { type: 'setFlySpeedScale', scale: 0 },
      { type: 'setFlySpeedScale', scale: 11 },
      { type: 'setFlySpeedScale', scale: Number.NaN },
      { type: 'showOrbits', visible: 'yes' },
      { type: 'focus', bodyId: 'mars' },
    ]) {
      expect(parseSceneCommand(bad)).toBeNull();
    }
  });
});

describe('EphemerisRangeError', () => {
  it('is a RangeError carrying the coverage', () => {
    const e = new EphemerisRangeError('mars', 1e6, { fromJdTdb: 2_396_752.5, toJdTdb: 2_506_352.5 });
    expect(e).toBeInstanceOf(RangeError);
    expect(e.name).toBe('EphemerisRangeError');
    expect(e.coverage.toJdTdb).toBe(2_506_352.5);
  });
});
