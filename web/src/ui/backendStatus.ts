import type { HealthResponse } from '../contracts/api';

export type BackendStatus = { state: 'checking' } | { state: 'offline' } | { state: 'online'; health: HealthResponse };
