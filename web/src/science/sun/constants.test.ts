import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { SOURCES } from '../sources';
import { SUN_CONSTANTS } from './constants';
import { SDO_CHANNELS, sdoChannelByWavelength } from './sdoChannels';

describe('科學常數註冊表', () => {
  const entries = Object.entries(SUN_CONSTANTS);

  it('每筆都有單位、合法狀態，來源 id 皆存在於 SOURCES', () => {
    for (const [name, c] of entries) {
      expect(c.unit.length, name).toBeGreaterThan(0);
      expect(['verified', 'secondary', 'pending'], name).toContain(c.status);
      for (const id of c.sourceIds) expect(Object.keys(SOURCES), `${name}:${id}`).toContain(id);
    }
  });

  it('verified／secondary 必須有來源；secondary 必須有說明', () => {
    for (const [name, c] of entries) {
      if (c.status !== 'pending') expect(c.sourceIds.length, name).toBeGreaterThan(0);
      if (c.status === 'secondary') expect(c.note, name).toBeTruthy();
    }
  });

  it('未查證項目維持 pending（Joy、黑子與大氣參數、肢體昏暗）', () => {
    for (const k of [
      'JOY_TILT_COEFFICIENT',
      'UMBRA_TO_PENUMBRA_RADIUS_RATIO',
      'PENUMBRA_RADIUS_MM_RANGE',
      'SPOT_LATITUDE_BAND_DEG',
      'GRANULE_SCALE_KM',
      'PHOTOSPHERE_THICKNESS_KM',
      'LIMB_DARKENING_U',
      'MEAN_CYCLE_LENGTH_YEARS',
    ] as const) {
      expect(SUN_CONSTANTS[k].status, k).toBe('pending');
    }
    expect(SUN_CONSTANTS.LIMB_DARKENING_U.value).toBeNull(); // 不提供未查證的數值
  });

  it('自轉係數：已核對原表，保留負責人指定近似值', () => {
    expect(SUN_CONSTANTS.ROTATION_A_DEG_PER_DAY.value).toBe(14.713);
    expect(SUN_CONSTANTS.ROTATION_B_DEG_PER_DAY.value).toBe(-2.396);
    expect(SUN_CONSTANTS.ROTATION_C_DEG_PER_DAY.value).toBe(-1.787);
    const factor = 1e-6 * 86400 * 180 / Math.PI;
    for (const [c, raw] of [[SUN_CONSTANTS.ROTATION_A_DEG_PER_DAY, 2.972], [SUN_CONSTANTS.ROTATION_B_DEG_PER_DAY, -0.484], [SUN_CONSTANTS.ROTATION_C_DEG_PER_DAY, -0.361]] as const) {
      expect(c.status).toBe('verified');
      expect(Math.abs(c.value - raw * factor)).toBeLessThan(0.001);
    }
    for (const c of [SUN_CONSTANTS.HALE_NORTH_LEADING_POLARITY_EVEN_CYCLE, SUN_CONSTANTS.CARRINGTON_SIDEREAL_RATE_DEG_PER_DAY, SUN_CONSTANTS.SUN_POLE_RA_DEG, SUN_CONSTANTS.SUN_POLE_DEC_DEG]) expect(c.status).toBe('verified');
  });

  it('每筆來源有取得日', () => {
    for (const s of Object.values(SOURCES)) expect(s.accessedOn).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});

describe('NASA SDO 波段表', () => {
  it('11 個波段、id 不重複、皆 verified 並指向 NASA 來源', () => {
    expect(SDO_CHANNELS).toHaveLength(11);
    expect(new Set(SDO_CHANNELS.map((c) => c.id)).size).toBe(11);
    for (const c of SDO_CHANNELS) {
      expect(c.status).toBe('verified');
      expect(c.sourceId).toBe('nasaSdoChannels');
    }
    expect(SOURCES.nasaSdoChannels.url).toBe('https://sdo.gsfc.nasa.gov/data/channels.php');
  });

  it('與頁面一致的代表列', () => {
    expect(sdoChannelByWavelength(171)).toMatchObject({ primary: ['Fe IX'], logTemperatureK: [5.8], fwhmAngstrom: 4.7 });
    expect(sdoChannelByWavelength(193)?.logTemperatureK).toEqual([6.1, 7.3]);
    expect(sdoChannelByWavelength(131)?.primary).toEqual(['Fe XX', 'Fe XXIII']);
    expect(sdoChannelByWavelength(304)?.primary).toEqual(['He II']);
    expect(sdoChannelByWavelength(6173)?.fwhmAngstrom).toBeCloseTo(0.075, 12);
    expect(sdoChannelByWavelength(94)?.logTemperatureK).toEqual([6.8]);
    expect(sdoChannelByWavelength(9999)).toBeUndefined();
  });
});

describe('science/ 純度守則（AGENTS §3）', () => {
  const root = resolve(__dirname, '..');
  const files: string[] = [];
  const walk = (d: string): void => {
    for (const n of readdirSync(d)) {
      const p = join(d, n);
      if (statSync(p).isDirectory()) walk(p);
      else if (/\.ts$/.test(n) && !/\.test\.ts$/.test(n)) files.push(p);
    }
  };
  walk(root);

  it('不 import three／react／render／ui，不用牆鐘或 Math.random', () => {
    expect(files.length).toBeGreaterThan(5);
    for (const f of files) {
      const src = readFileSync(f, 'utf8');
      expect(src, f).not.toMatch(/from\s+['"](three|react|@react-three)/);
      expect(src, f).not.toMatch(/from\s+['"][./]*\/(render|ui|app)\//);
      expect(src, f).not.toMatch(/Date\.now|performance\.now|Math\.random|new Date\(/);
    }
  });
});
