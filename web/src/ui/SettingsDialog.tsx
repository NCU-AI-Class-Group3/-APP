import { useEffect, useRef } from 'react';
import { useUiStore } from './uiStore';

interface Props {
  open: boolean;
  onClose: () => void;
}

/** 設定對話框（原生 <dialog> modal：焦點限制於對話框內、Esc 關閉、關閉後焦點回到開啟鈕）。 */
export function SettingsDialog({ open, onClose }: Props) {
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
      <form method="dialog">
        <button type="submit">關閉</button>
      </form>
    </dialog>
  );
}
