import { Component, inject, signal, computed } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { DatePipe, DecimalPipe } from '@angular/common';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Api, errorMessage } from '../core/api';
import { Auth } from '../core/auth';
import { Gauge, Session, Measurement } from '../core/models';
type Kind = 'gauges' | 'sessions' | 'measurements';
interface Row {
  id: number;
  title: string;
  subtitle: string;
  first: number;
  second: number;
  status: string;
  time: string;
  raw: Gauge | Session | Measurement;
}
@Component({
  selector: 'app-catalog',
  imports: [FormsModule, DatePipe, DecimalPipe, RouterLink],
  templateUrl: './catalog.html',
})
export class Catalog {
  api = inject(Api);
  auth = inject(Auth);
  private route = inject(ActivatedRoute);
  kind = signal<Kind>('gauges');
  gauges = signal<Gauge[]>([]);
  sessions = signal<Session[]>([]);
  measurements = signal<Measurement[]>([]);
  loading = signal(false);
  busy = signal(false);
  error = signal('');
  success = signal('');
  search = signal('');
  status = signal('all');
  sort = signal('id');
  descending = signal(false);
  view = signal('table');
  selectedSession = signal(0);
  modal = signal(false);
  detail = signal<Row | null>(null);
  pendingDelete = signal<Row | null>(null);
  pendingComplete = signal<Row | null>(null);
  editing = signal(0);
  formError = signal('');
  private generation = 0;
  draft = {
    name: '',
    scaleMin: 0,
    scaleMax: 1.6,
    allowedMin: 0.2,
    allowedMax: 0.8,
    gaugeId: 0,
    measurementIntervalSeconds: 5,
    sessionId: 0,
    pressure: 0,
    confidence: 0.9,
    measuredAt: '',
  };
  title = computed(
    () =>
      ({ gauges: 'Манометры', sessions: 'Сеансы наблюдения', measurements: 'Измерения' })[
        this.kind()
      ],
  );
  subtitle = computed(
    () =>
      ({
        gauges: 'Приборы, шкалы и рабочие диапазоны давления.',
        sessions: 'Периоды наблюдения и интервалы измерений.',
        measurements: 'Результаты распознавания в выбранном сеансе.',
      })[this.kind()],
  );
  rows = computed<Row[]>(() => {
    let rows: Row[] = [];
    if (this.kind() === 'gauges')
      rows = this.gauges().map((g) => ({
        id: g.id,
        title: g.name,
        subtitle: `Манометр #${g.id}`,
        first: g.scaleMin,
        second: g.scaleMax,
        status: 'Прибор',
        time: '',
        raw: g,
      }));
    if (this.kind() === 'sessions')
      rows = this.sessions().map((s) => ({
        id: s.id,
        title: `Сеанс #${s.id}`,
        subtitle: this.gaugeName(s.gaugeId),
        first: s.measurementIntervalSeconds,
        second: s.gaugeId,
        status: s.endedAt ? 'Завершён' : 'Открыт',
        time: s.startedAt,
        raw: s,
      }));
    if (this.kind() === 'measurements')
      rows = this.measurements().map((m) => {
        const s = this.sessions().find((s) => s.id === m.sessionId);
        const g = this.gauges().find((g) => g.id === s?.gaugeId);
        return {
          id: m.id,
          title: `Измерение #${m.id}`,
          subtitle: g?.name ?? `Сеанс #${m.sessionId}`,
          first: m.pressure,
          second: m.confidence,
          status:
            g && (m.pressure < g.allowedMin || m.pressure > g.allowedMax) ? 'Вне нормы' : 'В норме',
          time: m.measuredAt,
          raw: m,
        };
      });
    const q = this.search().trim().toLocaleLowerCase();
    rows = rows.filter(
      (r) =>
        `${r.id} ${r.title} ${r.subtitle}`.toLocaleLowerCase().includes(q) &&
        (this.status() === 'all' || r.status === this.status()),
    );
    const key = this.sort();
    return rows.sort((a, b) => {
      let diff =
        key === 'title'
          ? a.title.localeCompare(b.title, 'ru')
          : key === 'first'
            ? a.first - b.first
            : key === 'time'
              ? Date.parse(a.time) - Date.parse(b.time)
              : a.id - b.id;
      return this.descending() ? -diff : diff;
    });
  });
  constructor() {
    this.route.data.pipe(takeUntilDestroyed()).subscribe((data) => {
      this.kind.set(data['kind']);
      this.search.set('');
      this.status.set('all');
      this.sort.set('id');
      this.modal.set(false);
      this.detail.set(null);
      this.error.set('');
      this.success.set('');
      this.selectedSession.set(Number(this.route.snapshot.queryParamMap.get('session')) || 0);
      this.load();
    });
  }
  gaugeName(id: number) {
    return this.gauges().find((g) => g.id === id)?.name ?? `Манометр #${id}`;
  }
  async load() {
    const generation = ++this.generation;
    this.loading.set(true);
    this.error.set('');
    try {
      const [gauges, sessions] = await Promise.all([this.api.gauges(), this.api.sessions()]);
      if (generation !== this.generation) return;
      this.gauges.set(gauges);
      this.sessions.set(sessions);
      if (this.kind() === 'measurements') {
        if (!sessions.some((s) => s.id === this.selectedSession()))
          this.selectedSession.set(sessions[0]?.id ?? 0);
        const data = this.selectedSession()
          ? await this.api.measurements(this.selectedSession())
          : [];
        if (generation !== this.generation) return;
        this.measurements.set(data);
      }
    } catch (e) {
      if (generation === this.generation) this.error.set(errorMessage(e));
    } finally {
      if (generation === this.generation) this.loading.set(false);
    }
  }
  async changeSession(value: number) {
    this.selectedSession.set(Number(value));
    await this.load();
  }
  order(key: string) {
    if (this.sort() === key) this.descending.update((v) => !v);
    else {
      this.sort.set(key);
      this.descending.set(false);
    }
  }
  asGauge(row: Row) {
    return row.raw as Gauge;
  }
  asMeasurement(row: Row) {
    return row.raw as Measurement;
  }
  invert = (value: boolean) => !value;
  asSession(row: Row) {
    return row.raw as Session;
  }
  openCreate() {
    this.editing.set(0);
    this.formError.set('');
    this.draft = {
      name: '',
      scaleMin: 0,
      scaleMax: 1.6,
      allowedMin: 0.2,
      allowedMax: 0.8,
      gaugeId: this.gauges()[0]?.id ?? 0,
      measurementIntervalSeconds: 5,
      sessionId: this.selectedSession() || this.sessions()[0]?.id || 0,
      pressure: 0,
      confidence: 0.9,
      measuredAt: this.localDate(new Date()),
    };
    this.modal.set(true);
  }
  openEdit(row: Row) {
    this.editing.set(row.id);
    this.formError.set('');
    if (this.kind() === 'gauges') Object.assign(this.draft, row.raw);
    else Object.assign(this.draft, row.raw);
    this.modal.set(true);
  }
  localDate(date: Date) {
    return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 19);
  }
  async inspect(row: Row) {
    this.busy.set(true);
    this.error.set('');
    try {
      const raw =
        this.kind() === 'gauges'
          ? await this.api.gauge(row.id)
          : this.kind() === 'sessions'
            ? await this.api.session(row.id)
            : await this.api.measurement(row.id);
      this.detail.set({ ...row, raw });
    } catch (e) {
      this.error.set(errorMessage(e));
    } finally {
      this.busy.set(false);
    }
  }
  async save(valid: boolean) {
    if (!valid || this.busy()) return;
    this.formError.set('');
    const d = this.draft;
    try {
      if (this.kind() === 'gauges') {
        if (!d.name.trim()) throw new Error('Введите название прибора.');
        if (
          ![d.scaleMin, d.scaleMax, d.allowedMin, d.allowedMax].every(Number.isFinite) ||
          d.scaleMin >= d.scaleMax ||
          d.allowedMin > d.allowedMax ||
          d.allowedMin < d.scaleMin ||
          d.allowedMax > d.scaleMax
        )
          throw new Error(
            'Проверьте границы: шкала должна возрастать, а рабочий диапазон — находиться внутри неё.',
          );
      }
      if (
        this.kind() === 'sessions' &&
        (!d.gaugeId ||
          !Number.isFinite(d.measurementIntervalSeconds) ||
          d.measurementIntervalSeconds <= 0)
      )
        throw new Error('Выберите прибор и укажите положительный интервал.');
      if (this.kind() === 'measurements') {
        if (
          !Number.isFinite(d.pressure) ||
          !Number.isFinite(d.confidence) ||
          d.confidence < 0 ||
          d.confidence > 1
        )
          throw new Error('Введите давление и уверенность от 0 до 1.');
        const s = this.sessions().find((s) => s.id === d.sessionId);
        const g = this.gauges().find((g) => g.id === s?.gaugeId);
        if (!s || !g) throw new Error('Выберите существующий сеанс.');
        if (d.pressure < g.scaleMin || d.pressure > g.scaleMax)
          throw new Error(`Давление должно быть от ${g.scaleMin} до ${g.scaleMax} МПа.`);
        if (!this.editing()) {
          const time = Date.parse(d.measuredAt);
          if (
            !Number.isFinite(time) ||
            time < Date.parse(s.startedAt) ||
            time > (s.endedAt ? Date.parse(s.endedAt) : Date.now())
          )
            throw new Error('Время измерения должно попадать в период сеанса и не быть в будущем.');
        }
      }
      this.busy.set(true);
      if (this.kind() === 'gauges') {
        if (this.editing()) await this.api.updateGauge(this.editing(), d);
        else
          await this.api.createGauge({
            name: d.name.trim(),
            scaleMin: d.scaleMin,
            scaleMax: d.scaleMax,
            allowedMin: d.allowedMin,
            allowedMax: d.allowedMax,
          });
      }
      if (this.kind() === 'sessions')
        await this.api.createSession(d.gaugeId, d.measurementIntervalSeconds);
      if (this.kind() === 'measurements') {
        if (this.editing())
          await this.api.updateMeasurement(this.editing(), d.pressure, d.confidence);
        else {
          await this.api.createMeasurement({
            sessionId: d.sessionId,
            measuredAt: new Date(d.measuredAt).toISOString(),
            pressure: d.pressure,
            confidence: d.confidence,
          });
          this.selectedSession.set(d.sessionId);
        }
      }
      this.modal.set(false);
      this.success.set('Данные сохранены.');
      await this.load();
    } catch (e) {
      this.formError.set(errorMessage(e));
    } finally {
      this.busy.set(false);
    }
  }
  async confirmDelete() {
    const row = this.pendingDelete();
    if (!row || this.busy()) return;
    this.busy.set(true);
    this.error.set('');
    try {
      await this.api.remove(this.kind(), row.id);
      this.pendingDelete.set(null);
      this.success.set('Запись удалена.');
      await this.load();
    } catch (e) {
      this.pendingDelete.set(null);
      this.error.set(errorMessage(e));
    } finally {
      this.busy.set(false);
    }
  }
  async confirmComplete() {
    const row = this.pendingComplete();
    if (!row || this.busy()) return;
    this.busy.set(true);
    try {
      await this.api.completeSession(row.id);
      this.pendingComplete.set(null);
      this.success.set('Сеанс завершён.');
      await this.load();
    } catch (e) {
      this.pendingComplete.set(null);
      this.error.set(errorMessage(e));
    } finally {
      this.busy.set(false);
    }
  }
}
