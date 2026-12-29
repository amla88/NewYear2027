import { Component, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { GameMode, GamePhase, MovieGuessWithPlayer, MoviePoster } from '../../core/models';
import { PartyDataService } from '../../core/party-data.service';

type AdminTab = 'responses' | 'leaderboard' | 'games' | 'teams' | 'players' | 'movies';

@Component({
  selector: 'app-admin',
  imports: [DatePipe],
  templateUrl: './admin.html',
  styleUrl: './admin.scss',
})
export class Admin {
  protected readonly data = inject(PartyDataService);

  protected readonly pinInput = signal<string>('');
  protected readonly pinError = signal<string | null>(null);
  protected readonly activeTab = signal<AdminTab>('responses');

  protected readonly filterGameId = signal<string>('');
  protected readonly filterTeamId = signal<string>('');
  protected readonly filterPlayerId = signal<string>('');

  protected readonly newTeamName = signal<string>('');
  protected readonly newTeamColor = signal<string>('#e8c670');
  protected readonly newPlayerName = signal<string>('');
  protected readonly newPlayerTeamId = signal<string>('');

  protected readonly actionMessage = signal<string | null>(null);
  protected readonly actionError = signal<string | null>(null);

  protected readonly teamColors = ['#e8c670', '#a78bfa', '#38bdf8', '#4ade80', '#fb7185', '#fb923c'];

  protected readonly moviePosterFile = signal<File | null>(null);
  protected readonly moviePosterYear = signal<2026 | 2027>(2026);
  protected readonly moviePosterTitle = signal<string>('');
  protected readonly moviePosterPoints = signal<number>(1);

  protected readonly movieGame = computed(() => this.data.movieGame());

  protected readonly filteredSubmissions = computed(() => {
    const gameId = this.filterGameId();
    const teamId = this.filterTeamId();
    const playerId = this.filterPlayerId();
    const gamesMap = new Map(this.data.games().map((g) => [g.id, g]));
    const playersMap = this.data.playersById();
    const teamsMap = this.data.teamsById();
    const questionsMap = new Map(this.data.questions().map((q) => [q.id, q]));

    return this.data
      .submissions()
      .filter((s) => {
        if (gameId && s.game_id !== gameId) return false;
        if (playerId && s.player_id !== playerId) return false;
        if (teamId) {
          const isTeamMatch = s.team_id === teamId;
          const playerTeamMatch = playersMap.get(s.player_id)?.team_id === teamId;
          if (!isTeamMatch && !playerTeamMatch) return false;
        }
        return true;
      })
      .map((sub) => {
        const isTeamShared = sub.participant_key.startsWith('team:') && sub.team_id !== null;
        return {
          sub,
          isTeamShared,
          game: gamesMap.get(sub.game_id),
          player: playersMap.get(sub.player_id),
          team: sub.team_id ? teamsMap.get(sub.team_id) : undefined,
          question: questionsMap.get(sub.question_id),
        };
      })
      .sort((a, b) => b.sub.updated_at.localeCompare(a.sub.updated_at));
  });

  onPinSubmit(event: Event): void {
    event.preventDefault();
    const ok = this.data.unlockAdmin(this.pinInput());
    if (ok) {
      this.pinError.set(null);
      this.pinInput.set('');
    } else {
      this.pinError.set('Code PIN incorrect.');
    }
  }

  onTextInput(target: 'pin' | 'teamName' | 'playerName', event: Event): void {
    const value = (event.target as HTMLInputElement).value;
    if (target === 'pin') this.pinInput.set(value);
    if (target === 'teamName') this.newTeamName.set(value);
    if (target === 'playerName') this.newPlayerName.set(value);
  }

  onSelectChange(
    target: 'filterGame' | 'filterTeam' | 'filterPlayer' | 'newPlayerTeam',
    event: Event
  ): void {
    const value = (event.target as HTMLSelectElement).value;
    if (target === 'filterGame') this.filterGameId.set(value);
    if (target === 'filterTeam') this.filterTeamId.set(value);
    if (target === 'filterPlayer') this.filterPlayerId.set(value);
    if (target === 'newPlayerTeam') this.newPlayerTeamId.set(value);
  }

  setTab(tab: AdminTab): void {
    this.activeTab.set(tab);
    this.actionError.set(null);
    this.actionMessage.set(null);
  }

  getTeamMemberNames(teamId: string): string {
    return this.data
      .getTeamMembers(teamId)
      .map((p) => p.name)
      .join(', ');
  }

  async refresh(): Promise<void> {
    await this.data.loadAll();
  }

  async setPhase(gameId: string, phase: GamePhase): Promise<void> {
    const current = this.data.games().find((g) => g.id === gameId);
    if (current?.phase === phase) return;

    this.actionError.set(null);
    this.actionMessage.set(null);
    try {
      await this.data.setGamePhase(gameId, phase);
      const labels: Record<GamePhase, string> = {
        open: 'Dépôts de photos ouverts. Les joueurs peuvent encore changer leur photo.',
        voting: 'Vote ouvert. Les photos sont visibles et ne peuvent plus être modifiées.',
        closed: 'Concours terminé. Le classement des photos est visible.',
      };
      this.actionMessage.set(labels[phase]);
    } catch (err) {
      this.actionError.set(err instanceof Error ? err.message : 'Erreur lors du changement de phase.');
    }
  }

  async toggleGame(gameId: string, nextOpen: boolean): Promise<void> {
    this.actionError.set(null);
    try {
      await this.data.toggleGameOpen(gameId, nextOpen);
      this.actionMessage.set(nextOpen ? 'Mini-jeu ouvert.' : 'Mini-jeu fermé.');
    } catch (err) {
      this.actionError.set(err instanceof Error ? err.message : 'Erreur lors de la mise à jour.');
    }
  }

  async setGameMode(gameId: string, mode: GameMode): Promise<void> {
    this.actionError.set(null);
    try {
      await this.data.updateGameMode(gameId, mode);
      this.actionMessage.set(
        mode === 'team' ? 'Jeu passé en mode équipe (points partagés).' : 'Jeu passé en mode individuel.'
      );
    } catch (err) {
      this.actionError.set(err instanceof Error ? err.message : 'Erreur lors du changement de mode.');
    }
  }

  async onScoreChange(submissionId: string, event: Event): Promise<void> {
    const raw = (event.target as HTMLInputElement).value.trim();
    const score = raw === '' ? null : Number(raw);
    if (score !== null && Number.isNaN(score)) return;

    this.actionError.set(null);
    try {
      await this.data.updateScore(submissionId, score);
    } catch (err) {
      this.actionError.set(err instanceof Error ? err.message : 'Erreur lors de la notation.');
    }
  }

  async onAddTeam(event: Event): Promise<void> {
    event.preventDefault();
    this.actionError.set(null);
    this.actionMessage.set(null);
    try {
      await this.data.addTeam(this.newTeamName(), this.newTeamColor());
      this.newTeamName.set('');
      this.actionMessage.set('Équipe ajoutée.');
    } catch (err) {
      this.actionError.set(err instanceof Error ? err.message : "Erreur lors de l'ajout.");
    }
  }

  async onDeleteTeam(teamId: string, name: string): Promise<void> {
    if (!confirm(`Supprimer l'équipe « ${name} » ? (Les joueurs seront conservés en solo.)`)) return;
    this.actionError.set(null);
    this.actionMessage.set(null);
    try {
      await this.data.deleteTeam(teamId);
      this.actionMessage.set(`Équipe « ${name} » supprimée.`);
    } catch (err) {
      this.actionError.set(err instanceof Error ? err.message : 'Erreur lors de la suppression.');
    }
  }

  async onAddPlayer(event: Event): Promise<void> {
    event.preventDefault();
    this.actionError.set(null);
    this.actionMessage.set(null);
    try {
      await this.data.addPlayer(this.newPlayerName(), this.newPlayerTeamId());
      this.newPlayerName.set('');
      this.newPlayerTeamId.set('');
      this.actionMessage.set('Joueur ajouté.');
    } catch (err) {
      this.actionError.set(err instanceof Error ? err.message : "Erreur lors de l'ajout.");
    }
  }

  async onAssignPlayerTeam(playerId: string, event: Event): Promise<void> {
    const teamId = (event.target as HTMLSelectElement).value;
    this.actionError.set(null);
    try {
      await this.data.updatePlayerTeam(playerId, teamId);
      this.actionMessage.set('Équipe du joueur mise à jour.');
    } catch (err) {
      this.actionError.set(err instanceof Error ? err.message : 'Erreur lors de la mise à jour.');
    }
  }

  async onDeletePlayer(playerId: string, name: string): Promise<void> {
    if (!confirm(`Supprimer « ${name} » et ses réponses individuelles ?`)) return;
    this.actionError.set(null);
    this.actionMessage.set(null);
    try {
      await this.data.deletePlayer(playerId);
      this.actionMessage.set(`« ${name} » supprimé.`);
    } catch (err) {
      this.actionError.set(err instanceof Error ? err.message : 'Erreur lors de la suppression.');
    }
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
    this.actionError.set(null);
    this.actionMessage.set(null);
    const game = this.movieGame();
    if (!game) {
      this.actionError.set('Jeu Affiche Cinéma introuvable.');
      return;
    }
    const file = this.moviePosterFile();
    if (!file) {
      this.actionError.set('Sélectionnez une image d\'affiche.');
      return;
    }
    const title = this.moviePosterTitle().trim();
    if (!title) {
      this.actionError.set('Le titre officiel est obligatoire.');
      return;
    }

    try {
      await this.data.uploadMoviePoster(game.id, file, this.moviePosterYear(), title, this.moviePosterPoints());
      this.moviePosterFile.set(null);
      this.moviePosterTitle.set('');
      this.moviePosterPoints.set(1);
      this.actionMessage.set('Affiche ajoutée.');
    } catch (err) {
      this.actionError.set(err instanceof Error ? err.message : "Erreur lors de l'ajout de l'affiche.");
    }
  }

  async onUpdateMoviePoster(posterId: string, year: 2026 | 2027, title: string, points: number): Promise<void> {
    this.actionError.set(null);
    try {
      await this.data.updateMoviePoster(posterId, { year, official_title: title.trim(), points });
      this.actionMessage.set('Affiche mise à jour.');
    } catch (err) {
      this.actionError.set(err instanceof Error ? err.message : 'Erreur lors de la mise à jour.');
    }
  }

  async onDeleteMoviePoster(posterId: string, title: string): Promise<void> {
    if (!confirm(`Supprimer l'affiche « ${title} » ?`)) return;
    this.actionError.set(null);
    this.actionMessage.set(null);
    try {
      await this.data.deleteMoviePoster(posterId);
      this.actionMessage.set('Affiche supprimée.');
    } catch (err) {
      this.actionError.set(err instanceof Error ? err.message : 'Erreur lors de la suppression.');
    }
  }

  async onValidateMovieGuess(guessId: string, isCorrect: boolean, points: number | null): Promise<void> {
    this.actionError.set(null);
    try {
      await this.data.validateMovieGuess(guessId, isCorrect, points);
      this.actionMessage.set(isCorrect ? 'Proposition validée.' : 'Proposition marquée incorrecte.');
    } catch (err) {
      this.actionError.set(err instanceof Error ? err.message : 'Erreur lors de la validation.');
    }
  }

  guessStatus(guess: { is_correct: boolean | null; points: number | null; posterPoints?: number }): string {
    if (guess.is_correct === null) return 'En attente';
    if (guess.is_correct) return `Validé — ${guess.posterPoints ?? 1} pt`;
    return 'Incorrect — 0 pt';
  }

  private getMoviePoster(posterId: string): { year: 2026 | 2027; official_title: string; points: number } | undefined {
    return this.data.moviePosters().find((p) => p.id === posterId);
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
}
