import { Component, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { GameMode, GamePhase } from '../../core/models';
import { PartyDataService } from '../../core/party-data.service';

type AdminTab = 'responses' | 'leaderboard' | 'games' | 'teams' | 'players';

@Component({
  selector: 'app-admin',
  imports: [DatePipe, RouterLink],
  templateUrl: './admin.html',
  styleUrl: './admin.scss',
})
export class Admin {
  protected readonly data = inject(PartyDataService);

  protected readonly pinInput = signal<string>('');
  protected readonly pinError = signal<string | null>(null);
  protected readonly activeTab = signal<AdminTab>('responses');

  constructor() {
    void this.data.loadAll();
  }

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

  protected readonly filteredMovieGuesses = computed(() => {
    const gameId = this.filterGameId();
    const playerId = this.filterPlayerId();
    const teamId = this.filterTeamId();
    const playersMap = this.data.playersById();
    const teamsMap = this.data.teamsById();
    const postersMap = new Map(this.data.moviePosters().map((p) => [p.id, p]));
    const movieGame = this.data.games().find((g) => g.game_type === 'movie');

    if (!movieGame) return [];

    // Only show if filter is "all" or movie game
    if (gameId && gameId !== movieGame.id) return [];

    return this.data
      .movieGuesses()
      .filter((g) => {
        if (playerId && g.player_id !== playerId) return false;
        if (teamId) {
          const player = playersMap.get(g.player_id);
          const isTeamMatch = g.team_id === teamId;
          const playerTeamMatch = player?.team_id === teamId;
          if (!isTeamMatch && !playerTeamMatch) return false;
        }
        return true;
      })
      .map((g) => {
        const player = playersMap.get(g.player_id) ?? null;
        const team = player?.team_id ? (teamsMap.get(player.team_id) ?? null) : null;
        const poster = postersMap.get(g.poster_id);
        return { guess: g, player, team, poster };
      })
      .sort((a, b) => (a.player?.name ?? '').localeCompare(b.player?.name ?? ''));
  });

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
        termine: 'Tout est clos. Résultats et réponses sont définitivement visibles.',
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

  async onPhotoScoreChange(entryId: string, event: Event): Promise<void> {
    const score = Number((event.target as HTMLInputElement).value) || 0;
    this.actionError.set(null);
    try {
      await this.data.updatePhotoScore(entryId, score);
      this.actionMessage.set('Points de la photo mis à jour.');
    } catch (err) {
      this.actionError.set(err instanceof Error ? err.message : 'Erreur lors de la mise à jour des points.');
    }
  }

  async onValidateMovieGuess(guessId: string, isCorrect: boolean, points: number | null): Promise<void> {
    this.actionError.set(null);
    try {
      await this.data.validateMovieGuess(guessId, isCorrect, points);
      this.actionMessage.set(isCorrect ? 'Proposition validée.' : 'Proposition refusée.');
    } catch (err) {
      this.actionError.set(err instanceof Error ? err.message : 'Erreur lors de la validation.');
    }
  }

  async assignActions(gameId: string): Promise<void> {
    this.actionError.set(null);
    try {
      await this.data.assignActionsToPlayers(gameId);
      const count = this.data.getPlayerActionsForGame(gameId).length;
      this.actionMessage.set(`${count} défi(s) attribué(s) aux joueurs.`);
    } catch (err) {
      this.actionError.set(err instanceof Error ? err.message : 'Erreur lors de l\'attribution des défis.');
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
}
