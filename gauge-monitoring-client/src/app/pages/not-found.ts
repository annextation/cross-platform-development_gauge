import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';
@Component({
  selector: 'app-not-found',
  imports: [RouterLink],
  template: `
    <section class="empty">
      <span class="eyebrow">404</span>
      <h1>Страница не найдена</h1>
      <p>Проверьте адрес или вернитесь к обзору.</p>
      <a class="button" routerLink="/">На главную</a>
    </section>
  `,
})
export class NotFound {}
