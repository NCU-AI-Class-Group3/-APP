const API_BASE: string = import.meta.env.VITE_API_BASE ?? '/api';

export interface HealthResponse {
  status: 'ok';
  service: string;
  version: string;
  time_utc: string;
}

/** 呼叫後端 /health。後端為選用服務：失敗時回傳 null，前端基本功能不受影響。 */
export async function fetchHealth(signal?: AbortSignal): Promise<HealthResponse | null> {
  try {
    const res = await fetch(`${API_BASE}/health`, { signal });
    if (!res.ok) return null;
    const data = (await res.json()) as Partial<HealthResponse>;
    return data.status === 'ok' ? (data as HealthResponse) : null;
  } catch {
    return null;
  }
}
