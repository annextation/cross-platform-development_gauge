import { Injectable, signal, computed, inject } from '@angular/core';
import { HttpClient, HttpInterceptorFn, HttpErrorResponse } from '@angular/common/http';
import { Router, CanActivateFn } from '@angular/router';
import { firstValueFrom, catchError, throwError } from 'rxjs';
export function decodeToken(token: string): { name: string; role: string; exp: number } | null {
  try {
    const part = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    const payload = JSON.parse(
      new TextDecoder().decode(Uint8Array.from(atob(part), (c) => c.charCodeAt(0))),
    );
    return typeof payload.exp === 'number' && payload.exp * 1000 > Date.now() ? payload : null;
  } catch {
    return null;
  }
}
@Injectable({ providedIn: 'root' })
export class Auth {
  private http = inject(HttpClient);
  private router = inject(Router);
  private token = signal(sessionStorage.getItem('gauge-token') ?? '');
  user = computed(() => decodeToken(this.token()));
  isAdmin = computed(() => this.user()?.role === 'Admin');
  private timer?: ReturnType<typeof setTimeout>;
  constructor() {
    this.schedule();
  }
  accessToken() {
    return decodeToken(this.token()) ? this.token() : '';
  }
  async login(login: string, password: string) {
    const response = await firstValueFrom(
      this.http.post<{ accessToken: string }>('/api/auth/login', { login, password }),
    );
    if (!decodeToken(response.accessToken))
      throw new Error('Сервер вернул недействительный токен.');
    sessionStorage.setItem('gauge-token', response.accessToken);
    this.token.set(response.accessToken);
    this.schedule();
  }
  logout() {
    clearTimeout(this.timer);
    sessionStorage.removeItem('gauge-token');
    this.token.set('');
  }
  private schedule() {
    clearTimeout(this.timer);
    const user = decodeToken(this.token());
    if (user)
      this.timer = setTimeout(
        () => {
          this.logout();
          this.router.navigate(['/login']);
        },
        Math.max(0, user.exp * 1000 - Date.now()),
      );
    else this.logout();
  }
}
export const authInterceptor: HttpInterceptorFn = (req, next) => {
  const auth = inject(Auth);
  const token = auth.accessToken();
  const local = req.url.startsWith('/api/');
  return next(
    local && token ? req.clone({ setHeaders: { Authorization: `Bearer ${token}` } }) : req,
  ).pipe(
    catchError((error: HttpErrorResponse) => {
      if (local && error.status === 401 && !req.url.endsWith('/login')) auth.logout();
      return throwError(() => error);
    }),
  );
};
export const loginGuard: CanActivateFn = () =>
  inject(Auth).accessToken() ? true : inject(Router).createUrlTree(['/login']);
export const adminGuard: CanActivateFn = () => {
  const auth = inject(Auth);
  return auth.accessToken() && auth.isAdmin() ? true : inject(Router).createUrlTree(['/login']);
};
