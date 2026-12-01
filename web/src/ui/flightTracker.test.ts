import { describe, expect, it } from 'vitest';
import { FlightTracker, type FlightRequest } from './flightTracker';

const flight = (bodyId: string, phase: 'started' | 'arrived' | 'cancelled' | 'failed', extra: Record<string, unknown> = {}) =>
  ({ type: 'flight' as const, bodyId, phase, ...extra });

describe('FlightTracker', () => {
  it('walks pending → running → arrived for the matching requestId', () => {
    const t = new FlightTracker();
    const seen: string[] = [];
    t.subscribe((r) => seen.push(r.status));
    t.begin('r1', 'mars', true);
    t.handle(flight('mars', 'started', { requestId: 'r1' }));
    t.handle(flight('mars', 'arrived', { requestId: 'r1' }));
    expect(seen).toEqual(['pending', 'running', 'arrived']);
    expect(t.get('r1')?.status).toBe('arrived');
  });

  it('a new request supersedes the old one; the old flight can never mark the new one arrived', () => {
    const t = new FlightTracker();
    t.begin('r1', 'mars', true);
    t.handle(flight('mars', 'started', { requestId: 'r1' }));
    t.begin('r2', 'jupiter', true);
    expect(t.get('r1')).toMatchObject({ status: 'cancelled', reason: 'superseded' });
    t.handle(flight('mars', 'arrived', { requestId: 'r1' })); // 遲到的舊事件
    expect(t.get('r1')?.status).toBe('cancelled');
    expect(t.get('r2')?.status).toBe('pending');
    t.handle(flight('jupiter', 'started', { requestId: 'r2' }));
    t.handle(flight('jupiter', 'arrived', { requestId: 'r2' }));
    expect(t.get('r2')?.status).toBe('arrived');
  });

  it('ignores events carrying someone else’s requestId', () => {
    const t = new FlightTracker();
    t.begin('r1', 'mars', true);
    t.handle(flight('mars', 'arrived', { requestId: 'other' }));
    expect(t.get('r1')?.status).toBe('pending');
  });

  it('falls back to flightId binding when the scene does not echo requestId (B’s current events)', () => {
    const t = new FlightTracker();
    t.begin('r1', 'mars', true);
    t.handle(flight('mars', 'started', { flightId: 7 }));
    expect(t.get('r1')?.status).toBe('running');
    t.begin('r2', 'venus', true); // r1 取代
    t.handle(flight('mars', 'arrived', { flightId: 7 })); // 舊飛行結果
    expect(t.get('r1')?.status).toBe('cancelled');
    expect(t.get('r2')?.status).toBe('pending');
    t.handle(flight('venus', 'started', { flightId: 8 }));
    t.handle(flight('venus', 'arrived', { flightId: 8 }));
    expect(t.get('r2')?.status).toBe('arrived');
  });

  it('records cancelled(user-input) and failed reasons', () => {
    const t = new FlightTracker();
    t.begin('r1', 'mars', true);
    t.handle(flight('mars', 'started', { requestId: 'r1' }));
    t.handle(flight('mars', 'cancelled', { requestId: 'r1', reason: 'user-input' }));
    expect(t.get('r1')).toMatchObject({ status: 'cancelled', reason: 'user-input' });
    t.begin('r2', 'mars', true);
    t.handle(flight('mars', 'failed', { requestId: 'r2', reason: 'unknown-body' }));
    expect(t.get('r2')).toMatchObject({ status: 'failed', reason: 'unknown-body' });
  });

  it('is mock (not arrived) when the scene is not live', () => {
    const t = new FlightTracker();
    const r: FlightRequest = t.begin('r1', 'mars', false);
    expect(r.status).toBe('mock');
  });

  it('whenSettled resolves on terminal state only', async () => {
    const t = new FlightTracker();
    t.begin('r1', 'mars', true);
    const p = t.whenSettled('r1');
    t.handle(flight('mars', 'started', { requestId: 'r1' }));
    t.handle(flight('mars', 'cancelled', { requestId: 'r1', reason: 'user-input' }));
    expect((await p).status).toBe('cancelled');
  });
});
