import { Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { PartyDataService } from '../../core/party-data.service';
import { PhotoEntry } from '../../core/models';

@Component({
  selector: 'app-leaderboard',
  imports: [RouterLink],
  templateUrl: './leaderboard.html',
  styleUrl: './leaderboard.scss',
})
export class Leaderboard {
  protected readonly data = inject(PartyDataService);
  protected readonly lightboxUrl = signal<string | null>(null);
  protected readonly lightboxCaption = signal<string>('');

  protected readonly photoByPlayer = computed(() => {
    const map = new Map<string, PhotoEntry>();
    const photoGameIds = new Set(
      this.data.games().filter((g) => g.game_type === 'photo').map((g) => g.id)
    );
    for (const entry of this.data.photoEntries()) {
      if (!photoGameIds.has(entry.game_id)) continue;
      if (!map.has(entry.player_id)) map.set(entry.player_id, entry);
    }
    return map;
  });

  openLightbox(url: string, caption: string): void {
    this.lightboxUrl.set(url);
    this.lightboxCaption.set(caption);
  }

  closeLightbox(): void {
    this.lightboxUrl.set(null);
    this.lightboxCaption.set('');
  }

  formatPoints(value: number): string {
    return `${value} pt${Math.abs(value) > 1 ? 's' : ''}`;
  }
}