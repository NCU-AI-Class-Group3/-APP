import type { FlightReason } from '../contracts/scene';
import type { BodyId } from '../core/types';
import type { BridgeEvent } from './sceneBridge';

/**
 * 飛行狀態追蹤（負責人：D）。把「某一次 focus 指令」對應到場景回報的飛行事件。
 *
 * 狀態：pending（已送出、場景尚未回報 started）→ running → arrived | cancelled | failed；
 * 場景尚未接線時為 mock（只切換焦點，沒有任何鏡頭飛行）。
 * 只有同一個 requestId 的 `arrived` 才算抵達；新的 begin 會把舊的未完成請求標為 cancelled(superseded)，
 * 因此舊飛行的結果永遠不會被誤認為新飛行完成。
 */
export type FlightRequestStatus = 'pending' | 'running' | 'arrived' | 'cancelled' | 'failed' | 'mock';

export interface FlightRequest {
  readonly requestId: string;
  readonly bodyId: BodyId;
  readonly status: FlightRequestStatus;
  readonly reason?: FlightReason | 'timeout' | 'superseded';
}

const TERMINAL: ReadonlySet<FlightRequestStatus> = new Set(['arrived', 'cancelled', 'failed', 'mock']);
export const isTerminal = (s: FlightRequestStatus): boolean => TERMINAL.has(s);

interface Entry {
  req: FlightRequest;
  flightId: number | null;
  timer: ReturnType<typeof setTimeout> | null;
}

export interface FlightTrackerOptions {
  /** 場景在此時間內都沒回報 started 視為失敗（毫秒）。預設 5000。 */
  readonly startTimeoutMs?: number;
}

export class FlightTracker {
  private readonly entries = new Map<string, Entry>();
  private order: string[] = [];
  private listeners = new Set<(r: FlightRequest) => void>();
  private counter = 0;
  private readonly startTimeoutMs: number;

  constructor(options: FlightTrackerOptions = {}) {
    this.startTimeoutMs = options.startTimeoutMs ?? 5000;
  }

  subscribe(listener: (r: FlightRequest) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  newRequestId(): string {
    this.counter += 1;
    return `ui-${this.counter}-${Math.random().toString(36).slice(2, 8)}`;
  }

  get(requestId: string): FlightRequest | undefined {
    return this.entries.get(requestId)?.req;
  }

  /** 開始追蹤一次 focus 指令。live=false（場景未接線）時立即標為 mock。 */
  begin(requestId: string, bodyId: BodyId, live: boolean): FlightRequest {
    // 取代：舊的未完成請求不會再被視為進行中。
    for (const id of this.order) {
      const e = this.entries.get(id);
      if (e && !isTerminal(e.req.status)) this.set(e, { status: 'cancelled', reason: 'superseded' });
    }
    const entry: Entry = { req: { requestId, bodyId, status: live ? 'pending' : 'mock' }, flightId: null, timer: null };
    this.entries.set(requestId, entry);
    this.order = [...this.order, requestId].slice(-20);
    if (live) {
      entry.timer = setTimeout(() => {
        if (entry.req.status === 'pending') this.set(entry, { status: 'failed', reason: 'timeout' });
      }, this.startTimeoutMs);
    }
    this.emit(entry.req);
    return entry.req;
  }

  /** 場景事件入口。 */
  handle(event: BridgeEvent): void {
    if (event.type !== 'flight') return;
    const entry = this.match(event);
    if (!entry || isTerminal(entry.req.status)) return;
    if (event.flightId !== undefined && entry.flightId === null) entry.flightId = event.flightId;
    switch (event.phase) {
      case 'started':
        this.set(entry, { status: 'running' });
        break;
      case 'arrived':
        this.set(entry, { status: 'arrived' });
        break;
      case 'cancelled':
        this.set(entry, { status: 'cancelled', ...(event.reason ? { reason: event.reason } : {}) });
        break;
      case 'failed':
        this.set(entry, { status: 'failed', ...(event.reason ? { reason: event.reason } : {}) });
        break;
    }
  }

  private match(event: Extract<BridgeEvent, { type: 'flight' }>): Entry | undefined {
    // 1) 事件帶 requestId：只認該請求（其他 requestId＝不是我們發出的，忽略）。
    if (event.requestId) return this.entries.get(event.requestId);
    // 2) 退回：以 flightId 綁定；尚未綁定的最新請求在同天體的 started 事件綁定。
    if (event.flightId !== undefined) {
      for (const id of [...this.order].reverse()) {
        const e = this.entries.get(id);
        if (e?.flightId === event.flightId) return e;
      }
      if (event.phase === 'started') {
        for (const id of [...this.order].reverse()) {
          const e = this.entries.get(id);
          if (e && e.flightId === null && !isTerminal(e.req.status) && e.req.bodyId === event.bodyId) return e;
        }
      }
      return undefined;
    }
    // 3) 沒有任何識別碼：只在最新且未完成、同天體的請求上生效。
    const latest = this.entries.get(this.order[this.order.length - 1] ?? '');
    return latest && latest.req.bodyId === event.bodyId ? latest : undefined;
  }

  private set(entry: Entry, patch: Partial<Pick<FlightRequest, 'status' | 'reason'>>): void {
    entry.req = { ...entry.req, ...patch };
    if (entry.timer && (entry.req.status !== 'pending')) {
      clearTimeout(entry.timer);
      entry.timer = null;
    }
    this.emit(entry.req);
  }

  private emit(r: FlightRequest): void {
    for (const l of [...this.listeners]) l(r);
  }

  /** 等待某請求到達終止狀態。 */
  whenSettled(requestId: string): Promise<FlightRequest> {
    const cur = this.get(requestId);
    if (cur && isTerminal(cur.status)) return Promise.resolve(cur);
    return new Promise((resolve) => {
      const off = this.subscribe((r) => {
        if (r.requestId === requestId && isTerminal(r.status)) {
          off();
          resolve(r);
        }
      });
    });
  }

  dispose(): void {
    for (const e of this.entries.values()) if (e.timer) clearTimeout(e.timer);
    this.listeners.clear();
  }
}
