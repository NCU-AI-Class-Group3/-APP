/**
 * NASA SDO 波段表（P1D-1）。資料來自 <https://sdo.gsfc.nasa.gov/data/channels.php>（2026-12-18 擷取），
 * 狀態 `verified`（官方頁面）。頁面未逐列標明 AIA／HMI，故不加 instrument 欄位（只 6173 Å 頁面明示為 HMI 掃描線）。
 * 溫度為頁面的 log10 T[K] 典型值（寬頻通道，不是單一溫度）。層級：`observed`（儀器通道事實）；
 * 若日後 UI 用此表著色渲染，著色本身為 `concept`（示意色）。
 */
import type { SourceId } from '../sources';

export interface SdoChannel {
  readonly id: string;
  readonly wavelengthAngstrom: number;
  /** 頻寬 FWHM（Å；6173 Å 頁面原文 75 mÅ＝0.075 Å）。 */
  readonly fwhmAngstrom: number;
  /** 頁面所列主要離子／譜線或連續譜（羅馬數字已標準化）。 */
  readonly primary: readonly string[];
  /** 頁面原文的大氣區域描述（英文）。 */
  readonly region: string;
  /** 典型 log10 T[K]；多值依頁面順序。 */
  readonly logTemperatureK: readonly number[];
  readonly sourceId: SourceId;
  readonly status: 'verified';
}

const row = (
  wavelengthAngstrom: number,
  fwhmAngstrom: number,
  primary: readonly string[],
  region: string,
  logTemperatureK: readonly number[],
): SdoChannel => ({
  id: `sdo-${wavelengthAngstrom}`,
  wavelengthAngstrom,
  fwhmAngstrom,
  primary,
  region,
  logTemperatureK,
  sourceId: 'nasaSdoChannels',
  status: 'verified',
});

export const SDO_CHANNELS_ACCESSED_ON = '2026-12-18';

export const SDO_CHANNELS: readonly SdoChannel[] = [
  row(6173, 0.075, ['Fe I 6173 (HMI scan)'], 'Intensity, velocity, and magnetic field of photosphere', [3.7]),
  row(4500, 500, ['Continuum'], 'Photosphere', [3.7]),
  row(1700, 200, ['Continuum'], 'Temperature minimum, photosphere', [3.7]),
  row(304, 12.7, ['He II'], 'Chromosphere, transition region', [4.7]),
  row(1600, 200, ['C IV', 'Continuum'], 'Transition region, upper photosphere', [5.0]),
  row(171, 4.7, ['Fe IX'], 'Quiet corona, upper transition region', [5.8]),
  row(193, 6.0, ['Fe XII', 'Fe XXIV'], 'Corona and hot flare plasma', [6.1, 7.3]),
  row(211, 7.0, ['Fe XIV'], 'Active region corona', [6.3]),
  row(335, 16.5, ['Fe XVI'], 'Active region corona', [6.4]),
  row(94, 0.9, ['Fe XVIII'], 'Flaring regions', [6.8]),
  row(131, 4.4, ['Fe XX', 'Fe XXIII'], 'Flaring regions', [7.0, 7.2]),
];

export function sdoChannelByWavelength(wavelengthAngstrom: number): SdoChannel | undefined {
  return SDO_CHANNELS.find((c) => c.wavelengthAngstrom === wavelengthAngstrom);
}
