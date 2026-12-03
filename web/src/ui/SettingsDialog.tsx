import { useEffect, useRef, useState } from 'react';
import type { EphemerisProvider } from '../contracts/ephemeris';
import type { WebGLSupport } from '../render/webgl';
import type { BackendStatus } from './backendStatus';
import { useUiStore } from './uiStore';

interface Props {
  open: boolean;
  onClose: () => void;
  provider: EphemerisProvider;
  webgl: WebGLSupport;
  backend: BackendStatus;
  validatedRange?: string | null;
  sceneLive?: boolean;
}

/** 設定對話框（原生 <dialog> modal：焦點限制於對話框內、Esc 關閉、關閉後焦點回到開啟鈕）。 */
export function SettingsDialog({ open, onClose, provider, webgl, backend, validatedRange = null, sceneLive = false }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const reduceMotion = useUiStore((s) => s.reduceMotion);
  const setReduceMotion = useUiStore((s) => s.setReduceMotion);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  return (
    <dialog ref={ref} aria-labelledby="ui-set-h" onClose={onClose} className="ui-dialog">
      <h2 id="ui-set-h">設定</h2>
      <label>
        語言{' '}
        <select defaultValue="zh-TW">
          <option value="zh-TW">繁體中文</option>
          <option value="en" disabled>
            English（待擴充）
          </option>
        </select>
      </label>
      <label>
        <input type="checkbox" checked={reduceMotion} onChange={(e) => setReduceMotion(e.target.checked)} /> 減少動態效果
      </label>
      {open && <StatusList provider={provider} webgl={webgl} backend={backend} validatedRange={validatedRange} sceneLive={sceneLive} />}
      <form method="dialog">
        <button type="submit">關閉</button>
      </form>
    </dialog>
  );
}

function StatusList({ provider, webgl, backend, validatedRange, sceneLive }: Omit<Props, 'open' | 'onClose'>) {
  const [frames, setFrames] = useState(0);
  useEffect(() => {
    const id = window.setInterval(() => setFrames(window.__ASTRO_DEBUG__?.frames ?? 0), 1000);
    return () => window.clearInterval(id);
  }, []);
  return (
    <dl className="ui-status">
      <dt>WebGL</dt>
      <dd data-testid="webgl-status">{webgl.webgl2 ? 'WebGL 2' : 'WebGL 1'}</dd>
      <dt>GPU</dt>
      <dd>{webgl.renderer ?? '—'}</dd>
      <dt>已繪製幀數</dt>
      <dd data-testid="frame-count">{frames}</dd>
      <dt>星曆</dt>
      <dd data-testid="provider-id">{provider.id}</dd>
      <dt>星曆驗證範圍</dt>
      <dd data-testid="validated-range">{validatedRange ?? '未標示'}</dd>
      <dt>3D 場景</dt>
      <dd data-testid="scene-wired">{sceneLive ? '已接線（SceneController）' : '未接線（UI Mock 模式）'}</dd>
      <dt>後端</dt>
      <dd data-testid="backend-status">
        {backend.state === 'checking' && '檢查中…'}
        {backend.state === 'online' && `連線（${backend.health.service} v${backend.health.version}）`}
        {backend.state === 'offline' && '離線（前端仍可運作）'}
      </dd>
    </dl>
  );
}
