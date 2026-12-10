import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { Gauge, Session, Measurement, Summary, RecognitionResponse } from './models';
export function errorMessage(error: unknown): string {
  if (error instanceof HttpErrorResponse) {
    if (error.status === 0 || error.status === 502 || error.status === 504)
      return 'Нет соединения с сервером. Проверьте запуск backend и повторите запрос.';
    if (error.status === 401) return 'Сеанс входа истёк или данные входа неверны. Войдите снова.';
    if (error.status === 403) return 'Для этого действия нужны права администратора.';
    if (error.error?.message) return error.error.message;
    if (error.error?.errors) return Object.values(error.error.errors).flat().join(' ');
    if (error.status === 404) return 'Запись не найдена. Возможно, она уже удалена.';
    return 'Не удалось выполнить запрос. Повторите попытку.';
  }
  return error instanceof Error ? error.message : 'Неизвестная ошибка.';
}
@Injectable({ providedIn: 'root' })
export class Api {
  private http = inject(HttpClient);
  gauges = () => firstValueFrom(this.http.get<Gauge[]>('/api/gauges'));
  gauge = (id: number) => firstValueFrom(this.http.get<Gauge>(`/api/gauges/${id}`));
  sessions = () => firstValueFrom(this.http.get<Session[]>('/api/sessions'));
  session = (id: number) => firstValueFrom(this.http.get<Session>(`/api/sessions/${id}`));
  measurements = (id: number) =>
    firstValueFrom(this.http.get<Measurement[]>(`/api/sessions/${id}/measurements`));
  measurement = (id: number) =>
    firstValueFrom(this.http.get<Measurement>(`/api/measurements/${id}`));
  summaries = () => firstValueFrom(this.http.get<Summary[]>('/api/reports/gauges'));
  createGauge = (value: Omit<Gauge, 'id'>) =>
    firstValueFrom(this.http.post<Gauge>('/api/gauges', value));
  updateGauge = (id: number, value: { allowedMin: number; allowedMax: number }) =>
    firstValueFrom(this.http.patch<Gauge>(`/api/gauges/${id}/allowed-range`, value));
  createSession = (gaugeId: number, measurementIntervalSeconds: number) =>
    firstValueFrom(
      this.http.post<Session>('/api/sessions', { gaugeId, measurementIntervalSeconds }),
    );
  completeSession = (id: number) =>
    firstValueFrom(this.http.patch<Session>(`/api/sessions/${id}/complete`, {}));
  createMeasurement = (value: Omit<Measurement, 'id'>) =>
    firstValueFrom(this.http.post<Measurement>('/api/measurements', value));
  updateMeasurement = (id: number, pressure: number, confidence: number) =>
    firstValueFrom(
      this.http.patch<Measurement>(`/api/measurements/${id}/result`, { pressure, confidence }),
    );
  remove = (kind: string, id: number) =>
    firstValueFrom(this.http.delete<void>(`/api/${kind}/${id}`));
  recognize(file: File, gaugeId: number) {
    const form = new FormData();
    form.append('photo', file);
    form.append('gaugeId', String(gaugeId));
    return firstValueFrom(this.http.post<RecognitionResponse>('/api/recognition', form));
  }
}
