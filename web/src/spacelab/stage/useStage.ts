import { useEffect, useState } from 'react';
import type { BodyId } from '../../core/types';
import type { LabAnchor, LabStage } from '../../render/visuals/labLayers';
import type { LabScene } from '../scene';

export type Controller = NonNullable<LabScene['controller']>;
type Layers = typeof import('../../render/visuals/labLayers');

export interface StageHandle {
  readonly stage: LabStage;
  readonly layers: Layers;
  readonly controller: Controller;
  /** 以 `body` 為原點、+X 指向 `target`、單位＝body 半徑的座標架；找不到天體回傳 null。 */
  anchor(body: BodyId, target: BodyId): LabAnchor | null;
}

/**
 * 實驗舞台的生命週期：動態載入圖層模組、掛到既有場景根節點；離開頁面、換控制器或關閉時全部釋放。
 * `failed`＝模組載入失敗或場景沒有太陽節點（此時頁面退回 2D 內容）。
 */
export function useStage(c: Controller | null, active: boolean): { handle: StageHandle | null; failed: boolean } {
  const [handle, setHandle] = useState<StageHandle | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!c || !active) return undefined;
    let cancelled = false;
    let stage: LabStage | null = null;
    const root = c.getBodyGroup('sun')?.parent;
    if (!root) {
      setFailed(true);
      return undefined;
    }
    setFailed(false);
    import('../../render/visuals/labLayers').then(
      (layers) => {
        if (cancelled) return;
        stage = new layers.LabStage(root);
        const anchor = (body: BodyId, target: BodyId): LabAnchor | null => {
          const b = c.getBodyGroup(body);
          const t = c.getBodyGroup(target);
          const mesh = b?.getObjectByName(body);
          return b && t && mesh ? new layers.LabAnchor(b, t, mesh) : null;
        };
        setHandle({ stage, layers, controller: c, anchor });
      },
      () => {
        if (!cancelled) setFailed(true);
      },
    );
    return () => {
      cancelled = true;
      stage?.dispose();
      setHandle(null);
    };
  }, [c, active]);
  return { handle, failed };
}
