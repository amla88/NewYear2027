import { Component, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { PartyDataService } from '../../../core/party-data.service';

@Component({
  selector: 'app-photo-scoring',
  templateUrl: './photo-scoring.html',
  styleUrl: './photo-scoring.scss',
  standalone: true,
  imports: [RouterLink],
})
export class PhotoScoring {
  protected readonly data = inject(PartyDataService);
  protected readonly route = inject(ActivatedRoute);
  protected readonly router = inject(Router);

  readonly slug = signal<string>('');
  readonly game = computed(() => this.data.games().find((g) => g.slug === this.slug()));
  readonly entries = computed(() => {
    const g = this.game();
    return g ? this.data.getPhotoEntriesForGame(g.id, true) : [];
  });

  protected readonly actionMessage = signal<string | null>(null);
  protected readonly actionError = signal<string | null>(null);

  constructor() {
    this.route.params.subscribe((p) => {
      this.slug.set(p['slug']);
      void this.data.loadAll();
    });
  }

  goBack(): void {
    this.router.navigate(['/admin']);
  }

  async updateScore(entryId: string, score: number): Promise<void> {
    this.actionError.set(null);
    try {
      await this.data.updatePhotoScore(entryId, score);
      this.actionMessage.set('Points mis à jour.');
      setTimeout(() => this.actionMessage.set(null), 2000);
    } catch (err) {
      this.actionError.set(err instanceof Error ? err.message : 'Erreur lors de la mise à jour.');
    }
  }

  onScoreChange(entryId: string, event: Event): void {
    const score = Number((event.target as HTMLInputElement).value) || 0;
    void this.updateScore(entryId, score);
  }
}
