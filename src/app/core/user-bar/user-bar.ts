import { Component, computed, inject } from '@angular/core';
import { Router } from '@angular/router';
import { PartyDataService } from '../party-data.service';

@Component({
  selector: 'app-user-bar',
  templateUrl: './user-bar.html',
  styleUrl: './user-bar.scss',
  standalone: true,
})
export class UserBar {
  protected readonly data = inject(PartyDataService);
  protected readonly router = inject(Router);

  protected readonly isAdminRoute = computed(() =>
    this.router.url.startsWith('/admin')
  );

  onPlayerChange(event: Event): void {
    const select = event.target as HTMLSelectElement;
    const playerId = select.value;
    if (playerId) {
      this.data.selectPlayer(playerId);
    }
  }

  onLogout(): void {
    this.data.logout();
  }
}
