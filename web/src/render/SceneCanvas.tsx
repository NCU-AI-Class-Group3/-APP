import { useEffect, useRef } from 'react';
import type { SceneViewProps } from '../contracts/scene';
import type { BodyId } from '../core/types';
import { RenderSceneController } from './sceneController';
import type { RenderSceneEvent } from './sceneLogic';

export type { RenderDebugInfo, SceneDebugInfo } from './sceneDebug';

/**
 * React 宿主（負責人：B）。`SceneViewProps`（A 的契約）完全相容；另有選填的延伸 props，
 * 由 A 的 App／D 的 UI 在契約定案後選用：
 * - `selectedId`：選取高亮（A 草案 `SceneFrameInput.selectedId`）。
 * - `onSceneEvent`：場景事件（flight started／arrived／cancelled／failed、loadState、cameraMode）。
 * - `onController`：取得控制器以呼叫 `command()`（相機模式、飛行速度、軌道／標籤顯示、重設相機）。
 * - `reducedMotion`：減少動態效果時 flyTo 直接到位（Issue #11 項目 7）。
 * 運算與渲染全在與 React 無關的 `RenderSceneController`；本元件只負責建立／掛載／銷毀與把 props 轉成 `update()`。
 */
export interface SceneCanvasProps extends SceneViewProps {
  readonly selectedId?: BodyId | null;
  /** 目前焦點的 focus 指令 requestId（store 的 focusRequestId），場景會在 flight 事件帶回。 */
  readonly focusRequestId?: string | null;
  readonly onSceneEvent?: (event: RenderSceneEvent) => void;
  readonly onController?: (controller: RenderSceneController | null) => void;
  readonly reducedMotion?: boolean;
}

export function SceneCanvas(props: SceneCanvasProps) {
  const { provider, jdTdb, focusId, scaleMode, selectedId, reducedMotion, focusRequestId } = props;
  const hostRef = useRef<HTMLDivElement>(null);
  const controllerRef = useRef<RenderSceneController | null>(null);
  const propsRef = useRef(props);
  useEffect(() => {
    propsRef.current = props;
  });

  // 建立／銷毀：Strict Mode 的「掛載→卸載→再掛載」每次都建立全新的 canvas 與 controller（dispose 後的實例不重用）。
  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const canvas = document.createElement('canvas');
    canvas.setAttribute('data-testid', 'scene-canvas');
    Object.assign(canvas.style, { width: '100%', height: '100%', display: 'block' });
    const labels = document.createElement('div');
    Object.assign(labels.style, { position: 'absolute', inset: '0', overflow: 'hidden', pointerEvents: 'none' });
    host.append(canvas, labels);

    const c = new RenderSceneController({ provider });
    const unsubscribe = c.subscribeAll((e) => {
      if (e.type === 'select') propsRef.current.onSelectBody?.(e.bodyId);
      propsRef.current.onSceneEvent?.(e);
    });
    c.setLabelContainer(labels);
    const p = propsRef.current;
    c.update({
      jdTdb: p.jdTdb,
      focusId: p.focusId,
      focusRequestId: p.focusRequestId ?? null,
      selectedId: p.selectedId ?? null,
      scaleMode: p.scaleMode,
      reducedMotion: !!p.reducedMotion,
    });
    c.mount(canvas);
    const fit = () => {
      const r = host.getBoundingClientRect();
      c.resize(r.width, r.height, window.devicePixelRatio);
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(host);

    controllerRef.current = c;
    p.onController?.(c);
    return () => {
      ro.disconnect();
      unsubscribe();
      c.dispose();
      canvas.remove();
      labels.remove();
      controllerRef.current = null;
      propsRef.current.onController?.(null);
    };
  }, [provider]);

  // 每次 props 改變（含時鐘每幀）把最新狀態交給場景；update() 對相同輸入冪等。
  useEffect(() => {
    controllerRef.current?.update({
      jdTdb,
      focusId,
      focusRequestId: focusRequestId ?? null,
      selectedId: selectedId ?? null,
      scaleMode,
      reducedMotion: !!reducedMotion,
    });
  });

  return <div ref={hostRef} className="scene-host" style={{ position: 'relative', width: '100%', height: '100%' }} />;
}
