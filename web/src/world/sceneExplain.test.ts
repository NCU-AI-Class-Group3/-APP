import { describe, expect, it } from 'vitest';
import { createEphemerisProvider } from '../ephemeris';
import { explainScene, inUmbra, sceneFacts } from './sceneExplain';
import { makeWorldProvider } from './worldCatalog';

const provider = makeWorldProvider(createEphemerisProvider());
const JD = 2461041.5;

describe('場景解說（離線計算）', () => {
  it('本影判定：地球背日側 1 萬 km 在本影內；側向 1 萬 km、向日側、超過本影長度都不在', () => {
    const earth = { x: 1.5e8, y: 0, z: 0 };
    expect(inUmbra({ x: 1.5e8 + 1e4, y: 0, z: 0 }, earth, 6371)).toBe(true);
    expect(inUmbra({ x: 1.5e8 + 1e4, y: 1e4, z: 0 }, earth, 6371)).toBe(false);
    expect(inUmbra({ x: 1.5e8 - 1e4, y: 0, z: 0 }, earth, 6371)).toBe(false);
    // 地球本影長約 1.38e6 km（日地距 × R⊕／(R☉−R⊕)）
    expect(inUmbra({ x: 1.5e8 + 1.3e6, y: 0, z: 0 }, earth, 6371)).toBe(true);
    expect(inUmbra({ x: 1.5e8 + 1.5e6, y: 0, z: 0 }, earth, 6371)).toBe(false);
  });

  it('事實與星曆一致：火星日距、月球距地、相位與照亮比例的關係', () => {
    const mars = sceneFacts(provider, provider.getBody('mars')!, JD);
    expect(mars.sunDistanceAu).toBeGreaterThan(1.38);
    expect(mars.sunDistanceAu).toBeLessThan(1.67);
    expect(mars.sunLightTimeMin! / mars.sunDistanceAu!).toBeCloseTo(8.3168, 3); // 1 AU ≈ 499.005 光秒
    expect(mars.parentDistanceKm).toBeNull();
    const moon = sceneFacts(provider, provider.getBody('moon')!, JD);
    expect(moon.parentDistanceKm).toBeGreaterThan(356_000);
    expect(moon.parentDistanceKm).toBeLessThan(407_000);
    expect(moon.illuminatedFraction).toBeCloseTo((1 + Math.cos((moon.phaseAngleDeg! * Math.PI) / 180)) / 2, 12);
    const sun = sceneFacts(provider, provider.getBody('sun')!, JD);
    expect(sun.sunDistanceAu).toBeNull();
    expect(sun.phaseAngleDeg).toBeNull();
  });

  it('解說文字標示尺度與時間倍率；食的時候說明畫面變黑的原因', () => {
    const io = provider.getBody('io')!;
    const facts = { ...sceneFacts(provider, io, JD), inParentUmbra: true };
    const lines = explainScene({ body: io, parentName: '木星', facts, scaleMode: 'display', timeRateDaysPerSecond: -2, paused: false });
    const text = lines.join('\n');
    expect(text).toContain('木星的本影');
    expect(text).toContain('展示尺度');
    expect(text).toContain('倒轉');
    expect(explainScene({ body: io, parentName: '木星', facts, scaleMode: 'real', timeRateDaysPerSecond: 1 / 86400, paused: false }).join('\n')).toContain('即時速度');
    expect(explainScene({ body: io, facts, scaleMode: 'real', timeRateDaysPerSecond: 1, paused: true }).join('\n')).toContain('時間已暫停');
  });
});
