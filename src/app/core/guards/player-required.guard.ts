import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { PartyDataService } from '../party-data.service';

export const playerRequiredGuard: CanActivateFn = (_route, state) => {
  const data = inject(PartyDataService);
  const router = inject(Router);

  const url = state.url;
  if (url === '/' || url.startsWith('/admin')) {
    return true;
  }

  if (!data.hasValidPlayerSelection()) {
    return router.parseUrl('/');
  }

  return true;
};
