/**
 * 多步驟導航計畫（K；純邏輯，不依賴 React，可單元測試）。
 *
 * 「帶我去木衛二，告訴我它繞誰運行，再帶我去母行星，最後回到原本的位置。」→ 前往 → 回答 → 前往 → 返回。
 * - 先列出整份計畫（預覽），使用者按「開始」才動；回答之後停下來讓人看完，按「繼續」才走下一步。
 * - 前往步驟只有收到場景真實的抵達事件才算完成；被取消或失敗就停止整份計畫，不往下走。
 * - 途中觀察對象被改成計畫以外的天體 → 計畫失效，不把使用者從新目標帶走。
 */
import type { SavedView, Trip } from '../world/navigation';
import type { IntentContext } from './intents';
import { findBody, GO, HANDS_OFF, QUESTION } from './intents';

export type StepKind = 'go' | 'ask' | 'back';
export type StepStatus = 'waiting' | 'running' | 'done' | 'stopped';
export interface PlanStep {
  readonly kind: StepKind;
  readonly bodyId: string;
  readonly text: string;
  readonly question?: string;
}

export type PlanState = 'preview' | 'running' | 'paused' | 'done' | 'cancelled' | 'failed' | 'invalid';

const BACK = /回到?(剛才|剛剛|原本|原來|之前|出發|一開始|起點)的?(位置|地方|視角|天體|行星|衛星|點)?/;
const PARENT = /^(它的?|這顆的?|牠的?)?(母行星|母體|母星|母天體|所屬行星)/;
const ASK = /告訴我|說明|解釋|介紹|問/;

/** 解析成計畫；不是「至少兩段導航，或導航與提問交錯三步以上」就回傳 null，交給單一動作的解析。 */
export function parsePlan(raw: string, ctx: IntentContext & { readonly parentOf: (id: string) => string | null; readonly nameOf: (id: string) => string }): PlanStep[] | null {
  const text = raw.trim();
  if (!text || text.length > 200 || !ctx.focusId || HANDS_OFF.test(text)) return null;
  const steps: PlanStep[] = [];
  let at = ctx.focusId;
  // 「再帶我去」「然後回到」之間沒有標點也要切開
  const clauses = text.replace(/(然後|接著|之後|最後|再)(?=.{0,3}(帶我|飛|去|回|告訴|前往))/g, '，').split(/[，,。；;！!\n]+|(?<=[?？])/).map((c) => c.trim()).filter(Boolean);
  for (const c of clauses) {
    if (BACK.test(c) && !GO.test(c)) {
      steps.push({ kind: 'back', bodyId: ctx.focusId, text: `返回出發前的位置（${ctx.nameOf(ctx.focusId)}，同一個角度與距離）` });
      at = ctx.focusId;
      continue;
    }
    const go = GO.exec(c);
    if (go) {
      const tail = c.slice(go.index + go[0].length);
      const id = PARENT.test(tail) ? ctx.parentOf(at) : findBody(tail, ctx.bodies);
      if (!id) return null;
      steps.push({ kind: 'go', bodyId: id, text: `前往${ctx.nameOf(id)}${PARENT.test(tail) ? `（${ctx.nameOf(at)}的母天體）` : ''}` });
      at = id;
      continue;
    }
    if (QUESTION.test(c) || ASK.test(c)) {
      const last = steps[steps.length - 1];
      const question = c.replace(/^(並|並且|請|順便)?(告訴我|跟我說)/, '');
      if (last?.kind === 'ask') steps[steps.length - 1] = { ...last, question: `${last.question} ${question}`, text: `${last.text}；${question}` };
      else steps.push({ kind: 'ask', bodyId: at, question, text: `回答：${question}` });
      continue;
    }
    return null; // 有看不懂的子句：不猜，交回一般流程
  }
  const moves = steps.filter((s) => s.kind !== 'ask').length;
  return moves >= 2 ? steps : null;
}

export interface PlanDeps {
  /** 開始前往；回傳航程結果（null＝沒有收到結果，不得當成抵達）。 */
  fly(step: PlanStep): Promise<{ readonly trip: Trip | null; readonly next?: string }>;
  back(view: SavedView | null, bodyId: string): Promise<{ readonly trip: Trip | null; readonly next?: string }>;
  ask(question: string): Promise<void>;
  onChange(): void;
}

export class PlanRun {
  state: PlanState = 'preview';
  index = 0;
  note = '';
  readonly status: StepStatus[];
  /** 計畫目前預期的觀察對象；不符就是使用者自己改看了別的地方。 */
  private expected: string;

  constructor(
    readonly steps: readonly PlanStep[],
    readonly origin: { readonly bodyId: string; readonly view: SavedView | null },
    private readonly deps: PlanDeps,
  ) {
    this.status = steps.map(() => 'waiting');
    this.expected = origin.bodyId;
  }

  get active(): boolean {
    return this.state === 'preview' || this.state === 'running' || this.state === 'paused';
  }

  /** 已經離開過出發點，可以復原。 */
  get moved(): boolean {
    return this.steps.some((s, i) => s.kind !== 'ask' && this.status[i] !== 'waiting');
  }

  /** 開始，或在回答之後繼續下一步。 */
  async advance(): Promise<void> {
    if (this.state !== 'preview' && this.state !== 'paused') return;
    this.state = 'running';
    while (this.state === 'running') {
      const i = this.index;
      const step = this.steps[i];
      if (!step) {
        this.state = 'done';
        break;
      }
      this.status[i] = 'running';
      if (step.kind !== 'ask') this.expected = step.bodyId;
      this.deps.onChange();
      if (step.kind === 'ask') await this.deps.ask(step.question ?? '');
      else {
        const { trip, next } = step.kind === 'go' ? await this.deps.fly(step) : await this.deps.back(this.origin.view, step.bodyId);
        if (!this.live()) return;
        const landed = trip?.status === 'arrived' || (trip?.status === 'cancelled' && trip.reason === 'scale-changed');
        if (!landed) {
          this.stop(trip === null || trip.status === 'failed' ? 'failed' : 'cancelled', trip === null ? '一直沒有收到抵達的結果，後面的步驟沒有執行。' : trip.reason === 'superseded' ? `途中改飛往${next ?? '別的目標'}，後面的步驟沒有執行。` : trip.status === 'failed' ? '場景無法飛往這個天體，後面的步驟沒有執行。' : '你中途接手了相機，沒有抵達；後面的步驟沒有執行。');
          return;
        }
      }
      if (!this.live()) return;
      this.status[i] = 'done';
      this.index = i + 1;
      // 剛回答完、後面還有要移動的步驟：停下來讓人看完
      if (step.kind === 'ask' && this.index < this.steps.length) this.state = 'paused';
    }
    this.deps.onChange();
  }

  private live(): boolean {
    return this.state === 'running';
  }

  cancel(): void {
    if (this.active) this.stop('cancelled', this.moved ? '已取消；畫面停在目前的位置。' : '已取消，世界狀態沒有改變。');
  }

  /** 觀察對象或頁面改變時呼叫。 */
  sceneChanged(focusId: string): void {
    if (this.active && focusId !== this.expected) this.stop('invalid', '計畫已失效：觀察對象被改成計畫以外的天體，剩下的步驟不會執行。需要的話請再說一次。');
  }

  private stop(state: PlanState, note: string): void {
    this.state = state;
    this.note = note;
    this.status.forEach((s, i) => {
      if (s === 'running') this.status[i] = 'stopped';
    });
    this.deps.onChange();
  }
}
