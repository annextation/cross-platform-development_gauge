import { Routes } from '@angular/router';
import { adminGuard, loginGuard } from './core/auth';
export const routes: Routes = [
  {
    path: '',
    loadComponent: () => import('./pages/home').then((m) => m.Home),
    title: 'Обзор · Контур',
  },
  {
    path: 'login',
    loadComponent: () => import('./pages/login').then((m) => m.Login),
    title: 'Вход · Контур',
  },
  {
    path: 'gauges',
    loadComponent: () => import('./pages/catalog').then((m) => m.Catalog),
    data: { kind: 'gauges' },
    title: 'Манометры · Контур',
  },
  {
    path: 'sessions',
    loadComponent: () => import('./pages/catalog').then((m) => m.Catalog),
    data: { kind: 'sessions' },
    title: 'Сеансы · Контур',
  },
  {
    path: 'measurements',
    loadComponent: () => import('./pages/catalog').then((m) => m.Catalog),
    data: { kind: 'measurements' },
    title: 'Измерения · Контур',
  },
  {
    path: 'reports',
    canActivate: [loginGuard],
    loadComponent: () => import('./pages/reports').then((m) => m.Reports),
    title: 'Отчёты · Контур',
  },
  {
    path: 'recognition',
    canActivate: [adminGuard],
    loadComponent: () => import('./pages/recognition').then((m) => m.RecognitionPage),
    title: 'Распознавание · Контур',
  },
  {
    path: '**',
    loadComponent: () => import('./pages/not-found').then((m) => m.NotFound),
    title: 'Страница не найдена · Контур',
  },
];
