import { Component, computed, effect, inject, input, signal } from '@angular/core';
import { Game, MoviePosterWithGuess } from '../../../core/models';
import { PartyDataService } from '../../../core/party-data.service';

@Component({
  selector: 'app-movie-contest',
  templateUrl: './movie-contest.html',
  styleUrl: './movie-contest.scss',
})
export class MovieContest {
  protected readonly data = inject(PartyDataService);
  readonly game = input.required<Game>();

  protected readonly drafts = signal<Record<string, string>>({});
  protected readonly saving = signal<string | null>(null);
  protected readonly saveError = signal<string | null>(null);
  protected readonly saveMessage = signal<string | null>(null);

  protected readonly posters = computed<MoviePosterWithGuess[]>(() =>
    this.data.postersWithMyGuess()
  );

  protected readonly isClosed = computed(() => this.game().phase === 'closed');

  constructor() {
    effect(() => {
      const next: Record<string, string> = {};
      for (const p of this.posters()) {
        next[p.id] = p.guess?.proposal ?? '';
      }
      this.drafts.set(next);
      this.saveError.set(null);
      this.saveMessage.set(null);
    });
  }

  onDraftChange(posterId: string, event: Event): void {
    const value = (event.target as HTMLInputElement).value;
    this.drafts.update((d) => ({ ...d, [posterId]: value }));
    if (this.saveMessage()) this.saveMessage.set(null);
    if (this.saveError()) this.saveError.set(null);
  }

  async onSaveGuess(posterId: string): Promise<void> {
    const playerId = this.data.selectedPlayerId();
    if (!playerId) {
      this.saveError.set("Sélectionnez d'abord votre prénom sur l'écran d'accueil.");
      return;
    }
    const game = this.game();
    if (!game.is_open) {
      this.saveError.set('Ce jeu est actuellement fermé.');
      return;
    }
    const proposal = this.drafts()[posterId]?.trim();
    if (!proposal) {
      this.saveError.set('Merci de proposer un titre.');
      return;
    }

    this.saving.set(posterId);
    this.saveError.set(null);
    this.saveMessage.set(null);

    try {
      await this.data.saveMovieGuess(posterId, playerId, proposal);
      this.saveMessage.set('Proposition enregistrée ! 🎬');
      this.drafts.update((d) => ({ ...d, [posterId]: proposal }));
    } catch (err) {
      this.saveError.set(err instanceof Error ? err.message : "Impossible d'enregistrer votre proposition.");
    } finally {
      this.saving.set(null);
    }
  }

  guessStatusText(guess: { is_correct: boolean | null; points: number | null }): string {
    if (guess.is_correct === null) return 'En attente de validation';
    if (guess.is_correct) return `Validé — ${guess.points ?? 0} pt${(guess.points ?? 0) > 1 ? 's' : ''}`;
    return 'Incorrect';
  }

  getTeamName(teamId: string | null): string | null {
    return this.data.getTeamById(teamId)?.name ?? null;
  }

  onPlayerChange(event: Event): void {
    const select = event.target as HTMLSelectElement;
    this.data.selectPlayer(select.value);
  }
}
