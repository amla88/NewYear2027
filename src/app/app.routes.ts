import { Routes } from '@angular/router';
import { playerRequiredGuard } from './core/guards/player-required.guard';

export const routes: Routes = [
  {
    path: '',
    loadComponent: () => import('./pages/home/home').then((m) => m.Home),
    canActivate: [playerRequiredGuard],
  },
  {
    path: 'jeux',
    loadComponent: () => import('./pages/games/games').then((m) => m.Games),
    canActivate: [playerRequiredGuard],
  },
  {
    path: 'jeux/:slug',
    loadComponent: () => import('./pages/game-detail/game-detail').then((m) => m.GameDetail),
    canActivate: [playerRequiredGuard],
  },
  {
    path: 'classement',
    loadComponent: () => import('./pages/leaderboard/leaderboard').then((m) => m.Leaderboard),
  },
  {
    path: 'infos',
    loadComponent: () => import('./pages/infos/infos').then((m) => m.Infos),
    canActivate: [playerRequiredGuard],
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
    path: 'admin/game-settings/:slug',
    loadComponent: () => import('./pages/admin/game-settings/game-settings').then((m) => m.GameSettings),
  },
  {
    path: 'admin/photo-scoring/:slug',
    loadComponent: () => import('./pages/admin/photo-scoring/photo-scoring').then((m) => m.PhotoScoring),
  },
  {
    path: '**',
    redirectTo: '',
  },
];
