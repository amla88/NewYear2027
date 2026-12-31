import { Component, computed, effect, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Game, MovieGuessWithPlayer, MoviePoster } from '../../../core/models';
import { PartyDataService } from '../../../core/party-data.service';

@Component({
  selector: 'app-movie-settings',
  templateUrl: './movie-settings.html',
  styleUrl: './movie-settings.scss',
  standalone: true,
  imports: [RouterLink],
})
export class MovieSettings {
  protected readonly data = inject(PartyDataService);

  protected readonly movieGame = computed(() => this.data.movieGame());
  protected readonly posters = computed(() => this.data.moviePosters());
  protected readonly reviews = computed(() => this.data.movieGuessesForReview());

  protected readonly moviePosterFile = signal<File | null>(null);
  protected readonly moviePosterYear = signal<2026 | 2027>(2026);
  protected readonly moviePosterTitle = signal<string>('');
  protected readonly moviePosterPoints = signal<number>(1);

  protected readonly editPosterFile = signal<{ posterId: string; file: File } | null>(null);

  protected readonly selectedPhase = signal<GamePhase>('open');

  constructor() {
    effect(() => {
      const g = this.movieGame();
      if (g) this.selectedPhase.set(g.phase);
    });
  }

  protected readonly phaseLabels = {
    open: 'Dépôts',
    voting: 'Vote',
    closed: 'Résultats',
    termine: 'Terminé',
  } as const;

  setPhase(phase: GamePhase): void {
    const g = this.movieGame();
    if (!g) return;
    this.data.setGamePhase(g.id, phase);
    this.selectedPhase.set(phase);
  }

  onMoviePosterFileSelected(event: Event): void {
    const file = (event.target as HTMLInputElement).files?.[0] ?? null;
    this.moviePosterFile.set(file);
  }

  onMoviePosterYearChange(event: Event): void {
    const value = (event.target as HTMLSelectElement).value as unknown as 2026 | 2027;
    this.moviePosterYear.set(value);
  }

  onMoviePosterTitleInput(event: Event): void {
    this.moviePosterTitle.set((event.target as HTMLInputElement).value);
  }

  onMoviePosterPointsInput(event: Event): void {
    this.moviePosterPoints.set(Number((event.target as HTMLInputElement).value) || 1);
  }

  async onUploadMoviePoster(event: Event): Promise<void> {
    event.preventDefault();
    const game = this.movieGame();
    if (!game) return;
    const file = this.moviePosterFile();
    if (!file) return;
    const title = this.moviePosterTitle().trim();
    if (!title) return;

    try {
      await this.data.uploadMoviePoster(game.id, file, this.moviePosterYear(), title, this.moviePosterPoints());
      this.moviePosterFile.set(null);
      this.moviePosterTitle.set('');
      this.moviePosterPoints.set(1);
    } catch (err) {
      alert(err instanceof Error ? err.message : "Erreur lors de l'ajout de l'affiche.");
    }
  }

  async onUpdateMoviePoster(posterId: string, year: 2026 | 2027, title: string, points: number): Promise<void> {
    const file = this.editPosterFile()?.posterId === posterId ? this.editPosterFile()?.file ?? undefined : undefined;
    try {
      await this.data.updateMoviePoster(posterId, { year, official_title: title.trim(), points }, file);
      this.editPosterFile.set(null);
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Erreur lors de la mise à jour.');
    }
  }

  async onDeleteMoviePoster(posterId: string, title: string): Promise<void> {
    if (!confirm(`Supprimer l'affiche « ${title} » ?`)) return;
    try {
      await this.data.deleteMoviePoster(posterId);
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Erreur lors de la suppression.');
    }
  }

  async onValidateMovieGuess(guessId: string, isCorrect: boolean, points: number | null): Promise<void> {
    try {
      await this.data.validateMovieGuess(guessId, isCorrect, points);
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Erreur lors de la validation.');
    }
  }

  private getMoviePoster(posterId: string): { year: 2026 | 2027; official_title: string; points: number } | undefined {
    return this.posters().find((p) => p.id === posterId);
  }

  async onEditPosterTitle(posterId: string, event: Event): Promise<void> {
    const title = (event.target as HTMLInputElement).value;
    const poster = this.getMoviePoster(posterId);
    if (!poster) return;
    await this.onUpdateMoviePoster(posterId, poster.year, title, poster.points);
  }

  async onEditPosterYear(posterId: string, event: Event): Promise<void> {
    const year = (event.target as HTMLSelectElement).value as unknown as 2026 | 2027;
    const poster = this.getMoviePoster(posterId);
    if (!poster) return;
    await this.onUpdateMoviePoster(posterId, year, poster.official_title, poster.points);
  }

  async onEditPosterPoints(posterId: string, event: Event): Promise<void> {
    const points = Number((event.target as HTMLInputElement).value) || 0;
    const poster = this.getMoviePoster(posterId);
    if (!poster) return;
    await this.onUpdateMoviePoster(posterId, poster.year, poster.official_title, points);
  }

  onEditPosterImageFileSelected(posterId: string, event: Event): void {
    const file = (event.target as HTMLInputElement).files?.[0] ?? null;
    if (!file) return;
    this.editPosterFile.set({ posterId, file });
  }

  guessStatus(guess: { is_correct: boolean | null; points: number | null; posterPoints?: number }): string {
    if (guess.is_correct === null) return 'En attente';
    if (guess.is_correct) return `Validé — ${guess.posterPoints ?? 1} pt`;
    return 'Incorrect — 0 pt';
  }
}

type GamePhase = 'open' | 'voting' | 'closed' | 'termine';
