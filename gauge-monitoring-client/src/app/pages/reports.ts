import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Api, errorMessage } from '../core/api';
import { Summary } from '../core/models';
@Component({
  selector: 'app-reports',
  imports: [FormsModule],
  template: `
    <div class="page-head">
      <div>
        <span class="eyebrow">АНАЛИТИКА</span>
        <h1>Сводка по приборам</h1>
        <p>Сеансы и накопленные измерения по каждому манометру.</p>
      </div>
      <button class="button ghost" (click)="load()" [disabled]="loading()">Обновить</button>
    </div>
    @if (error()) {
      <div class="error" role="alert">{{ error() }}</div>
    }
    <div class="metrics">
      <div class="metric">
        <small>Всего сеансов</small>
        <strong>{{ total('sessionCount') }}</strong>
      </div>
      <div class="metric">
        <small>Открытые сеансы</small>
        <strong>{{ total('openSessionCount') }}</strong>
      </div>
      <div class="metric">
        <small>Сохранённые измерения</small>
        <strong>{{ total('measurementCount') }}</strong>
      </div>
    </div>
    <div class="toolbar">
      <input
        aria-label="Поиск прибора"
        placeholder="Поиск по названию прибора…"
        [ngModel]="search()"
        (ngModelChange)="search.set($event)"
      />
      <select aria-label="Сортировка отчёта" [ngModel]="sort()" (ngModelChange)="sort.set($event)">
        <option value="name">По названию</option>
        <option value="count">Сначала больше измерений</option>
      </select>
    </div>
    @if (loading()) {
      <div class="loading">
        <span class="spinner"></span>
        Составляем отчёт…
      </div>
    } @else if (!filtered().length) {
      <div class="empty">
        <h2>Нет данных для отображения</h2>
        <p>Добавьте приборы или измените поиск.</p>
      </div>
    } @else {
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Манометр</th>
              <th>Сеансы</th>
              <th>Открытые</th>
              <th>Измерения</th>
              <th>Объём наблюдений</th>
            </tr>
          </thead>
          <tbody>
            @for (r of filtered(); track r.gaugeId) {
              <tr>
                <td>
                  <strong>{{ r.gaugeName }}</strong>
                  <div class="muted">#{{ r.gaugeId }}</div>
                </td>
                <td>{{ r.sessionCount }}</td>
                <td>
                  <span class="tag" [class.closed]="!r.openSessionCount">
                    {{ r.openSessionCount }}
                  </span>
                </td>
                <td>{{ r.measurementCount }}</td>
                <td>
                  <div class="bar">
                    <span [style.width.%]="(r.measurementCount / maxCount()) * 100"></span>
                  </div>
                </td>
              </tr>
            }
          </tbody>
        </table>
      </div>
    }
    <p class="result-count">
      Счётчики рассчитываются по сохранённым данным. Карточки выше показывают итоги по всем
      приборам.
    </p>
  `,
  styles: `
    .bar {
      width: 150px;
      height: 7px;
      background: #eef3ed;
      border-radius: 4px;
      overflow: hidden;
    }
    .bar span {
      display: block;
      height: 100%;
      background: #76a78a;
      border-radius: 4px;
    }
  `,
})
export class Reports {
  private api = inject(Api);
  rows = signal<Summary[]>([]);
  loading = signal(true);
  error = signal('');
  search = signal('');
  sort = signal('name');
  filtered = computed(() =>
    this.rows()
      .filter((r) => r.gaugeName.toLowerCase().includes(this.search().toLowerCase()))
      .sort((a, b) =>
        this.sort() === 'count'
          ? b.measurementCount - a.measurementCount
          : a.gaugeName.localeCompare(b.gaugeName, 'ru'),
      ),
  );
  constructor() {
    this.load();
  }
  total(key: 'sessionCount' | 'openSessionCount' | 'measurementCount') {
    return this.rows().reduce((sum, r) => sum + r[key], 0);
  }
  maxCount() {
    return Math.max(1, ...this.rows().map((r) => r.measurementCount));
  }
  async load() {
    this.loading.set(true);
    this.error.set('');
    try {
      this.rows.set(await this.api.summaries());
    } catch (e) {
      this.error.set(errorMessage(e));
    } finally {
      this.loading.set(false);
    }
  }
}
