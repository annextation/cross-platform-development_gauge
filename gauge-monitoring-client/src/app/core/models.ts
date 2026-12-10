export interface Gauge {
  id: number;
  name: string;
  scaleMin: number;
  scaleMax: number;
  allowedMin: number;
  allowedMax: number;
}
export interface Session {
  id: number;
  gaugeId: number;
  measurementIntervalSeconds: number;
  startedAt: string;
  endedAt: string | null;
}
export interface Measurement {
  id: number;
  sessionId: number;
  measuredAt: string;
  pressure: number;
  confidence: number;
  gaugeId?: number;
  gaugeName?: string;
}
export interface Summary {
  gaugeId: number;
  gaugeName: string;
  sessionCount: number;
  openSessionCount: number;
  measurementCount: number;
}
export interface Recognition {
  pressure: number;
  confidence: number;
  box: number[];
  points: Record<string, number[]>;
}
export interface RecognitionResponse {
  readings: Recognition[];
  warnings: string[];
  width: number;
  height: number;
}
