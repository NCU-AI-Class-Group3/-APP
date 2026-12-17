import { create } from 'zustand';
import type { LearningLevel } from './education/content';

/**
 * SpaceLab 教學狀態（獨立 store；不改共用 contracts 與 app/store）。
 * 進度只存在本機 localStorage（不上傳）；讀寫失敗時靜默降級為記憶體狀態。
 */
const KEY = 'spacelab.progress.v1';

export interface Progress {
  /** 已完成的實驗 id。 */
  readonly experiments: readonly string[];
  /** 已作答（自我記錄）的評量 id → 學生的文字作答。 */
  readonly answers: Readonly<Record<string, string>>;
}

function loadProgress(): Progress {
  try {
    const raw = typeof localStorage === 'undefined' ? null : localStorage.getItem(KEY);
    if (!raw) return { experiments: [], answers: {} };
    const p = JSON.parse(raw) as unknown;
    if (typeof p !== 'object' || p === null) return { experiments: [], answers: {} };
    const o = p as Record<string, unknown>;
    const experiments = Array.isArray(o.experiments) ? o.experiments.filter((x): x is string => typeof x === 'string') : [];
    const answers: Record<string, string> = {};
    if (typeof o.answers === 'object' && o.answers !== null) {
      for (const [k, v] of Object.entries(o.answers as Record<string, unknown>)) if (typeof v === 'string') answers[k] = v.slice(0, 2000);
    }
    return { experiments, answers };
  } catch {
    return { experiments: [], answers: {} };
  }
}

function saveProgress(p: Progress): void {
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(KEY, JSON.stringify(p));
  } catch {
    /* 儲存失敗（隱私模式／配額）：維持記憶體狀態 */
  }
}

interface LabState {
  readonly learningLevel: LearningLevel;
  readonly lowPower: boolean;
  readonly progress: Progress;
  setLearningLevel: (l: LearningLevel) => void;
  setLowPower: (v: boolean) => void;
  markExperiment: (id: string, done: boolean) => void;
  saveAnswer: (id: string, text: string) => void;
  resetProgress: () => void;
}

export const useLabStore = create<LabState>()((set, get) => ({
  learningLevel: 'basic',
  lowPower: false,
  progress: loadProgress(),
  setLearningLevel: (learningLevel) => set({ learningLevel }),
  setLowPower: (lowPower) => set({ lowPower }),
  markExperiment: (id, done) => {
    const cur = get().progress;
    const experiments = done ? [...new Set([...cur.experiments, id])] : cur.experiments.filter((x) => x !== id);
    const progress = { ...cur, experiments };
    saveProgress(progress);
    set({ progress });
  },
  saveAnswer: (id, text) => {
    const cur = get().progress;
    const answers = { ...cur.answers };
    if (text.trim() === '') delete answers[id];
    else answers[id] = text.slice(0, 2000);
    const progress = { ...cur, answers };
    saveProgress(progress);
    set({ progress });
  },
  resetProgress: () => {
    const progress: Progress = { experiments: [], answers: {} };
    saveProgress(progress);
    set({ progress });
  },
}));
