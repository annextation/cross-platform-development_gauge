import { Component, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Api, errorMessage } from '../core/api';
import { Gauge, Session } from '../core/models';
import { Auth } from '../core/auth';
@Component({
  selector: 'app-home',
  imports: [RouterLink],
  template: `
    <div class="page-head">
      <div>
        <span class="eyebrow">ПАНЕЛЬ НАБЛЮДЕНИЯ</span>
        <h1>Всё под контролем.</h1>
        <p>Приборы, фотографии и результаты измерений.</p>
      </div>
      <span class="tag">Визуальный контроль давления</span>
    </div>
    <section class="hero">
      <div>
        <span class="eyebrow">ИЗОБРАЖЕНИЕ → ДАННЫЕ</span>
        <h2>
          Показания манометра.
          <br />
          Без ручного считывания.
        </h2>
        <p>
          Загрузите фотографию, проверьте распознанное давление и сохраните результат в историю
          наблюдений.
        </p>
        <a class="button" [routerLink]="auth.isAdmin() ? '/recognition' : '/login'">
          {{ auth.isAdmin() ? 'Распознать фотографию' : 'Войти для распознавания' }}
          <span>↗</span>
        </a>
      </div>
      <div class="dial-art" aria-hidden="true">
        <svg viewBox="0 0 300 230">
          <circle cx="150" cy="125" r="97" fill="#f7faf6" stroke="#c5d9c8" stroke-width="12" />
          <path
            d="M77 163a82 82 0 1 1 146 0"
            fill="none"
            stroke="#327152"
            stroke-width="8"
            stroke-dasharray="3 12"
          />
          <path d="M150 125l46-48" stroke="#233e30" stroke-width="5" stroke-linecap="round" />
          <circle cx="150" cy="125" r="10" fill="#327152" />
          <text x="150" y="170" text-anchor="middle" font-size="13" fill="#75817b">МПа</text>
          <rect x="99" y="188" width="102" height="28" rx="8" fill="#e4eee2" />
        </svg>
        <span class="scan-line"></span>
      </div>
    </section>
    @if (error()) {
      <div class="error" role="alert">
        {{ error() }}
        <button class="button small ghost" (click)="load()">Повторить</button>
      </div>
    }
    <div class="metrics">
      <a class="metric" routerLink="/gauges">
        <small>Манометры</small>
        <strong>{{ loading() ? '—' : gauges().length }}</strong>
      </a>
      <a class="metric" routerLink="/sessions">
        <small>Сеансы наблюдения</small>
        <strong>{{ loading() ? '—' : sessions().length }}</strong>
      </a>
      <div class="metric">
        <small>Активные сеансы</small>
        <strong>{{ loading() ? '—' : activeCount() }}</strong>
      </div>
    </div>
    <div class="section-title">
      <h2>Начать работу</h2>
      <span class="muted">Три шага до результата</span>
    </div>
    <div class="cards steps">
      <a class="record-card" routerLink="/gauges">
        <span class="step">01</span>
        <h3>Добавьте манометр</h3>
        <p>Укажите шкалу прибора и допустимый диапазон давления.</p>
        <span>Открыть приборы →</span>
      </a>
      <a class="record-card" routerLink="/sessions">
        <span class="step">02</span>
        <h3>Откройте сеанс</h3>
        <p>Объедините измерения в период наблюдения с нужным интервалом.</p>
        <span>Перейти к сеансам →</span>
      </a>
      <a class="record-card" routerLink="/recognition">
        <span class="step">03</span>
        <h3>Загрузите фотографию</h3>
        <p>Получите показание и проверьте его перед сохранением.</p>
        <span>Распознать →</span>
      </a>
    </div>
  `,
  styles: `
    .hero {
      display: flex;
      align-items: center;
      gap: 30px;
      justify-content: space-between;
      background: #e7efe4;
      border: 1px solid #d6e2d2;
      border-radius: 14px;
      padding: 38px 42px;
      overflow: hidden;
    }
    .hero h2 {
      font-size: 34px;
      line-height: 1.25;
      letter-spacing: -1px;
      margin: 15px 0;
    }
    .hero p {
      max-width: 440px;
      color: #657561;
      margin-bottom: 25px;
    }
    .dial-art {
      position: relative;
      min-width: 260px;
      max-width: 340px;
      width: 40%;
      transform: rotate(-8deg);
    }
    .dial-art svg {
      width: 100%;
    }
    .scan-line {
      position: absolute;
      height: 1px;
      background: #72a280;
      left: 5%;
      right: 5%;
      top: 48%;
      box-shadow: 0 0 15px #8ab891;
    }
    .metric {
      text-decoration: none;
      color: inherit;
    }
    .steps a {
      text-decoration: none;
      color: inherit;
    }
    .steps p {
      color: var(--muted);
      font-size: 13px;
      margin: 0 0 16px;
    }
    .step {
      color: #93b3a0;
      font-size: 24px;
      font-weight: 800;
    }
    .steps a > span:last-child {
      color: var(--teal);
      font-size: 12px;
      margin-top: auto;
    }
    @media (max-width: 800px) {
      .hero {
        padding: 28px;
      }
      .hero h2 {
        font-size: 27px;
      }
      .dial-art {
        display: none;
      }
    }
  `,
})
export class Home {
  private api = inject(Api);
  auth = inject(Auth);
  gauges = signal<Gauge[]>([]);
  sessions = signal<Session[]>([]);
  loading = signal(true);
  error = signal('');
  constructor() {
    this.load();
  }
  activeCount() {
    return this.sessions().filter((s) => !s.endedAt).length;
  }
  async load() {
    this.loading.set(true);
    this.error.set('');
    try {
      const [g, s] = await Promise.all([this.api.gauges(), this.api.sessions()]);
      this.gauges.set(g);
      this.sessions.set(s);
    } catch (e) {
      this.error.set(errorMessage(e));
    } finally {
      this.loading.set(false);
    }
  }
}
