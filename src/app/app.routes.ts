import { Routes } from '@angular/router';

export const routes: Routes = [
  {
    path: '',
    loadComponent: () => import('./pages/home/home').then((m) => m.Home),
  },
  {
    path: 'jeux',
    loadComponent: () => import('./pages/games/games').then((m) => m.Games),
  },
  {
    path: 'jeux/:slug',
    loadComponent: () => import('./pages/game-detail/game-detail').then((m) => m.GameDetail),
  },
  {
    path: 'infos',
    loadComponent: () => import('./pages/infos/infos').then((m) => m.Infos),
  },
  {
    path: 'admin',
    loadComponent: () => import('./pages/admin/admin').then((m) => m.Admin),
  },
  {
    path: 'admin/movie-settings',
    loadComponent: () => import('./pages/admin/movie-settings/movie-settings').then((m) => m.MovieSettings),
  },
  {
    path: '**',
    redirectTo: '',
  },
];
