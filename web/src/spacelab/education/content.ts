/**
 * SpaceLab 教材資料（SL-EDU 白名單匯出）。
 * 來源：`SpaceLab-Education-Pack.zip` 的 `retrieval_allowlist`（42 檔）經 `export_edu.py` 合併；
 * 評量只含題幹（`assessmentStems.json`），**不含答案、解析或評分規準**；AI 評估集完全不在前端。
 * 授權：教材為專案新撰內容，開源／出版授權尚待專案所有人指定（見 docs/spacelab/DATA_LICENSES.md）。
 */
import type { ScienceLevel } from '../../science';

export type LearningLevel = 'basic' | 'advanced' | 'derivation';
export const LEARNING_LEVEL_LABEL: Record<LearningLevel, string> = { basic: '基礎', advanced: '進階', derivation: '數學推導' };

export interface EduSource {
  readonly id: string;
  readonly title: string;
  readonly url?: string;
  readonly kind: string;
  readonly accessed: string;
  readonly license: string;
  readonly redistributed: boolean;
}

export interface EduEquation {
  readonly id: string;
  readonly module_id: string;
  readonly science_level: ScienceLevel;
  readonly display: string;
  readonly output: { readonly symbol: string; readonly unit: string };
  readonly variables: readonly { readonly symbol: string; readonly unit: string; readonly description: string }[];
  readonly derivation: string;
  readonly assumptions: readonly string[];
  readonly source_ids: readonly string[];
}

export interface EduTerm {
  readonly id: string;
  readonly module_id: string;
  readonly science_level: ScienceLevel;
  readonly zh: string;
  readonly en: string;
  readonly definition: string;
  readonly source_ids: readonly string[];
}

export interface EduModule {
  readonly id: string;
  readonly title: string;
  readonly science_level: ScienceLevel;
  readonly summary: string;
  readonly source_ids: readonly string[];
  readonly prerequisites: readonly string[];
  readonly objectives: readonly { readonly id: string; readonly text: string }[];
  readonly core_concepts: readonly string[];
  readonly levels: readonly { readonly level: LearningLevel; readonly text: string; readonly equation_ids: readonly string[] }[];
  readonly misconceptions: readonly { readonly claim: string; readonly correction: string }[];
  readonly observation_cases: readonly { readonly title: string; readonly description: string; readonly science_level: ScienceLevel; readonly data_included: boolean }[];
  readonly glossary_ids: readonly string[];
  readonly equation_ids: readonly string[];
  readonly lesson_ids: readonly string[];
  readonly experiment_ids: readonly string[];
}

export interface EduLesson {
  readonly id: string;
  readonly module_id: string;
  readonly title: string;
  readonly science_level: ScienceLevel;
  readonly experiment_ids: readonly string[];
  readonly learning_flow: readonly { readonly stage: string; readonly text: string }[];
}

export interface EduExperiment {
  readonly id: string;
  readonly module_id: string;
  readonly lesson_id: string;
  readonly title: string;
  readonly science_level: ScienceLevel;
  readonly steps: readonly string[];
  readonly expected_result: string;
  readonly student_task: string;
  readonly guiding_questions: readonly string[];
  readonly limitations: readonly string[];
  readonly fallback: { readonly type: string; readonly instructions: string };
}

export interface EduContent {
  readonly curriculum: { readonly id: string; readonly version: string; readonly title: string; readonly status: string };
  readonly sources: readonly EduSource[];
  readonly glossary: readonly EduTerm[];
  readonly equations: readonly EduEquation[];
  readonly modules: readonly EduModule[];
  readonly lessons: readonly EduLesson[];
  readonly experiments: readonly EduExperiment[];
}

export interface AssessmentStem {
  readonly id: string;
  readonly module_id: string;
  readonly science_level: ScienceLevel;
  readonly objective_ids: readonly string[];
  readonly type: string;
  readonly difficulty: string;
  readonly prompt: string;
}

let contentPromise: Promise<EduContent> | null = null;
let stemsPromise: Promise<readonly AssessmentStem[]> | null = null;

/** 動態載入（獨立 chunk；不進首屏）。 */
export function loadEduContent(): Promise<EduContent> {
  contentPromise ??= import('./data/content.json').then((m) => m.default as unknown as EduContent);
  return contentPromise;
}

export function loadAssessmentStems(): Promise<readonly AssessmentStem[]> {
  stemsPromise ??= import('./data/assessmentStems.json').then((m) => m.default as unknown as readonly AssessmentStem[]);
  return stemsPromise;
}
