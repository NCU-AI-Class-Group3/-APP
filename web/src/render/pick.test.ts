import { describe, expect, it } from 'vitest';
import { isBehindCamera, pickScreen, type PickItem } from './pick';

// ── 原 poc.test.js：pick（3 項）─────────────────────────────────────────────────
describe('pick', () => {
  const items: PickItem[] = [
    { id: 'a', xPx: 100, yPx: 100, radiusPx: 2 },
    { id: 'b', xPx: 200, yPx: 100, radiusPx: 50 },
    { id: 'c', xPx: 300, yPx: 100, radiusPx: 5, behind: true },
  ];
  it('hits tiny bodies via min hit radius', () => expect(pickScreen(items, 108, 100)).toBe('a'));
  it('hits large bodies by projected radius', () => expect(pickScreen(items, 240, 100)).toBe('b'));
  it('ignores behind-camera and empty space', () => {
    expect(pickScreen(items, 300, 100)).toBeNull();
    expect(pickScreen(items, 500, 500)).toBeNull();
  });
  it('isBehindCamera: uses the view direction, not projected z (regression: Mercury behind the camera was picked)', () => {
    const fwd = { x: 0, y: 0, z: -1 };
    expect(isBehindCamera({ x: 0, y: 0, z: -5 }, fwd)).toBe(false);
    expect(isBehindCamera({ x: 0, y: 0, z: 5 }, fwd)).toBe(true);
    expect(isBehindCamera({ x: 3, y: 0, z: 0 }, fwd)).toBe(true); // 與視線垂直視為不可見
  });
  it('prefers the nearest candidate when hit areas overlap', () => {
    const overlap: PickItem[] = [
      { id: 'far', xPx: 100, yPx: 100, radiusPx: 40 },
      { id: 'near', xPx: 120, yPx: 100, radiusPx: 5 },
    ];
    expect(pickScreen(overlap, 118, 100)).toBe('near');
  });
});
