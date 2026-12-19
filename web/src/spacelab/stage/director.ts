import type { BodyId } from '../../core/types';
import type { Controller } from './useStage';

export interface Shot {
  readonly bodyId: BodyId;
  /** 相機到天體中心的距離（以該天體半徑為單位）。 */
  readonly distanceRadii: number;
  readonly yawRad: number;
  readonly pitchRad: number;
}

/**
 * 自動取景：沿用既有相機控制器（軌道相機），只在數秒內把距離與角度平滑帶到指定鏡位，之後完全交還使用者。
 * 不另建相機、不接管輸入；使用者之後的拖曳與縮放照常運作。
 */
export class CameraDirector {
  private shot: Shot | null = null;
  private wait = 0;
  private elapsed = 0;

  constructor(private readonly c: Controller) {}

  get busy(): boolean {
    return this.shot !== null;
  }

  go(shot: Shot): void {
    this.shot = shot;
    this.wait = 3; // 等 store 的 focus／scale 指令在下一幀生效
    this.elapsed = 0;
  }

  cancel(): void {
    this.shot = null;
  }

  /** 每幀呼叫（牆鐘秒）。回傳是否仍在運鏡。 */
  update(dtS: number): boolean {
    const shot = this.shot;
    if (!shot) return false;
    if (this.wait > 0) {
      this.wait -= 1;
      return true;
    }
    const rig = this.c.getCameraRig();
    const radius = this.c.getBodyGroup(shot.bodyId)?.getObjectByName(shot.bodyId)?.scale.x ?? 0;
    if (!(radius > 0) || rig.mode !== 'orbit') {
      this.shot = null;
      return false;
    }
    if (rig.activeFlight) rig.zoom(1); // 取消預設的「飛到 4 倍半徑」，改由這裡決定距離
    const goal = radius * shot.distanceRadii;
    const f = 1 - Math.exp(-Math.max(0, dtS) * 3.2);
    const o = rig.orbit;
    o.distanceUnits = Math.exp(Math.log(o.distanceUnits) + (Math.log(goal) - Math.log(o.distanceUnits)) * f);
    const dy = Math.atan2(Math.sin(shot.yawRad - o.yawRad), Math.cos(shot.yawRad - o.yawRad));
    o.yawRad += dy * f;
    o.pitchRad += (shot.pitchRad - o.pitchRad) * f;
    this.elapsed += dtS;
    const done = Math.abs(o.distanceUnits / goal - 1) < 0.01 && Math.abs(dy) < 0.01 && Math.abs(shot.pitchRad - o.pitchRad) < 0.01;
    if (done || this.elapsed > 6) {
      if (done) {
        o.distanceUnits = goal;
        o.yawRad = shot.yawRad;
        o.pitchRad = shot.pitchRad;
      }
      this.shot = null;
    }
    return this.shot !== null;
  }
}

/**
 * 由側面觀看「body → toward」連線所需的水平方位角：0° 時視線垂直於連線，`towardDeg` 為正則往 toward 那一側偏轉。
 * 兩天體重合等退化情形回傳 0。
 */
export function sideYaw(c: Controller, body: BodyId, toward: BodyId, towardDeg: number): number {
  const b = c.getBodyGroup(body);
  const t = c.getBodyGroup(toward);
  if (!b || !t) return 0;
  const hx = t.position.x - b.position.x;
  const hz = t.position.z - b.position.z;
  const n = Math.hypot(hx, hz);
  if (!(n > 0) || !Number.isFinite(n)) return 0;
  const beta = (towardDeg * Math.PI) / 180;
  const px = -hz / n;
  const pz = hx / n;
  const dx = px * Math.cos(beta) + (hx / n) * Math.sin(beta);
  const dz = pz * Math.cos(beta) + (hz / n) * Math.sin(beta);
  return Math.atan2(dx, dz);
}
