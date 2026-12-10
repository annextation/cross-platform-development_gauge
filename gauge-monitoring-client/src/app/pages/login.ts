import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { Auth } from '../core/auth';
import { errorMessage } from '../core/api';
@Component({
  selector: 'app-login',
  imports: [FormsModule, RouterLink],
  template: `
    <div class="login-layout">
      <div class="login-story">
        <span class="eyebrow">ДОСТУП К СИСТЕМЕ</span>
        <h1>
          Ваше рабочее
          <br />
          пространство.
        </h1>
        <p>
          Войдите, чтобы просматривать отчёты.
          <br />
          Администратор также может работать с приборами,
          <br />
          сеансами и распознаванием фотографий.
        </p>
        <div class="login-symbol" aria-hidden="true">◎</div>
      </div>
      <section class="panel login-panel">
        <h2>Вход в систему</h2>
        <p class="muted">Используйте учётную запись вашего backend.</p>
        @if (auth.user()) {
          <div class="notice">
            Вы уже вошли как {{ auth.user()?.name }}.
            <a routerLink="/">Вернуться к обзору</a>
          </div>
        }
        @if (error()) {
          <div class="error" role="alert">{{ error() }}</div>
        }
        <form #form="ngForm" (ngSubmit)="submit(form.valid ?? false)">
          <label>
            Логин
            <input
              name="login"
              [(ngModel)]="login"
              required
              maxlength="100"
              autocomplete="username"
              #loginField="ngModel"
              placeholder="Ваш логин"
            />
          </label>
          @if (loginField.invalid && (loginField.touched || form.submitted)) {
            <p class="field-error">Введите логин.</p>
          }
          <label>
            Пароль
            <div class="password">
              <input
                name="password"
                [(ngModel)]="password"
                required
                [type]="showPassword ? 'text' : 'password'"
                autocomplete="current-password"
                #passwordField="ngModel"
                placeholder="Ваш пароль"
              />
              <button
                type="button"
                (click)="showPassword = !showPassword"
                [attr.aria-label]="showPassword ? 'Скрыть пароль' : 'Показать пароль'"
              >
                {{ showPassword ? 'Скрыть' : 'Показать' }}
              </button>
            </div>
          </label>
          @if (passwordField.invalid && (passwordField.touched || form.submitted)) {
            <p class="field-error">Введите пароль.</p>
          }
          <button class="button" type="submit" [disabled]="busy()">
            {{ busy() ? 'Проверяем…' : 'Войти' }} →
          </button>
        </form>
        <p class="muted footnote">
          Доступ к действиям определяется ролью. Пароль не сохраняется в браузере.
        </p>
      </section>
    </div>
  `,
  styles: `
    .login-layout {
      display: grid;
      grid-template-columns: 1fr 440px;
      gap: 50px;
      align-items: center;
      min-height: 65vh;
    }
    .login-story h1 {
      font-size: 44px;
      line-height: 1.2;
      margin: 20px 0;
    }
    .login-story p {
      color: var(--muted);
    }
    .login-symbol {
      font-size: 150px;
      line-height: 1.3;
      color: #b1ccbb;
    }
    .login-panel {
      padding: 35px;
    }
    .login-panel form {
      display: grid;
      gap: 20px;
      margin-top: 25px;
    }
    .password {
      position: relative;
    }
    .password input {
      padding-right: 85px;
    }
    .password button {
      position: absolute;
      right: 9px;
      top: 13px;
      border: 0;
      background: none;
      font-size: 11px;
      color: var(--teal);
    }
    .footnote {
      font-size: 11px;
      margin: 22px 0 0;
    }
    .field-error {
      margin: 0;
    }
    @media (max-width: 1000px) {
      .login-layout {
        grid-template-columns: 1fr;
        max-width: 500px;
        margin: auto;
        gap: 20px;
      }
      .login-story h1 {
        font-size: 30px;
      }
      .login-symbol {
        display: none;
      }
    }
  `,
})
export class Login {
  auth = inject(Auth);
  private router = inject(Router);
  login = '';
  password = '';
  showPassword = false;
  busy = signal(false);
  error = signal('');
  async submit(valid: boolean) {
    if (!valid || !this.login.trim() || this.busy()) return;
    this.busy.set(true);
    this.error.set('');
    try {
      await this.auth.login(this.login.trim(), this.password);
      this.password = '';
      await this.router.navigate(['/']);
    } catch (e) {
      this.error.set(errorMessage(e));
    } finally {
      this.busy.set(false);
    }
  }
}
