import { Route } from '@angular/router';

export const appRoutes: Route[] = [
  {
    path: '',
    loadComponent: () => import('./pages/home').then((m) => m.Home),
  },
  {
    path: 'autentificare',
    title: 'Intră în cont',
    loadComponent: () => import('./pages/login').then((m) => m.Login),
  },
];
