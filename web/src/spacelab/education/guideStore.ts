import { create } from 'zustand';

/**
 * 課程帶入的實驗引導（E–L 17:00 輪）：從課程頁按「開始實驗」後，課程的步驟、任務與引導問題跟著進到同一個實驗頁。
 * 只記「哪個實驗、做到第幾步、預測寫了什麼」；實驗本身的狀態（世界事件、時間、參數）仍在原本的地方，不另開一份。
 * 存在 sessionStorage：重新整理後接續同一步；關閉分頁後不保留。
 */
export interface GuideState {
  readonly experimentId: string | null;
  readonly step: number;
  readonly prediction: string;
  start: (experimentId: string) => void;
  setStep: (n: number) => void;
  setPrediction: (t: string) => void;
  stop: () => void;
}

const KEY = 'spacelab.guide.v1';

function load(): { experimentId: string | null; step: number; prediction: string } {
  try {
    const p: unknown = JSON.parse(sessionStorage.getItem(KEY) ?? 'null');
    if (typeof p === 'object' && p !== null) {
      const o = p as Record<string, unknown>;
      if (typeof o.experimentId === 'string' && /^EXP-M[1-8]-[a-z]+$/.test(o.experimentId)) {
        return { experimentId: o.experimentId, step: typeof o.step === 'number' && o.step >= 0 && o.step < 50 ? Math.floor(o.step) : 0, prediction: typeof o.prediction === 'string' ? o.prediction.slice(0, 400) : '' };
      }
    }
  } catch {
    /* 無 sessionStorage 時只留在記憶體 */
  }
  return { experimentId: null, step: 0, prediction: '' };
}

function save(s: { experimentId: string | null; step: number; prediction: string }): void {
  try {
    if (s.experimentId === null) sessionStorage.removeItem(KEY);
    else sessionStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* ignore */
  }
}

export const useExperimentGuide = create<GuideState>()((set, get) => ({
  ...load(),
  start: (experimentId) => {
    // 同一個實驗再按一次「開始實驗」：接續原本的步驟，不重來
    const next = get().experimentId === experimentId ? { experimentId, step: get().step, prediction: get().prediction } : { experimentId, step: 0, prediction: '' };
    save(next);
    set(next);
  },
  setStep: (n) => {
    const next = { experimentId: get().experimentId, step: Math.max(0, Math.floor(n)), prediction: get().prediction };
    save(next);
    set(next);
  },
  setPrediction: (t) => {
    const next = { experimentId: get().experimentId, step: get().step, prediction: t.slice(0, 400) };
    save(next);
    set(next);
  },
  stop: () => {
    save({ experimentId: null, step: 0, prediction: '' });
    set({ experimentId: null, step: 0, prediction: '' });
  },
}));
