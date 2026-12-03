import { useEffect } from 'react';
import { useAppStore } from './store';

/** 以 requestAnimationFrame 推進模擬時間（負責人：A）。單次最大步長 0.25 s，避免分頁切回時跳太遠。 */
export function useSimulationClock(): void {
  useEffect(() => {
    let last = performance.now();
    let id = requestAnimationFrame(function loop(now) {
      useAppStore.getState().tick(Math.min((now - last) / 1000, 0.25));
      last = now;
      id = requestAnimationFrame(loop);
    });
    return () => cancelAnimationFrame(id);
  }, []);
}
