import type {
  BacktestResponse,
  CircuitDetailResponse,
  CircuitListResponse,
  HealthResponse,
  PredictionResponse,
  RaceDetail,
  RaceSummary,
  SeasonsResponse,
  SimulateRequest,
  TelemetryCompareResponse,
  TelemetryDriversResponse,
  TelemetryPaceResponse,
} from '../types/f1';

export class ApiError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/+$/, '');

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${API_BASE_URL}${url}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
  });

  if (!res.ok) {
    let detail = `Request failed (${res.status})`;
    try {
      const data = await res.json();
      if (typeof data?.detail === 'string') {
        detail = data.detail;
      } else if (typeof data?.message === 'string') {
        detail = data.message;
      }
    } catch {
      // keep status message
    }
    throw new ApiError(detail, res.status);
  }

  return res.json() as Promise<T>;
}

export const f1Api = {
  getHealth(signal?: AbortSignal) {
    return requestJson<HealthResponse>('/api/health', { signal });
  },

  getSeasons(signal?: AbortSignal) {
    return requestJson<SeasonsResponse>('/api/seasons', { signal });
  },

  getRaces(year: number, signal?: AbortSignal) {
    return requestJson<RaceSummary[]>(`/api/races/${year}`, { signal });
  },

  getRaceDetail(year: number, round: number, signal?: AbortSignal) {
    return requestJson<RaceDetail>(`/api/races/${year}/${round}`, { signal });
  },

  getPrediction(year: number, round: number, signal?: AbortSignal) {
    return requestJson<PredictionResponse>(`/api/predict/${year}/${round}`, { signal });
  },

  simulatePrediction(
    year: number,
    round: number,
    payload: SimulateRequest,
    signal?: AbortSignal
  ) {
    return requestJson<PredictionResponse>(`/api/predict/${year}/${round}/simulate`, {
      method: 'POST',
      body: JSON.stringify(payload),
      signal,
    });
  },

  getBacktest(year: number, signal?: AbortSignal) {
    return requestJson<BacktestResponse>(`/api/backtest/${year}`, { signal });
  },

  getTelemetryDrivers(
    year: number,
    round: number,
    session = 'Q',
    signal?: AbortSignal
  ) {
    const params = new URLSearchParams({ session });
    return requestJson<TelemetryDriversResponse>(
      `/api/telemetry/${year}/${round}/drivers?${params.toString()}`,
      { signal }
    );
  },

  getTelemetryCompare(
    year: number,
    round: number,
    driver1: string,
    driver2: string,
    session = 'Q',
    signal?: AbortSignal
  ) {
    const params = new URLSearchParams({ driver1, driver2, session });
    return requestJson<TelemetryCompareResponse>(
      `/api/telemetry/${year}/${round}/compare?${params.toString()}`,
      { signal }
    );
  },

  getTelemetryPace(
    year: number,
    round: number,
    session = 'R',
    signal?: AbortSignal
  ) {
    const params = new URLSearchParams({ session });
    return requestJson<TelemetryPaceResponse>(
      `/api/telemetry/${year}/${round}/pace?${params.toString()}`,
      { signal }
    );
  },

  fetchCircuits(signal?: AbortSignal) {
    return requestJson<CircuitListResponse>('/api/circuits', { signal });
  },

  fetchCircuitDetail(circuitId: string, signal?: AbortSignal) {
    return requestJson<CircuitDetailResponse>(
      `/api/circuits/${encodeURIComponent(circuitId)}`,
      { signal }
    );
  },
};

export const fetchCircuits = (signal?: AbortSignal) => f1Api.fetchCircuits(signal);
export const fetchCircuitDetail = (circuitId: string, signal?: AbortSignal) =>
  f1Api.fetchCircuitDetail(circuitId, signal);
