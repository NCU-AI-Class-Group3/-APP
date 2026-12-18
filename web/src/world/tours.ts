import type { BodyId } from '../core/types';
import type { ScaleMode } from '../contracts/commands';

/**
 * 電影展示模式的自動運鏡（Batch L）。每個鏡頭只設定「焦點天體＋環繞相機的角度與距離」，
 * 沿用既有相機控制器；使用者任何輸入都會立即中止運鏡並交還控制權。
 * 說明文字只描述畫面中實際存在的內容；模型層級（實測貼圖／程序化示意／統計生成）如實標示。
 */
export interface Shot {
  readonly bodyId: BodyId;
  readonly seconds: number;
  readonly scale: ScaleMode;
  /** 相機距離（焦點天體半徑的倍數）：起 → 迄，以對數內插。 */
  readonly distRadii: readonly [number, number];
  readonly yawDeg: readonly [number, number];
  readonly pitchDeg: readonly [number, number];
  /** 模擬時間流速（日／秒）；未指定則不變。 */
  readonly daysPerSecond?: number;
  /** 'periapsis'＝把模擬時間設到該天體近日點前 N 天（彗星用）。 */
  readonly timeAtPeriapsisOffsetDays?: number;
  readonly caption: string;
}

export interface Tour {
  readonly id: string;
  readonly title: string;
  readonly shots: readonly Shot[];
}

const REAL = 1 / 86400;

export const TOURS: readonly Tour[] = [
  {
    id: 'overview', title: '太陽系全景',
    shots: [
      { bodyId: 'sun', seconds: 14, scale: 'display', distRadii: [520, 200], yawDeg: [20, 80], pitchDeg: [55, 28], daysPerSecond: 20, caption: '太陽系全景（展示尺度：距離與大小經過壓縮）。小行星帶、特洛伊群與古柏帶的點為統計生成族群。' },
      { bodyId: 'sun', seconds: 10, scale: 'display', distRadii: [200, 60], yawDeg: [80, 130], pitchDeg: [28, 14], daysPerSecond: 8, caption: '內太陽系：水星、金星、地球、火星，以及 2.1–3.3 AU 的主小行星帶。' },
    ],
  },
  {
    id: 'sun', title: '太陽表面與爆發',
    shots: [
      { bodyId: 'sun', seconds: 12, scale: 'real', distRadii: [6, 2.4], yawDeg: [0, 50], pitchDeg: [12, 6], daysPerSecond: REAL, caption: '太陽：光球米粒組織、黑子、色球與日冕（程序化示意；米粒尺度可能經教學放大）。' },
      { bodyId: 'sun', seconds: 10, scale: 'real', distRadii: [2.4, 1.6], yawDeg: [50, 95], pitchDeg: [6, 2], caption: '臨邊的日珥與日冕環。閃焰不必然伴隨日冕物質拋射（CME）。' },
    ],
  },
  {
    id: 'earth-moon', title: '地球與月球',
    shots: [
      { bodyId: 'earth', seconds: 14, scale: 'real', distRadii: [9, 3.2], yawDeg: [200, 290], pitchDeg: [18, 8], daysPerSecond: 0.02, caption: '地球：海陸、雲層、晨昏線與夜側城市燈光（貼圖以 NASA Blue Marble 為底；雲的流動為示意）。' },
      { bodyId: 'earth', seconds: 8, scale: 'real', distRadii: [3.2, 2.2], yawDeg: [290, 20], pitchDeg: [8, 55], caption: '極區的極光橢圓（概念示意）。大氣的藍色臨邊為解析近似，高度經視覺放大。' },
      { bodyId: 'moon', seconds: 12, scale: 'real', distRadii: [8, 2.6], yawDeg: [40, 130], pitchDeg: [10, 4], daysPerSecond: 0.02, caption: '月球：月海與撞擊坑（LRO 影像為底）。月球潮汐鎖定，永遠以同一面朝向地球。' },
    ],
  },
  {
    id: 'jupiter', title: '木星及其衛星',
    shots: [
      { bodyId: 'jupiter', seconds: 14, scale: 'real', distRadii: [12, 3.2], yawDeg: [0, 80], pitchDeg: [10, 6], daysPerSecond: 0.03, caption: '木星：雲帶與大紅斑（Cassini／Hubble 影像為底；帶狀流動為示意風速）。' },
      { bodyId: 'io', seconds: 8, scale: 'real', distRadii: [7, 3], yawDeg: [30, 100], pitchDeg: [8, 4], caption: '埃歐：太陽系火山活動最劇烈的天體（程序化示意）。' },
      { bodyId: 'europa', seconds: 8, scale: 'real', distRadii: [7, 3], yawDeg: [30, 100], pitchDeg: [8, 4], caption: '歐羅巴：冰殼上的線狀裂紋（程序化示意）。' },
      { bodyId: 'ganymede', seconds: 7, scale: 'real', distRadii: [7, 3], yawDeg: [30, 90], pitchDeg: [8, 4], caption: '甘尼米德：太陽系最大的衛星（程序化示意）。' },
      { bodyId: 'callisto', seconds: 7, scale: 'real', distRadii: [7, 3], yawDeg: [30, 90], pitchDeg: [8, 4], caption: '卡利斯托：遍布撞擊坑的古老地表（程序化示意）。' },
    ],
  },
  {
    id: 'saturn', title: '土星環',
    shots: [
      { bodyId: 'saturn', seconds: 14, scale: 'real', distRadii: [14, 4.5], yawDeg: [10, 100], pitchDeg: [24, 12], daysPerSecond: 0.03, caption: '土星與環系：C、B、A 環與卡西尼環縫；行星的影子落在環上，環的影子落在行星上。' },
      { bodyId: 'saturn', seconds: 10, scale: 'real', distRadii: [4.5, 2.6], yawDeg: [100, 170], pitchDeg: [12, 70], caption: '北極的六角形噴流（程序化示意）。' },
      { bodyId: 'titan', seconds: 8, scale: 'real', distRadii: [7, 3], yawDeg: [40, 110], pitchDeg: [8, 4], caption: '泰坦：濃密的橙色霧霾大氣（程序化示意）。' },
      { bodyId: 'enceladus', seconds: 7, scale: 'real', distRadii: [7, 3], yawDeg: [40, 110], pitchDeg: [-30, -50], caption: '恩克拉多斯：明亮的冰面與南極裂縫（程序化示意）。' },
    ],
  },
  {
    id: 'belt', title: '小行星帶',
    shots: [
      { bodyId: 'sun', seconds: 12, scale: 'display', distRadii: [160, 110], yawDeg: [0, 40], pitchDeg: [80, 60], daysPerSecond: 30, caption: '主小行星帶（教學密度增強的統計生成族群）：Kirkwood 空隙出現在與木星的軌道共振處；真實的帶極為稀疏。' },
      { bodyId: 'ceres', seconds: 8, scale: 'real', distRadii: [8, 3], yawDeg: [20, 90], pitchDeg: [10, 5], caption: '穀神星：主帶中最大的天體（軌道取自 JPL；外觀為程序化示意）。' },
      { bodyId: 'vesta', seconds: 8, scale: 'real', distRadii: [8, 3], yawDeg: [20, 90], pitchDeg: [10, 5], caption: '灶神星（軌道取自 JPL；外觀為程序化示意）。' },
    ],
  },
  {
    id: 'comet', title: '彗星',
    shots: [
      { bodyId: 'encke', seconds: 14, scale: 'display', distRadii: [60, 30], yawDeg: [0, 70], pitchDeg: [40, 25], daysPerSecond: 1.5, timeAtPeriapsisOffsetDays: -18, caption: '恩克彗星接近近日點：離子尾（藍）背向太陽，塵埃尾（淡黃）偏向軌道後方。尾巴的形狀與長度為示意。' },
      { bodyId: 'halley', seconds: 10, scale: 'display', distRadii: [60, 30], yawDeg: [0, 60], pitchDeg: [35, 20], daysPerSecond: 1.5, timeAtPeriapsisOffsetDays: -15, caption: '哈雷彗星的近日點（時間已跳到 JPL 要素的近日點附近；二體近似）。' },
    ],
  },
  {
    id: 'sun-earth', title: '日地空間',
    shots: [
      { bodyId: 'sun', seconds: 8, scale: 'real', distRadii: [5, 3], yawDeg: [0, 40], pitchDeg: [8, 5], daysPerSecond: REAL, caption: '太陽風由日冕向外流出。完整的 CME 傳播、磁層壓縮與極光事件請開啟 SpaceLab「日地事件」實驗。' },
      { bodyId: 'earth', seconds: 10, scale: 'real', distRadii: [12, 4], yawDeg: [150, 230], pitchDeg: [25, 50], caption: '地球的極光橢圓（概念示意）。並非每次閃焰都會造成磁暴或極光。' },
    ],
  },
  {
    id: 'outer', title: '外太陽系',
    shots: [
      { bodyId: 'uranus', seconds: 10, scale: 'real', distRadii: [10, 4], yawDeg: [0, 70], pitchDeg: [15, 8], daysPerSecond: 0.02, caption: '天王星：自轉軸幾乎躺在軌道面上（IAU 自轉軸方向）。細環為示意。' },
      { bodyId: 'neptune', seconds: 10, scale: 'real', distRadii: [10, 4], yawDeg: [0, 70], pitchDeg: [15, 8], caption: '海王星（Voyager 2 影像為底，色彩較真實色飽和）。' },
      { bodyId: 'triton', seconds: 7, scale: 'real', distRadii: [7, 3], yawDeg: [0, 60], pitchDeg: [-20, -35], caption: '崔頓：逆行軌道的大衛星（程序化示意）。' },
      { bodyId: 'pluto', seconds: 9, scale: 'real', distRadii: [8, 3], yawDeg: [150, 220], pitchDeg: [12, 6], caption: '冥王星與凱倫（軌道取自 JPL；外觀為程序化示意）。' },
    ],
  },
];

/** 10 分鐘產品展示流程：依序串接各段運鏡。 */
export const GRAND_TOUR_ORDER: readonly string[] = ['overview', 'sun', 'sun-earth', 'earth-moon', 'belt', 'jupiter', 'saturn', 'comet', 'outer'];

export function tourDurationS(t: Tour): number {
  return t.shots.reduce((s, x) => s + x.seconds, 0);
}

/** 第 t 秒位於哪個鏡頭（回傳索引與鏡頭內的進度 0–1）；超過總長回傳 null。 */
export function shotAt(shots: readonly Shot[], tS: number): { index: number; progress: number } | null {
  let acc = 0;
  for (let i = 0; i < shots.length; i++) {
    const s = shots[i] as Shot;
    if (tS < acc + s.seconds) return { index: i, progress: Math.max(0, (tS - acc) / s.seconds) };
    acc += s.seconds;
  }
  return null;
}

/** 平滑進出的內插（smoothstep）。 */
export const ease = (x: number): number => x * x * (3 - 2 * x);
