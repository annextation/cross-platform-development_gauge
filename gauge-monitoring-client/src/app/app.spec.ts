import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideRouter } from '@angular/router';
import { App } from './app';
import { decodeToken } from './core/auth';

describe('Контур', () => {
  beforeEach(async () => {
    sessionStorage.clear();
    await TestBed.configureTestingModule({
      imports: [App],
      providers: [provideHttpClient(), provideRouter([])],
    }).compileComponents();
  });

  it('показывает навигацию и вход гостю', async () => {
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    const page = fixture.nativeElement as HTMLElement;
    expect(page.querySelector('nav')?.textContent).toContain('Манометры');
    expect(page.querySelector('.account')?.textContent).toContain('Войти');
    expect(page.querySelector('.account')?.textContent).not.toContain('Выйти');
  });

  it('отклоняет повреждённый или истёкший токен', () => {
    expect(decodeToken('broken')).toBeNull();
    const expired = btoa(JSON.stringify({ exp: 1, name: 'user', role: 'Admin' }));
    expect(decodeToken(`header.${expired}.signature`)).toBeNull();
  });

  it('читает имя и роль действующего токена', () => {
    const payload = btoa(
      JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 60, name: 'user', role: 'User' }),
    );
    expect(decodeToken(`header.${payload}.signature`)?.role).toBe('User');
  });
});
