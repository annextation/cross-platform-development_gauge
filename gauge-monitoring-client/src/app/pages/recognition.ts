import { Component, inject, signal, OnDestroy } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { DecimalPipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { Api, errorMessage } from '../core/api';
import { Gauge, Session, RecognitionResponse, Recognition } from '../core/models';
@Component({
  selector: 'app-recognition',
  imports: [FormsModule, DecimalPipe, RouterLink],
  template: `
    <div class="page-head">
      <div>
        <span class="eyebrow">НЕЙРОСЕТЕВОЙ МОДУЛЬ</span>
        <h1>От фотографии к показанию</h1>
        <p>Выберите прибор, загрузите кадр и проверьте результат распознавания.</p>
      </div>
      <span class="tag">YOLO · Анализ изображения</span>
    </div>
    @if (error()) {
      <div class="error" role="alert">{{ error() }}</div>
    }
    @if (success()) {
      <div class="success" role="status">{{ success() }}</div>
    }
    <div class="split">
      <section class="panel">
        <div class="section-title">
          <h2>01 / Фотография</h2>
          <span class="muted">PNG, JPEG · до 10 МБ</span>
        </div>
        <label
          class="upload"
          [class.has-image]="preview()"
          (dragover)="$event.preventDefault()"
          (drop)="drop($event)"
        >
          <input
            type="file"
            accept="image/jpeg,image/png"
            [disabled]="busy()"
            (change)="choose($event)"
          />
          @if (preview()) {
            <img [src]="preview()" alt="Выбранная фотография манометра" />
          } @else {
            <span class="upload-icon">↥</span>
            <strong>Перетащите фотографию сюда</strong>
            <span>или нажмите, чтобы выбрать файл</span>
          }
        </label>
        @if (file) {
          <div class="file-info">
            <span>{{ file.name }} · {{ file.size / 1024 / 1024 | number: '1.1-1' }} МБ</span>
            <button class="link-button" [disabled]="busy()" (click)="clear()">Убрать</button>
          </div>
        }
        <p class="muted">
          Для точного считывания должны быть видны стрелка, центр и обе границы шкалы. Если приборов
          несколько, выберите нужный результат ниже.
        </p>
      </section>
      <section class="panel">
        <h2>02 / Параметры наблюдения</h2>
        <div class="fields">
          <label>
            Манометр
            <select [(ngModel)]="gaugeId" [disabled]="busy()" (ngModelChange)="resetResult()">
              <option [ngValue]="0" disabled>Выберите прибор</option>
              @for (g of gauges(); track g.id) {
                <option [ngValue]="g.id">{{ g.name }} · #{{ g.id }}</option>
              }
            </select>
          </label>
          @if (gauge(); as g) {
            <div class="scale-info">
              <span>
                Шкала
                <strong>{{ g.scaleMin }}–{{ g.scaleMax }} МПа</strong>
              </span>
              <span>
                Рабочий диапазон
                <strong>{{ g.allowedMin }}–{{ g.allowedMax }} МПа</strong>
              </span>
            </div>
          }
          <label>
            Сеанс для сохранения
            <select [(ngModel)]="sessionId" [disabled]="busy()">
              <option [ngValue]="0">Выберите сеанс</option>
              @for (s of matchingSessions(); track s.id) {
                <option [ngValue]="s.id">
                  #{{ s.id }} · {{ s.endedAt ? 'Завершён' : 'Открыт' }}
                </option>
              }
            </select>
          </label>
          <a routerLink="/sessions">Создать новый сеанс →</a>
          <label>
            Время фотографии (местное)
            <input type="datetime-local" step="1" [(ngModel)]="measuredAt" [disabled]="busy()" />
          </label>
          <button class="button" [disabled]="busy() || !file || !gaugeId" (click)="recognize()">
            {{ busy() ? 'Обрабатываем изображение…' : 'Распознать давление' }} ↗
          </button>
        </div>
        <p class="muted">
          Результаты сохраняются только после вашего подтверждения. Уверенность — оценка детектора,
          а не гарантия точности давления.
        </p>
      </section>
    </div>
    @if (busy()) {
      <div class="loading" role="status">
        <span class="spinner"></span>
        Модель анализирует изображение. Первый запуск может занять больше времени.
      </div>
    }
    @if (result(); as result) {
      <section class="results">
        <div class="section-title">
          <h2>03 / Результат</h2>
          <span class="muted">Распознано: {{ result.readings.length }}</span>
        </div>
        @for (w of result.warnings; track $index) {
          <p class="notice">{{ w }}</p>
        }
        @if (!result.readings.length) {
          <div class="empty">
            <h2>Не удалось получить показание</h2>
            <p>Попробуйте более чёткий снимок с полностью видимой шкалой.</p>
          </div>
        }
        <div class="cards">
          @for (r of result.readings; track $index) {
            <article class="record-card">
              <span class="tag" [class.warn]="outside(r)">
                {{ outside(r) ? 'Вне рабочего диапазона' : 'В рабочем диапазоне' }} · Прибор
                {{ $index + 1 }}
              </span>
              <div class="reading">
                {{ r.pressure | number: '1.0-3' }}
                <small>МПа</small>
              </div>
              <p class="muted">
                Уверенность детектора: {{ r.confidence * 100 | number: '1.0-1' }} %
              </p>
              <p class="muted">
                Область на фото: x {{ r.box[0] | number: '1.0-0' }}, y
                {{ r.box[1] | number: '1.0-0' }}
              </p>
              <button
                class="button"
                [disabled]="saving() || saved().includes($index) || !sessionId"
                (click)="save(r, $index)"
              >
                {{
                  saved().includes($index)
                    ? 'Сохранено ✓'
                    : saving()
                      ? 'Сохраняем…'
                      : 'Сохранить измерение'
                }}
              </button>
            </article>
          }
        </div>
      </section>
    }
  `,
  styles: `
    .fields {
      display: grid;
      gap: 18px;
    }
    .upload {
      position: relative;
      min-height: 320px;
      display: flex;
      align-items: center;
      justify-content: center;
      flex-direction: column;
      gap: 14px;
      border: 1.5px dashed #adc7b6;
      background: #f6faf5;
      border-radius: 10px;
      overflow: hidden;
      cursor: pointer;
      text-align: center;
      padding: 20px;
    }
    .upload input {
      position: absolute;
      inset: 0;
      opacity: 0;
      cursor: pointer;
      width: 100%;
      height: 100%;
      z-index: 1;
    }
    .upload:focus-within {
      outline: 3px solid #8fc7af;
    }
    .upload img {
      max-width: 100%;
      height: 320px;
      object-fit: contain;
    }
    .upload-icon {
      font-size: 40px;
      color: var(--teal);
    }
    .upload span:last-child {
      font-size: 12px;
      color: var(--muted);
    }
    .file-info {
      display: flex;
      justify-content: space-between;
      font-size: 12px;
      margin: 15px 0;
    }
    .scale-info {
      padding: 16px;
      background: #f1f6ef;
      display: grid;
      gap: 8px;
      font-size: 12px;
      border-radius: 7px;
    }
    .scale-info span {
      display: flex;
      justify-content: space-between;
      gap: 15px;
    }
    .results {
      margin-top: 32px;
    }
    .reading {
      font-size: 40px;
      letter-spacing: -1px;
      font-weight: 700;
    }
    .reading small {
      font-size: 15px;
      font-weight: 400;
    }
    .panel > p {
      font-size: 12px;
    }
  `,
})
export class RecognitionPage implements OnDestroy {
  private api = inject(Api);
  gauges = signal<Gauge[]>([]);
  sessions = signal<Session[]>([]);
  error = signal('');
  success = signal('');
  busy = signal(false);
  saving = signal(false);
  preview = signal('');
  result = signal<RecognitionResponse | null>(null);
  saved = signal<number[]>([]);
  file: File | null = null;
  gaugeId = 0;
  sessionId = 0;
  measuredAt = this.localNow();
  constructor() {
    this.load();
  }
  async load() {
    try {
      const [g, s] = await Promise.all([this.api.gauges(), this.api.sessions()]);
      this.gauges.set(g);
      this.sessions.set(s);
    } catch (e) {
      this.error.set(errorMessage(e));
    }
  }
  gauge() {
    return this.gauges().find((g) => g.id === this.gaugeId);
  }
  matchingSessions() {
    return this.sessions().filter((s) => s.gaugeId === this.gaugeId);
  }
  localNow() {
    const d = new Date();
    return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 19);
  }
  resetResult() {
    this.result.set(null);
    this.saved.set([]);
    this.sessionId = 0;
    this.success.set('');
  }
  choose(event: Event) {
    const input = event.target as HTMLInputElement;
    this.setFile(input.files?.[0]);
    input.value = '';
  }
  drop(event: DragEvent) {
    event.preventDefault();
    if (!this.busy()) this.setFile(event.dataTransfer?.files[0]);
  }
  setFile(file?: File) {
    if (!file) return;
    this.error.set('');
    if (!['image/jpeg', 'image/png'].includes(file.type)) {
      this.error.set('Выберите изображение PNG или JPEG.');
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      this.error.set('Размер фотографии не должен превышать 10 МБ.');
      return;
    }
    this.clear();
    this.file = file;
    this.preview.set(URL.createObjectURL(file));
    this.measuredAt = this.localNow();
  }
  clear() {
    if (this.preview()) URL.revokeObjectURL(this.preview());
    this.preview.set('');
    this.file = null;
    this.result.set(null);
    this.saved.set([]);
    this.success.set('');
  }
  async recognize() {
    if (!this.file || !this.gaugeId || this.busy()) return;
    this.busy.set(true);
    this.error.set('');
    this.result.set(null);
    this.saved.set([]);
    try {
      this.result.set(await this.api.recognize(this.file, this.gaugeId));
    } catch (e) {
      this.error.set(errorMessage(e));
    } finally {
      this.busy.set(false);
    }
  }
  outside(r: Recognition) {
    const g = this.gauge();
    return !!g && (r.pressure < g.allowedMin || r.pressure > g.allowedMax);
  }
  async save(r: Recognition, index: number) {
    if (this.saving() || this.saved().includes(index)) return;
    this.error.set('');
    const session = this.sessions().find(
      (s) => s.id === this.sessionId && s.gaugeId === this.gaugeId,
    );
    const time = Date.parse(this.measuredAt);
    if (
      !session ||
      !Number.isFinite(time) ||
      time < Date.parse(session.startedAt) ||
      time > (session.endedAt ? Date.parse(session.endedAt) : Date.now())
    ) {
      this.error.set('Выберите сеанс этого прибора и время фотографии внутри периода сеанса.');
      return;
    }
    this.saving.set(true);
    try {
      const m = await this.api.createMeasurement({
        sessionId: this.sessionId,
        measuredAt: new Date(time).toISOString(),
        pressure: r.pressure,
        confidence: r.confidence,
      });
      this.saved.update((list) => [...list, index]);
      this.success.set(`Измерение #${m.id} сохранено в сеансе #${m.sessionId}.`);
    } catch (e) {
      this.error.set(errorMessage(e));
    } finally {
      this.saving.set(false);
    }
  }
  ngOnDestroy() {
    if (this.preview()) URL.revokeObjectURL(this.preview());
  }
}
