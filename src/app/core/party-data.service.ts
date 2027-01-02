import { Injectable, computed, signal } from '@angular/core';
import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { environment } from '../../environments/environment';
import { createInitialDemoStore, DemoStore, ACTION_CHALLENGES } from './demo-data';
import {
  Game,
  GameMode,
  GamePhase,
  GameQuestion,
  GameSummary,
  InfoPage,
  LeaderboardGameBreakdown,
  MovieGuess,
  MovieGuessReview,
  MovieGuessWithPlayer,
  MoviePoster,
  MoviePosterWithGuess,
  PhotoEntry,
  PhotoEntrySummary,
  PhotoVote,
  Player,
  PlayerAction,
  PlayerLeaderboardDetail,
  PlayerLeaderboardRow,
  Submission,
  Team,
  TeamLeaderboardDetail,
  TeamLeaderboardRow,
} from './models';

const STORAGE_PLAYER_KEY = 'ny2027_selected_player_id';
const STORAGE_PLAYER_AT_KEY = 'ny2027_selected_player_at';
const STORAGE_ADMIN_KEY = 'ny2027_admin_unlocked';
const STORAGE_DEMO_KEY = 'ny2027_demo_store_v4';

const PLAYER_SELECTION_TTL_MS = 24 * 60 * 60 * 1000; // 24h

@Injectable({ providedIn: 'root' })
export class PartyDataService {
  private readonly supabase: SupabaseClient | null;
  readonly isDemoMode: boolean;

  readonly teams = signal<Team[]>([]);
  readonly players = signal<Player[]>([]);
  readonly games = signal<Game[]>([]);
  readonly questions = signal<GameQuestion[]>([]);
  readonly submissions = signal<Submission[]>([]);
  readonly photoEntries = signal<PhotoEntry[]>([]);
  readonly photoVotes = signal<PhotoVote[]>([]);
  readonly moviePosters = signal<MoviePoster[]>([]);
  readonly movieGuesses = signal<MovieGuess[]>([]);
  readonly playerActions = signal<PlayerAction[]>([]);
  readonly infoPages = signal<InfoPage[]>([]);

  readonly loading = signal<boolean>(false);
  readonly error = signal<string | null>(null);
  readonly lastRefreshedAt = signal<Date | null>(null);

  readonly selectedPlayerId = signal<string>(this.readLocalStorage(STORAGE_PLAYER_KEY) ?? '');
  readonly selectedPlayerAt = signal<number>(
    Number(this.readLocalStorage(STORAGE_PLAYER_AT_KEY) ?? 0)
  );
  readonly isAdminUnlocked = signal<boolean>(
    this.readSessionStorage(STORAGE_ADMIN_KEY) === 'true'
  );

  readonly hasValidPlayerSelection = computed<boolean>(() => {
    const id = this.selectedPlayerId();
    const at = this.selectedPlayerAt();
    if (!id || !at) return false;
    if (Date.now() - at > PLAYER_SELECTION_TTL_MS) return false;
    return this.playersById().has(id);
  });

  readonly teamsById = computed<Map<string, Team>>(
    () => new Map(this.teams().map((t) => [t.id, t]))
  );

  readonly playersById = computed<Map<string, Player>>(
    () => new Map(this.players().map((p) => [p.id, p]))
  );

  readonly photoGames = computed<Game[]>(() =>
    this.games().filter((g) => g.game_type === 'photo')
  );

  readonly movieGame = computed<Game | undefined>(() =>
    this.games().find((g) => g.game_type === 'movie')
  );

  readonly postersWithMyGuess = computed<MoviePosterWithGuess[]>(() => {
    const game = this.movieGame();
    const playerId = this.selectedPlayerId();
    const guesses = this.movieGuesses();
    const myGuessesByPoster = new Map(
      guesses
        .filter((g) => playerId && g.participant_key === `player:${playerId}`)
        .map((g) => [g.poster_id, g])
    );

    return this.moviePosters()
      .filter((p) => !game || p.game_id === game.id)
      .map((poster) => {
        const guess = myGuessesByPoster.get(poster.id) ?? null;
        return { ...poster, guess, hasGuessed: !!guess };
      })
      .sort((a, b) => a.sort_order - b.sort_order);
  });

  readonly movieGuessesForReview = computed<MovieGuessReview[]>(() => {
    const playersMap = this.playersById();
    const teamsMap = this.teamsById();
    const postersMap = new Map(this.moviePosters().map((p) => [p.id, p]));

    const byPoster = new Map<string, MovieGuessWithPlayer[]>();
    for (const g of this.movieGuesses()) {
      const list = byPoster.get(g.poster_id) ?? [];
      const player = playersMap.get(g.player_id) ?? null;
      const team = player?.team_id ? (teamsMap.get(player.team_id) ?? null) : null;
      list.push({ ...g, player, team });
      byPoster.set(g.poster_id, list);
    }

    return this.moviePosters()
      .map((poster) => ({
        poster,
        guesses: (byPoster.get(poster.id) ?? []).sort(
          (a, b) => (a.player?.name ?? '').localeCompare(b.player?.name ?? '')
        ),
      }))
      .sort((a, b) => a.poster.sort_order - b.poster.sort_order);
  });

  readonly selectedPlayer = computed<Player | null>(() => {
    const id = this.selectedPlayerId();
    if (!this.hasValidPlayerSelection()) return null;
    return this.players().find((p) => p.id === id) ?? null;
  });

  readonly selectedPlayerTeam = computed<Team | null>(() => {
    const player = this.selectedPlayer();
    if (!player?.team_id) return null;
    return this.teamsById().get(player.team_id) ?? null;
  });

  readonly selectedPlayerTeammates = computed<Player[]>(() => {
    const player = this.selectedPlayer();
    if (!player?.team_id) return [];
    return this.players().filter((p) => p.team_id === player.team_id && p.id !== player.id);
  });

  readonly gameSummaries = computed<GameSummary[]>(() => {
    const player = this.selectedPlayer();
    const allQuestions = this.questions();
    const allSubmissions = this.submissions();
    const allPhotoEntries = this.photoEntries();
    const allPlayerActions = this.playerActions();

    return this.games().map((game) => {
      if (game.game_type === 'photo') {
        const entries = allPhotoEntries.filter((e) => e.game_id === game.id);
        const hasSubmitted = player ? entries.some((e) => e.player_id === player.id) : false;
        return {
          game,
          totalQuestions: 1,
          answeredCount: hasSubmitted ? 1 : 0,
          totalSubmissions: entries.length,
        };
      }

      if (game.game_type === 'action') {
        const actions = allPlayerActions.filter((a) => a.game_id === game.id);
        const hasValidated = player
          ? actions.some((a) => a.player_id === player.id && a.is_validated === true)
          : false;
        return {
          game,
          totalQuestions: 1,
          answeredCount: hasValidated ? 1 : 0,
          totalSubmissions: actions.length,
        };
      }

      const qIds = new Set(allQuestions.filter((q) => q.game_id === game.id).map((q) => q.id));
      const gameSubs = allSubmissions.filter((s) => s.game_id === game.id);
      const participantKey = player ? this.getParticipantKey(game, player) : null;

      const answeredCount = participantKey
        ? gameSubs.filter(
            (s) =>
              s.participant_key === participantKey &&
              qIds.has(s.question_id) &&
              s.answer.trim().length > 0
          ).length
        : 0;

      return {
        game,
        totalQuestions: qIds.size,
        answeredCount,
        totalSubmissions: gameSubs.filter((s) => s.answer.trim().length > 0).length,
      };
    });
  });

  readonly playerLeaderboard = computed<PlayerLeaderboardRow[]>(() => {
    const players = this.players();
    const teamsMap = this.teamsById();
    const submissions = this.submissions();
    const photos = this.photoEntries();
    const guesses = this.movieGuesses();
    const actions = this.playerActions();

    const individual = new Map<string, number>();
    const teamShared = new Map<string, number>();
    const answered = new Map<string, number>();
    const add = (map: Map<string, number>, key: string, value: number) =>
      map.set(key, (map.get(key) ?? 0) + value);
    const membersOf = (teamId: string) => players.filter((p) => p.team_id === teamId);

    for (const sub of submissions) {
      const isTeamSub = sub.participant_key.startsWith('team:') && sub.team_id !== null;
      if (isTeamSub) {
        const members = sub.team_id ? membersOf(sub.team_id) : [];
        for (const player of members) {
          add(teamShared, player.id, sub.score ?? 0);
          if (sub.answer.trim().length > 0) add(answered, player.id, 1);
        }
      } else if (sub.player_id) {
        add(individual, sub.player_id, sub.score ?? 0);
        if (sub.answer.trim().length > 0) add(answered, sub.player_id, 1);
      }
    }

    for (const entry of photos) {
      add(individual, entry.player_id, entry.score ?? 0);
    }

    for (const guess of guesses) {
      if (guess.is_correct !== true) continue;
      const points = guess.points ?? 0;
      if (guess.participant_key.startsWith('team:') && guess.team_id) {
        for (const player of membersOf(guess.team_id)) add(teamShared, player.id, points);
      } else if (guess.player_id) {
        add(individual, guess.player_id, points);
      }
    }

    for (const action of actions) {
      if (action.is_validated !== true) continue;
      add(individual, action.player_id, action.points ?? 0);
    }

    return players
      .map((player) => {
        const team = player.team_id ? (teamsMap.get(player.team_id) ?? null) : null;
        const individualScore = individual.get(player.id) ?? 0;
        const teamSharedScore = teamShared.get(player.id) ?? 0;
        return {
          player,
          team,
          individualScore,
          teamSharedScore,
          totalScore: individualScore + teamSharedScore,
          answeredCount: answered.get(player.id) ?? 0,
        };
      })
      .sort(
        (a, b) =>
          b.totalScore - a.totalScore ||
          b.answeredCount - a.answeredCount ||
          a.player.name.localeCompare(b.player.name)
      );
  });

  readonly playerLeaderboardByGame = computed<PlayerLeaderboardDetail[]>(() => {
    const players = this.players();
    const gamesMap = new Map(this.games().map((g) => [g.id, g]));
    const movieGameId = this.games().find((g) => g.game_type === 'movie')?.id ?? '';

    const perPlayer = new Map<string, Map<string, { points: number; scope: 'individual' | 'team' }>>();
    const bucket = (playerId: string, gameId: string, scope: 'individual' | 'team', points: number) => {
      if (!perPlayer.has(playerId)) perPlayer.set(playerId, new Map());
      const map = perPlayer.get(playerId)!;
      const current = map.get(gameId) ?? { points: 0, scope };
      current.points += points;
      current.scope = scope;
      map.set(gameId, current);
    };
    const addToTeam = (teamId: string, gameId: string, scope: 'individual' | 'team', points: number) => {
      for (const player of players) {
        if (player.team_id === teamId) bucket(player.id, gameId, scope, points);
      }
    };

    for (const sub of this.submissions()) {
      const isTeam = sub.participant_key.startsWith('team:') && sub.team_id !== null;
      if (isTeam && sub.team_id) addToTeam(sub.team_id, sub.game_id, 'team', sub.score ?? 0);
      else if (sub.player_id) bucket(sub.player_id, sub.game_id, 'individual', sub.score ?? 0);
    }

    for (const entry of this.photoEntries()) {
      bucket(entry.player_id, entry.game_id, 'individual', entry.score ?? 0);
    }

    for (const guess of this.movieGuesses()) {
      if (guess.is_correct !== true) continue;
      if (guess.participant_key.startsWith('team:') && guess.team_id)
        addToTeam(guess.team_id, movieGameId, 'team', guess.points ?? 0);
      else if (guess.player_id) bucket(guess.player_id, movieGameId, 'individual', guess.points ?? 0);
    }

    for (const action of this.playerActions()) {
      if (action.is_validated !== true) continue;
      bucket(action.player_id, action.game_id, 'individual', action.points ?? 0);
    }

    return players
      .map((player) => {
        const breakdown: LeaderboardGameBreakdown[] = [...(perPlayer.get(player.id)?.entries() ?? [])]
          .map(([gameId, points]) => {
            const game = gamesMap.get(gameId);
            return {
              gameId,
              gameTitle: game?.title ?? gameId,
              emoji: game?.emoji ?? '🎮',
              points: points.points,
              scope: points.scope,
            };
          })
          .filter((entry) => entry.points !== 0)
          .sort((a, b) => b.points - a.points);

        let individualScore = 0;
        let teamSharedScore = 0;
        for (const entry of breakdown) {
          if (entry.scope === 'team') teamSharedScore += entry.points;
          else individualScore += entry.points;
        }

        return {
          player,
          team: player.team_id ? (this.teamsById().get(player.team_id) ?? null) : null,
          individualScore,
          teamSharedScore,
          totalScore: individualScore + teamSharedScore,
          answeredCount: 0,
          breakdown,
        };
      })
      .sort(
        (a, b) =>
          b.totalScore - a.totalScore ||
          a.player.name.localeCompare(b.player.name)
      );
  });

  readonly teamLeaderboardByGame = computed<TeamLeaderboardDetail[]>(() => {
    const teams = this.teams();
    const players = this.players();
    const gamesMap = new Map(this.games().map((g) => [g.id, g]));
    const movieGameId = this.games().find((g) => g.game_type === 'movie')?.id ?? '';
    const playerById = new Map(players.map((p) => [p.id, p]));

    const perTeam = new Map<string, Map<string, { points: number; scope: 'individual' | 'team' }>>();
    const bucket = (teamId: string, gameId: string, scope: 'individual' | 'team', points: number) => {
      if (!perTeam.has(teamId)) perTeam.set(teamId, new Map());
      const map = perTeam.get(teamId)!;
      const current = map.get(gameId) ?? { points: 0, scope };
      current.points += points;
      current.scope = scope;
      map.set(gameId, current);
    };

    for (const sub of this.submissions()) {
      const isTeam = sub.participant_key.startsWith('team:') && sub.team_id !== null;
      if (isTeam && sub.team_id) bucket(sub.team_id, sub.game_id, 'team', sub.score ?? 0);
      else if (sub.player_id) {
        const teamId = playerById.get(sub.player_id)?.team_id;
        if (teamId) bucket(teamId, sub.game_id, 'individual', sub.score ?? 0);
      }
    }

    for (const entry of this.photoEntries()) {
      const teamId = playerById.get(entry.player_id)?.team_id;
      if (teamId) bucket(teamId, entry.game_id, 'individual', entry.score ?? 0);
    }

    for (const guess of this.movieGuesses()) {
      if (guess.is_correct !== true) continue;
      if (guess.participant_key.startsWith('team:') && guess.team_id)
        bucket(guess.team_id, movieGameId, 'team', guess.points ?? 0);
      else if (guess.player_id) {
        const teamId = playerById.get(guess.player_id)?.team_id;
        if (teamId) bucket(teamId, movieGameId, 'individual', guess.points ?? 0);
      }
    }

    for (const action of this.playerActions()) {
      if (action.is_validated !== true) continue;
      const teamId = playerById.get(action.player_id)?.team_id;
      if (teamId) bucket(teamId, action.game_id, 'individual', action.points ?? 0);
    }

    const memberCounts = new Map<string, number>();
    for (const player of players) {
      if (player.team_id) memberCounts.set(player.team_id, (memberCounts.get(player.team_id) ?? 0) + 1);
    }

    return teams
      .map((team) => {
        const breakdown: LeaderboardGameBreakdown[] = [...(perTeam.get(team.id)?.entries() ?? [])]
          .map(([gameId, points]) => {
            const game = gamesMap.get(gameId);
            return {
              gameId,
              gameTitle: game?.title ?? gameId,
              emoji: game?.emoji ?? '🎮',
              points: points.points,
              scope: points.scope,
            };
          })
          .filter((entry) => entry.points !== 0)
          .sort((a, b) => b.points - a.points);

        let individualScore = 0;
        let teamSharedScore = 0;
        for (const entry of breakdown) {
          if (entry.scope === 'team') teamSharedScore += entry.points;
          else individualScore += entry.points;
        }

        return {
          team,
          memberCount: memberCounts.get(team.id) ?? 0,
          totalScore: individualScore + teamSharedScore,
          answeredCount: 0,
          breakdown,
        };
      })
      .sort(
        (a, b) =>
          b.totalScore - a.totalScore ||
          b.memberCount - a.memberCount ||
          a.team.name.localeCompare(b.team.name)
      );
  });

  readonly teamLeaderboard = computed<TeamLeaderboardRow[]>(() => {
    const teams = this.teams();
    const players = this.players();
    const submissions = this.submissions();
    const photos = this.photoEntries();
    const guesses = this.movieGuesses();
    const actions = this.playerActions();

    const playerById = new Map(players.map((p) => [p.id, p]));
    const teamScore = new Map<string, number>();
    const teamAnswered = new Map<string, number>();
    const add = (teamId: string, value: number) =>
      teamScore.set(teamId, (teamScore.get(teamId) ?? 0) + value);
    const addAnswered = (teamId: string) =>
      teamAnswered.set(teamId, (teamAnswered.get(teamId) ?? 0) + 1);

    for (const sub of submissions) {
      if (sub.participant_key.startsWith('team:') && sub.team_id) {
        add(sub.team_id, sub.score ?? 0);
        if (sub.answer.trim().length > 0) addAnswered(sub.team_id);
      } else if (sub.player_id) {
        const teamId = playerById.get(sub.player_id)?.team_id;
        if (teamId) {
          add(teamId, sub.score ?? 0);
          if (sub.answer.trim().length > 0) addAnswered(teamId);
        }
      }
    }

    for (const entry of photos) {
      const teamId = playerById.get(entry.player_id)?.team_id;
      if (teamId) add(teamId, entry.score ?? 0);
    }

    for (const guess of guesses) {
      if (guess.is_correct !== true) continue;
      if (guess.participant_key.startsWith('team:') && guess.team_id) {
        add(guess.team_id, guess.points ?? 0);
      } else if (guess.player_id) {
        const teamId = playerById.get(guess.player_id)?.team_id;
        if (teamId) add(teamId, guess.points ?? 0);
      }
    }

    for (const action of actions) {
      if (action.is_validated !== true) continue;
      const teamId = playerById.get(action.player_id)?.team_id;
      if (teamId) add(teamId, action.points ?? 0);
    }

    const memberCounts = new Map<string, number>();
    for (const player of players) {
      if (player.team_id) memberCounts.set(player.team_id, (memberCounts.get(player.team_id) ?? 0) + 1);
    }

    return teams
      .map((team) => ({
        team,
        memberCount: memberCounts.get(team.id) ?? 0,
        totalScore: teamScore.get(team.id) ?? 0,
        answeredCount: teamAnswered.get(team.id) ?? 0,
      }))
      .sort(
        (a, b) =>
          b.totalScore - a.totalScore ||
          b.memberCount - a.memberCount ||
          a.team.name.localeCompare(b.team.name)
      );
  });

  constructor() {
    const url = environment.supabaseUrl?.trim();
    const key = environment.supabaseAnonKey?.trim();
    if (url && key) {
      this.supabase = createClient(url, key);
      this.isDemoMode = false;
    } else {
      this.supabase = null;
      this.isDemoMode = true;
    }

    void this.loadAll();
  }

  getTeamById(teamId: string | null): Team | null {
    if (!teamId) return null;
    return this.teamsById().get(teamId) ?? null;
  }

  getTeamName(teamId: string | null): string | null {
    return this.getTeamById(teamId)?.name ?? null;
  }

  getTeamMembers(teamId: string): Player[] {
    return this.players().filter((p) => p.team_id === teamId);
  }

  getParticipantKey(game: Game, player: Player): string {
    if (game.mode === 'team' && player.team_id) {
      return `team:${player.team_id}`;
    }
    return `player:${player.id}`;
  }

  selectPlayer(playerId: string): void {
    this.selectedPlayerId.set(playerId);
    this.selectedPlayerAt.set(Date.now());
    this.writeLocalStorage(STORAGE_PLAYER_KEY, playerId);
    this.writeLocalStorage(STORAGE_PLAYER_AT_KEY, String(Date.now()));
  }

  logout(): void {
    this.selectedPlayerId.set('');
    this.selectedPlayerAt.set(0);
    this.writeLocalStorage(STORAGE_PLAYER_KEY, '');
    this.writeLocalStorage(STORAGE_PLAYER_AT_KEY, '0');
  }

  unlockAdmin(pin: string): boolean {
    const valid = pin.trim() === environment.adminPin.trim();
    if (valid) {
      this.isAdminUnlocked.set(true);
      this.writeSessionStorage(STORAGE_ADMIN_KEY, 'true');
    }
    return valid;
  }

  lockAdmin(): void {
    this.isAdminUnlocked.set(false);
    this.writeSessionStorage(STORAGE_ADMIN_KEY, 'false');
  }

  getGameBySlug(slug: string): Game | undefined {
    return this.games().find((g) => g.slug === slug);
  }

  getQuestionsForGame(gameId: string): GameQuestion[] {
    return this.questions()
      .filter((q) => q.game_id === gameId)
      .sort((a, b) => a.sort_order - b.sort_order);
  }

  getSubmissionForGame(game: Game, questionId: string, playerId: string): Submission | undefined {
    const player = this.playersById().get(playerId);
    if (!player) return undefined;
    const key = this.getParticipantKey(game, player);
    return this.submissions().find((s) => s.question_id === questionId && s.participant_key === key);
  }

  getPhotoEntriesForGame(gameId: string, sortByVotes = false): PhotoEntrySummary[] {
    const currentPlayerId = this.selectedPlayerId();
    const playersMap = this.playersById();
    const teamsMap = this.teamsById();
    const gameVotes = this.photoVotes().filter((v) => v.game_id === gameId);
    const myVoteEntryId = currentPlayerId
      ? (gameVotes.find((v) => v.voter_player_id === currentPlayerId)?.entry_id ?? null)
      : null;

    const list = this.photoEntries()
      .filter((entry) => entry.game_id === gameId)
      .map((entry) => {
        const player = playersMap.get(entry.player_id) ?? null;
        const team = player?.team_id ? (teamsMap.get(player.team_id) ?? null) : null;
        const votesCount = gameVotes.filter((v) => v.entry_id === entry.id).length;
        return {
          entry,
          player,
          team,
          votesCount,
          isVotedByCurrentPlayer: myVoteEntryId === entry.id,
          isOwnEntry: currentPlayerId !== '' && entry.player_id === currentPlayerId,
        };
      });

    if (sortByVotes) {
      return list.sort(
        (a, b) =>
          b.votesCount - a.votesCount ||
          (a.player?.name ?? '').localeCompare(b.player?.name ?? '')
      );
    }

    return list.sort((a, b) => a.entry.updated_at.localeCompare(b.entry.updated_at));
  }

  getPlayerPhotoEntry(gameId: string, playerId: string): PhotoEntry | undefined {
    return this.photoEntries().find((e) => e.game_id === gameId && e.player_id === playerId);
  }

  getPhotoVotesCount(gameId: string): number {
    return this.photoVotes().filter((v) => v.game_id === gameId).length;
  }

  async loadAll(): Promise<void> {
    this.loading.set(true);
    this.error.set(null);

    try {
      if (this.isDemoMode || !this.supabase) {
        const store = this.readDemoStore();
        this.teams.set(store.teams);
        this.players.set(store.players);
        this.games.set(store.games);
        this.questions.set(store.questions);
        this.submissions.set(store.submissions);
        this.photoEntries.set(store.photoEntries);
        this.photoVotes.set(store.photoVotes);
        this.moviePosters.set(store.moviePosters ?? []);
        this.movieGuesses.set(store.movieGuesses ?? []);
        this.playerActions.set(store.playerActions ?? []);
        this.infoPages.set(store.infoPages);
      } else {
        const [
          teamsRes,
          playersRes,
          gamesRes,
          questionsRes,
          submissionsRes,
          photoEntriesRes,
          photoVotesRes,
          moviePostersRes,
          movieGuessesRes,
          playerActionsRes,
          infoRes,
        ] = await Promise.all([
          this.supabase.from('teams').select('*').order('sort_order').order('name'),
          this.supabase.from('players').select('*').order('sort_order').order('name'),
          this.supabase.from('games').select('*').order('sort_order').order('title'),
          this.supabase.from('game_questions').select('*').order('sort_order'),
          this.supabase.from('submissions').select('*').order('updated_at', { ascending: false }),
          this.supabase.from('photo_entries').select('*').order('updated_at', { ascending: true }),
          this.supabase.from('photo_votes').select('*'),
          this.supabase.from('movie_posters').select('*').order('sort_order'),
          this.supabase.from('movie_guesses').select('*').order('updated_at', { ascending: false }),
          this.supabase.from('player_actions').select('*'),
          this.supabase.from('info_pages').select('*').order('sort_order'),
        ]);

        const firstError =
          teamsRes.error ||
          playersRes.error ||
          gamesRes.error ||
          questionsRes.error ||
          submissionsRes.error ||
          photoEntriesRes.error ||
          photoVotesRes.error ||
          moviePostersRes.error ||
          movieGuessesRes.error ||
          playerActionsRes.error ||
          infoRes.error;

        if (firstError) {
          throw new Error(firstError.message);
        }

        this.teams.set((teamsRes.data ?? []) as Team[]);
        this.players.set((playersRes.data ?? []) as Player[]);
        this.games.set(
          ((gamesRes.data ?? []) as Partial<Game>[]).map((g) => ({
            ...g,
            game_type: g.game_type ?? 'form',
            phase: g.phase ?? (g.is_open ? 'open' : 'closed'),
          })) as Game[]
        );
        this.questions.set((questionsRes.data ?? []) as GameQuestion[]);
        this.submissions.set((submissionsRes.data ?? []) as Submission[]);
        this.photoEntries.set((photoEntriesRes.data ?? []) as PhotoEntry[]);
        this.photoVotes.set((photoVotesRes.data ?? []) as PhotoVote[]);
        this.moviePosters.set((moviePostersRes.data ?? []) as MoviePoster[]);
        this.movieGuesses.set((movieGuessesRes.data ?? []) as MovieGuess[]);
        this.playerActions.set((playerActionsRes.data ?? []) as PlayerAction[]);
        this.infoPages.set((infoRes.data ?? []) as InfoPage[]);
      }

      const currentPlayerId = this.selectedPlayerId();
      if (currentPlayerId && !this.players().some((p) => p.id === currentPlayerId)) {
        this.selectPlayer('');
      }

      this.lastRefreshedAt.set(new Date());
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erreur de chargement des données.';
      this.error.set(msg);
    } finally {
      this.loading.set(false);
    }
  }

  async saveAnswers(
    game: Game,
    playerId: string,
    answers: Record<string, string>
  ): Promise<void> {
    const player = this.playersById().get(playerId);
    if (!player) throw new Error('Joueur introuvable.');

    const participant_key = this.getParticipantKey(game, player);
    const team_id = player.team_id;
    const now = new Date().toISOString();

    const entries = Object.entries(answers).map(([question_id, rawAnswer]) => ({
      game_id: game.id,
      question_id,
      player_id: player.id,
      team_id,
      participant_key,
      answer: rawAnswer.trim(),
      updated_at: now,
    }));

    if (entries.length === 0) return;

    if (this.isDemoMode || !this.supabase) {
      const store = this.readDemoStore();
      for (const entry of entries) {
        const idx = store.submissions.findIndex(
          (s) => s.question_id === entry.question_id && s.participant_key === entry.participant_key
        );
        if (idx >= 0) {
          store.submissions[idx] = {
            ...store.submissions[idx],
            player_id: entry.player_id,
            team_id: entry.team_id,
            answer: entry.answer,
            updated_at: entry.updated_at,
          };
        } else {
          store.submissions.push({
            id: crypto.randomUUID(),
            ...entry,
            score: null,
          });
        }
      }
      this.writeDemoStore(store);
      this.submissions.set([...store.submissions]);
      return;
    }

    const { data, error } = await this.supabase
      .from('submissions')
      .upsert(entries, { onConflict: 'question_id,participant_key' })
      .select();

    if (error) throw new Error(error.message);

    const saved = (data ?? []) as Submission[];
    const merged = [...this.submissions()];
    for (const item of saved) {
      const idx = merged.findIndex(
        (s) =>
          s.id === item.id ||
          (s.question_id === item.question_id && s.participant_key === item.participant_key)
      );
      if (idx >= 0) {
        merged[idx] = item;
      } else {
        merged.unshift(item);
      }
    }
    this.submissions.set(merged);
  }

  async uploadPhoto(
    gameId: string,
    playerId: string,
    file: File,
    caption: string
  ): Promise<PhotoEntry> {
    const compressed = await this.compressImage(file);
    const cleanCaption = caption.trim();
    const now = new Date().toISOString();

    if (this.isDemoMode || !this.supabase) {
      const dataUrl = await this.readFileAsDataUrl(compressed);
      const store = this.readDemoStore();
      const idx = store.photoEntries.findIndex(
        (e) => e.game_id === gameId && e.player_id === playerId
      );
      let entry: PhotoEntry;
      if (idx >= 0) {
        entry = {
          ...store.photoEntries[idx],
          image_url: dataUrl,
          caption: cleanCaption,
          updated_at: now,
          score: store.photoEntries[idx].score ?? null,
        };
        store.photoEntries[idx] = entry;
      } else {
        entry = {
          id: crypto.randomUUID(),
          game_id: gameId,
          player_id: playerId,
          image_url: dataUrl,
          caption: cleanCaption,
          score: null,
          updated_at: now,
        };
        store.photoEntries.push(entry);
      }
      this.writeDemoStore(store);
      this.photoEntries.set([...store.photoEntries]);
      return entry;
    }

    // 1. Upload physique sur l'hébergement Ionos via PHP
    const formData = new FormData();
    formData.append('game_id', gameId);
    formData.append('player_id', playerId);
    formData.append('photo', compressed, compressed.name || 'photo.jpg');

    const response = await fetch('api/photo.php', {
      method: 'POST',
      body: formData,
    });

    const payload = (await response.json().catch(() => null)) as {
      ok?: boolean;
      url?: string;
      error?: string;
    } | null;

    if (!response.ok || !payload?.ok || !payload.url) {
      throw new Error(payload?.error || "Échec de l'envoi de la photo sur le serveur Ionos.");
    }

    // 2. Enregistrement / mise à jour dans Supabase (1 photo unique par joueur)
    const { data, error } = await this.supabase
      .from('photo_entries')
      .upsert(
        {
          game_id: gameId,
          player_id: playerId,
          image_url: payload.url,
          caption: cleanCaption,
          updated_at: now,
        },
        { onConflict: 'game_id,player_id' }
      )
      .select()
      .single();

    if (error) throw new Error(error.message);

    const saved = data as PhotoEntry;
    const list = [...this.photoEntries()];
    const idx = list.findIndex(
      (e) => e.id === saved.id || (e.game_id === gameId && e.player_id === playerId)
    );
    if (idx >= 0) {
      list[idx] = saved;
    } else {
      list.push(saved);
    }
    this.photoEntries.set(list);
    return saved;
  }

  async updatePhotoCaption(entryId: string, caption: string): Promise<void> {
    const cleanCaption = caption.trim();
    const now = new Date().toISOString();

    if (this.isDemoMode || !this.supabase) {
      const store = this.readDemoStore();
      store.photoEntries = store.photoEntries.map((e) =>
        e.id === entryId ? { ...e, caption: cleanCaption, updated_at: now } : e
      );
      this.writeDemoStore(store);
      this.photoEntries.set([...store.photoEntries]);
      return;
    }

    const { error } = await this.supabase
      .from('photo_entries')
      .update({ caption: cleanCaption, updated_at: now })
      .eq('id', entryId);

    if (error) throw new Error(error.message);
    this.photoEntries.set(
      this.photoEntries().map((e) =>
        e.id === entryId ? { ...e, caption: cleanCaption, updated_at: now } : e
      )
    );
  }

  async deletePhotoEntry(entry: PhotoEntry): Promise<void> {
    if (this.isDemoMode || !this.supabase) {
      const store = this.readDemoStore();
      store.photoEntries = store.photoEntries.filter((e) => e.id !== entry.id);
      store.photoVotes = store.photoVotes.filter((v) => v.entry_id !== entry.id);
      this.writeDemoStore(store);
      this.photoEntries.set([...store.photoEntries]);
      this.photoVotes.set([...store.photoVotes]);
      return;
    }

    const { error } = await this.supabase.from('photo_entries').delete().eq('id', entry.id);
    if (error) throw new Error(error.message);

    // Suppression best-effort du fichier sur Ionos
    void fetch('api/photo.php', {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ image_url: entry.image_url }),
    }).catch(() => undefined);

    this.photoEntries.set(this.photoEntries().filter((e) => e.id !== entry.id));
    this.photoVotes.set(this.photoVotes().filter((v) => v.entry_id !== entry.id));
  }

  async castPhotoVote(gameId: string, entryId: string, voterPlayerId: string): Promise<void> {
    const entry = this.photoEntries().find((e) => e.id === entryId);
    if (!entry) throw new Error('Photo introuvable.');
    if (entry.player_id === voterPlayerId) {
      throw new Error('Impossible de voter pour votre propre photo.');
    }

    if (this.isDemoMode || !this.supabase) {
      const store = this.readDemoStore();
      const idx = store.photoVotes.findIndex(
        (v) => v.game_id === gameId && v.voter_player_id === voterPlayerId
      );
      if (idx >= 0) {
        store.photoVotes[idx] = { ...store.photoVotes[idx], entry_id: entryId };
      } else {
        store.photoVotes.push({
          id: crypto.randomUUID(),
          game_id: gameId,
          entry_id: entryId,
          voter_player_id: voterPlayerId,
          created_at: new Date().toISOString(),
        });
      }
      this.writeDemoStore(store);
      this.photoVotes.set([...store.photoVotes]);
      return;
    }

    const { data, error } = await this.supabase
      .from('photo_votes')
      .upsert(
        {
          game_id: gameId,
          entry_id: entryId,
          voter_player_id: voterPlayerId,
        },
        { onConflict: 'game_id,voter_player_id' }
      )
      .select()
      .single();

    if (error) throw new Error(error.message);

    const saved = data as PhotoVote;
    const list = [...this.photoVotes()];
    const idx = list.findIndex(
      (v) => v.id === saved.id || (v.game_id === gameId && v.voter_player_id === voterPlayerId)
    );
    if (idx >= 0) {
      list[idx] = saved;
    } else {
      list.push(saved);
    }
    this.photoVotes.set(list);
  }

  async saveMovieGuess(
    posterId: string,
    playerId: string,
    proposal: string
  ): Promise<void> {
    const game = this.movieGame();
    if (!game) throw new Error('Jeu Affiche Cinéma introuvable.');
    const player = this.playersById().get(playerId);
    if (!player) throw new Error('Joueur introuvable.');

    const poster = this.moviePosters().find((p) => p.id === posterId);
    if (!poster) throw new Error('Affiche introuvable.');

    const participant_key = this.getParticipantKey(game, player);
    const team_id = player.team_id;
    const now = new Date().toISOString();

    const entry = {
      poster_id: posterId,
      player_id: player.id,
      team_id,
      participant_key,
      proposal: proposal.trim(),
      is_correct: null,
      points: null,
      updated_at: now,
    };

    if (this.isDemoMode || !this.supabase) {
      const store = this.readDemoStore();
      // Demo store doesn't persist movie guesses yet; keep in signal only via local list
      const existing = this.movieGuesses().find(
        (g) => g.poster_id === posterId && g.participant_key === participant_key
      );
      const merged = [...this.movieGuesses()];
      if (existing) {
        const idx = merged.indexOf(existing);
        merged[idx] = { ...existing, ...entry, id: existing.id };
      } else {
        merged.unshift({ id: crypto.randomUUID(), ...entry });
      }
      this.movieGuesses.set(merged);
      return;
    }

    const { data, error } = await this.supabase
      .from('movie_guesses')
      .upsert(entry, { onConflict: 'poster_id,participant_key' })
      .select()
      .single();

    if (error) throw new Error(error.message);
    const saved = data as MovieGuess;
    const merged = [...this.movieGuesses()];
    const idx = merged.findIndex(
      (g) => g.id === saved.id || (g.poster_id === posterId && g.participant_key === participant_key)
    );
    if (idx >= 0) {
      merged[idx] = saved;
    } else {
      merged.unshift(saved);
    }
    this.movieGuesses.set(merged);
  }

  async validateMovieGuess(
    guessId: string,
    isCorrect: boolean,
    points: number | null
  ): Promise<void> {
    if (this.isDemoMode || !this.supabase) {
      this.movieGuesses.set(
        this.movieGuesses().map((g) =>
          g.id === guessId ? { ...g, is_correct: isCorrect, points } : g
        )
      );
      return;
    }

    const { error } = await this.supabase
      .from('movie_guesses')
      .update({ is_correct: isCorrect, points })
      .eq('id', guessId);

    if (error) throw new Error(error.message);
    this.movieGuesses.set(
      this.movieGuesses().map((g) => (g.id === guessId ? { ...g, is_correct: isCorrect, points } : g))
    );
  }

  async uploadMoviePoster(
    gameId: string,
    file: File,
    year: 2026 | 2027,
    officialTitle: string,
    points: number
  ): Promise<MoviePoster> {
    const cleanTitle = officialTitle.trim();
    if (!cleanTitle) throw new Error('Le titre officiel est obligatoire.');
    const now = new Date().toISOString();

    if (this.isDemoMode || !this.supabase) {
      const compressed = await this.compressImage(file);
      const dataUrl = await this.readFileAsDataUrl(compressed);
      const store = this.readDemoStore();
      const id = crypto.randomUUID();
      const poster: MoviePoster = {
        id,
        game_id: gameId,
        image_url: dataUrl,
        year,
        official_title: cleanTitle,
        points,
        sort_order: this.moviePosters().length + 1,
        created_at: now,
      };
      store.moviePosters.push(poster);
      this.writeDemoStore(store);
      this.moviePosters.set([...this.moviePosters(), poster]);
      return poster;
    }

    // 1. Upload physique sur l'hébergement Ionos via PHP
    const compressed = await this.compressImage(file);
    const formData = new FormData();
    formData.append('game_id', gameId);
    formData.append('player_id', 'admin');
    formData.append('photo', compressed, `poster_${gameId}_${crypto.randomUUID()}.jpg`);

    const response = await fetch('api/photo.php', {
      method: 'POST',
      body: formData,
    });

    const payload = (await response.json().catch(() => null)) as {
      ok?: boolean;
      url?: string;
      error?: string;
    } | null;

    if (!response.ok || !payload?.ok || !payload.url) {
      throw new Error(payload?.error || "Échec de l'envoi de l'affiche sur le serveur Ionos.");
    }

    // 2. Enregistrement dans Supabase
    const { data, error } = await this.supabase
      .from('movie_posters')
      .insert({
        game_id: gameId,
        image_url: payload.url,
        year,
        official_title: cleanTitle,
        points,
        sort_order: this.moviePosters().length + 1,
        created_at: now,
      })
      .select()
      .single();

    if (error) throw new Error(error.message);
    const saved = data as MoviePoster;
    this.moviePosters.set([...this.moviePosters(), saved]);
    return saved;
  }

  async updateMoviePoster(
    posterId: string,
    updates: { year?: 2026 | 2027; official_title?: string; points?: number; image_url?: string },
    file?: File
  ): Promise<void> {
    let finalUpdates = { ...updates };

    if (file) {
      const compressed = await this.compressImage(file);
      const formData = new FormData();
      formData.append('game_id', this.moviePosters().find((p) => p.id === posterId)?.game_id || '');
      formData.append('player_id', 'admin');
      formData.append('photo', compressed, `poster_${crypto.randomUUID()}.jpg`);

      const response = await fetch('api/photo.php', {
        method: 'POST',
        body: formData,
      });

      const payload = (await response.json().catch(() => null)) as {
        ok?: boolean;
        url?: string;
        error?: string;
      } | null;

      if (!response.ok || !payload?.ok || !payload.url) {
        throw new Error(payload?.error || "Échec de l'envoi de l'image sur le serveur Ionos.");
      }

      finalUpdates.image_url = payload.url;
    }

    if (this.isDemoMode || !this.supabase) {
      this.moviePosters.set(
        this.moviePosters().map((p) =>
          p.id === posterId ? { ...p, ...finalUpdates } : p
        )
      );
      return;
    }

    const { error } = await this.supabase
      .from('movie_posters')
      .update(finalUpdates)
      .eq('id', posterId);

    if (error) throw new Error(error.message);
    this.moviePosters.set(
      this.moviePosters().map((p) =>
        p.id === posterId ? { ...p, ...finalUpdates } : p
      )
    );
  }

  async deleteMoviePoster(posterId: string): Promise<void> {
    if (this.isDemoMode || !this.supabase) {
      this.moviePosters.set(this.moviePosters().filter((p) => p.id !== posterId));
      this.movieGuesses.set(this.movieGuesses().filter((g) => g.poster_id !== posterId));
      return;
    }

    const { error } = await this.supabase.from('movie_posters').delete().eq('id', posterId);
    if (error) throw new Error(error.message);
    this.moviePosters.set(this.moviePosters().filter((p) => p.id !== posterId));
    this.movieGuesses.set(this.movieGuesses().filter((g) => g.poster_id !== posterId));
  }

  getPlayerActionForGame(gameId: string, playerId: string): PlayerAction | undefined {
    return this.playerActions().find(
      (a) => a.game_id === gameId && a.player_id === playerId
    );
  }

  getPlayerActionsForGame(gameId: string): PlayerAction[] {
    return this.playerActions().filter((a) => a.game_id === gameId);
  }

  async assignActionsToPlayers(gameId: string): Promise<void> {
    const game = this.games().find((g) => g.id === gameId);
    if (!game || game.game_type !== 'action') throw new Error('Jeu d\'action introuvable.');

    const players = this.players();
    const existing = this.getPlayerActionsForGame(gameId);
    const playersWithAction = new Set(existing.map((a) => a.player_id));
    const playersWithoutAction = players.filter((p) => !playersWithAction.has(p.id));

    if (playersWithoutAction.length === 0) return;

    const challenges = [...ACTION_CHALLENGES].sort(() => Math.random() - 0.5);
    const now = new Date().toISOString();

    const actions: PlayerAction[] = playersWithoutAction.map((p, i) => ({
      id: crypto.randomUUID(),
      game_id: gameId,
      player_id: p.id,
      action_text: challenges[i % challenges.length],
      points: 5,
      is_validated: null,
      updated_at: now,
    }));

    if (this.isDemoMode || !this.supabase) {
      const store = this.readDemoStore();
      store.playerActions = [...store.playerActions, ...actions];
      this.writeDemoStore(store);
      this.playerActions.set([...store.playerActions]);
      return;
    }

    const { error } = await this.supabase.from('player_actions').insert(actions);
    if (error) throw new Error(error.message);
    this.playerActions.set([...this.playerActions(), ...actions]);
  }

  async validatePlayerAction(actionId: string, isValidated: boolean): Promise<void> {
    if (this.isDemoMode || !this.supabase) {
      const store = this.readDemoStore();
      store.playerActions = store.playerActions.map((a) =>
        a.id === actionId ? { ...a, is_validated: isValidated } : a
      );
      this.writeDemoStore(store);
      this.playerActions.set([...store.playerActions]);
      return;
    }

    const { error } = await this.supabase
      .from('player_actions')
      .update({ is_validated: isValidated })
      .eq('id', actionId);
    if (error) throw new Error(error.message);
    this.playerActions.set(
      this.playerActions().map((a) => (a.id === actionId ? { ...a, is_validated: isValidated } : a))
    );
  }

  async toggleGameOpen(gameId: string, isOpen: boolean): Promise<void> {
    const game = this.games().find((g) => g.id === gameId);
    const nextPhase: GamePhase = isOpen
      ? 'open'
      : game?.game_type === 'photo'
        ? 'voting'
        : 'closed';

    await this.setGamePhase(gameId, nextPhase);
  }

  async setGamePhase(gameId: string, phase: GamePhase): Promise<void> {
    const isOpen = phase === 'open';

    if (this.isDemoMode || !this.supabase) {
      const store = this.readDemoStore();
      store.games = store.games.map((g) =>
        g.id === gameId ? { ...g, is_open: isOpen, phase } : g
      );
      this.writeDemoStore(store);
      this.games.set([...store.games]);
      return;
    }

    const { error } = await this.supabase
      .from('games')
      .update({ is_open: isOpen, phase })
      .eq('id', gameId);

    if (error) throw new Error(error.message);
    this.games.set(
      this.games().map((g) => (g.id === gameId ? { ...g, is_open: isOpen, phase } : g))
    );
  }

  async updateGameMode(gameId: string, mode: GameMode): Promise<void> {
    if (this.isDemoMode || !this.supabase) {
      const store = this.readDemoStore();
      store.games = store.games.map((g) => (g.id === gameId ? { ...g, mode } : g));
      this.writeDemoStore(store);
      this.games.set([...store.games]);
      return;
    }

    const { error } = await this.supabase.from('games').update({ mode }).eq('id', gameId);
    if (error) throw new Error(error.message);
    this.games.set(this.games().map((g) => (g.id === gameId ? { ...g, mode } : g)));
  }

  async addQuestion(gameId: string, question: Omit<GameQuestion, 'id'>): Promise<GameQuestion> {
    const now = new Date().toISOString();
    const id = crypto.randomUUID();
    const q: GameQuestion = { ...question, id, sort_order: question.sort_order ?? 0 };

    if (this.isDemoMode || !this.supabase) {
      const store = this.readDemoStore();
      store.questions.push(q);
      this.writeDemoStore(store);
      this.questions.set([...this.questions(), q]);
      return q;
    }

    const { data, error } = await this.supabase.from('game_questions').insert(q).select().single();
    if (error) throw new Error(error.message);
    this.questions.set([...this.questions(), q]);
    return q as GameQuestion;
  }

  async updateQuestion(questionId: string, patch: Partial<GameQuestion>): Promise<void> {
    if (this.isDemoMode || !this.supabase) {
      const store = this.readDemoStore();
      store.questions = store.questions.map((q) => (q.id === questionId ? { ...q, ...patch } : q));
      this.writeDemoStore(store);
      this.questions.set([...store.questions]);
      return;
    }

    const { error } = await this.supabase.from('game_questions').update(patch).eq('id', questionId);
    if (error) throw new Error(error.message);
    this.questions.set(this.questions().map((q) => (q.id === questionId ? { ...q, ...patch } : q)));
  }

  async deleteQuestion(questionId: string): Promise<void> {
    if (this.isDemoMode || !this.supabase) {
      const store = this.readDemoStore();
      store.questions = store.questions.filter((q) => q.id !== questionId);
      this.writeDemoStore(store);
      this.questions.set([...store.questions]);
      return;
    }

    const { error } = await this.supabase.from('game_questions').delete().eq('id', questionId);
    if (error) throw new Error(error.message);
    this.questions.set(this.questions().filter((q) => q.id !== questionId));
  }

  async updateScore(submissionId: string, score: number | null): Promise<void> {
    if (this.isDemoMode || !this.supabase) {
      const store = this.readDemoStore();
      store.submissions = store.submissions.map((s) =>
        s.id === submissionId ? { ...s, score } : s
      );
      this.writeDemoStore(store);
      this.submissions.set([...store.submissions]);
      return;
    }

    const { error } = await this.supabase
      .from('submissions')
      .update({ score })
      .eq('id', submissionId);

    if (error) throw new Error(error.message);
    this.submissions.set(
      this.submissions().map((s) => (s.id === submissionId ? { ...s, score } : s))
    );
  }

  async updatePhotoScore(entryId: string, score: number | null): Promise<void> {
    if (this.isDemoMode || !this.supabase) {
      const store = this.readDemoStore();
      store.photoEntries = store.photoEntries.map((e) =>
        e.id === entryId ? { ...e, score } : e
      );
      this.writeDemoStore(store);
      this.photoEntries.set([...store.photoEntries]);
      return;
    }

    const { error } = await this.supabase
      .from('photo_entries')
      .update({ score })
      .eq('id', entryId);

    if (error) throw new Error(error.message);
    this.photoEntries.set(
      this.photoEntries().map((e) => (e.id === entryId ? { ...e, score } : e))
    );
  }

  async addTeam(name: string, color: string): Promise<void> {
    const cleanName = name.trim();
    if (!cleanName) throw new Error("Le nom de l'équipe est obligatoire.");
    const cleanColor = color.trim() || '#e8c670';
    const nextOrder = this.teams().reduce((max, t) => Math.max(max, t.sort_order), 0) + 1;

    if (this.isDemoMode || !this.supabase) {
      const store = this.readDemoStore();
      if (store.teams.some((t) => t.name.toLowerCase() === cleanName.toLowerCase())) {
        throw new Error('Cette équipe existe déjà.');
      }
      store.teams.push({
        id: crypto.randomUUID(),
        name: cleanName,
        color: cleanColor,
        sort_order: nextOrder,
      });
      this.writeDemoStore(store);
      this.teams.set([...store.teams]);
      return;
    }

    const { data, error } = await this.supabase
      .from('teams')
      .insert({ name: cleanName, color: cleanColor, sort_order: nextOrder })
      .select()
      .single();

    if (error) throw new Error(error.message);
    this.teams.set([...this.teams(), data as Team]);
  }

  async deleteTeam(teamId: string): Promise<void> {
    if (this.isDemoMode || !this.supabase) {
      const store = this.readDemoStore();
      store.teams = store.teams.filter((t) => t.id !== teamId);
      store.players = store.players.map((p) => (p.team_id === teamId ? { ...p, team_id: null } : p));
      store.submissions = store.submissions.map((s) =>
        s.team_id === teamId ? { ...s, team_id: null } : s
      );
      this.writeDemoStore(store);
      this.teams.set([...store.teams]);
      this.players.set([...store.players]);
      this.submissions.set([...store.submissions]);
      return;
    }

    const { error } = await this.supabase.from('teams').delete().eq('id', teamId);
    if (error) throw new Error(error.message);
    this.teams.set(this.teams().filter((t) => t.id !== teamId));
    this.players.set(this.players().map((p) => (p.team_id === teamId ? { ...p, team_id: null } : p)));
    this.submissions.set(
      this.submissions().map((s) => (s.team_id === teamId ? { ...s, team_id: null } : s))
    );
  }

  async addPlayer(name: string, teamId: string): Promise<void> {
    const cleanName = name.trim();
    if (!cleanName) throw new Error('Le nom du joueur est obligatoire.');
    const resolvedTeamId = teamId.trim() || null;
    const nextOrder = this.players().reduce((max, p) => Math.max(max, p.sort_order), 0) + 1;

    if (this.isDemoMode || !this.supabase) {
      const store = this.readDemoStore();
      if (store.players.some((p) => p.name.toLowerCase() === cleanName.toLowerCase())) {
        throw new Error('Ce joueur existe déjà.');
      }
      store.players.push({
        id: crypto.randomUUID(),
        name: cleanName,
        team_id: resolvedTeamId,
        sort_order: nextOrder,
      });
      this.writeDemoStore(store);
      this.players.set([...store.players]);
      return;
    }

    const { data, error } = await this.supabase
      .from('players')
      .insert({ name: cleanName, team_id: resolvedTeamId, sort_order: nextOrder })
      .select()
      .single();

    if (error) throw new Error(error.message);
    this.players.set([...this.players(), data as Player]);
  }

  async updatePlayerTeam(playerId: string, teamId: string): Promise<void> {
    const resolvedTeamId = teamId.trim() || null;

    if (this.isDemoMode || !this.supabase) {
      const store = this.readDemoStore();
      store.players = store.players.map((p) =>
        p.id === playerId ? { ...p, team_id: resolvedTeamId } : p
      );
      this.writeDemoStore(store);
      this.players.set([...store.players]);
      return;
    }

    const { error } = await this.supabase
      .from('players')
      .update({ team_id: resolvedTeamId })
      .eq('id', playerId);

    if (error) throw new Error(error.message);
    this.players.set(
      this.players().map((p) => (p.id === playerId ? { ...p, team_id: resolvedTeamId } : p))
    );
  }

  async deletePlayer(playerId: string): Promise<void> {
    if (this.isDemoMode || !this.supabase) {
      const store = this.readDemoStore();
      store.players = store.players.filter((p) => p.id !== playerId);
      store.submissions = store.submissions.filter((s) => s.player_id !== playerId);
      store.photoEntries = store.photoEntries.filter((e) => e.player_id !== playerId);
      store.photoVotes = store.photoVotes.filter((v) => v.voter_player_id !== playerId);
      this.writeDemoStore(store);
      this.players.set([...store.players]);
      this.submissions.set([...store.submissions]);
      this.photoEntries.set([...store.photoEntries]);
      this.photoVotes.set([...store.photoVotes]);
      if (this.selectedPlayerId() === playerId) this.selectPlayer('');
      return;
    }

    const { error } = await this.supabase.from('players').delete().eq('id', playerId);
    if (error) throw new Error(error.message);
    this.players.set(this.players().filter((p) => p.id !== playerId));
    this.submissions.set(this.submissions().filter((s) => s.player_id !== playerId));
    this.photoEntries.set(this.photoEntries().filter((e) => e.player_id !== playerId));
    this.photoVotes.set(this.photoVotes().filter((v) => v.voter_player_id !== playerId));
    if (this.selectedPlayerId() === playerId) this.selectPlayer('');
  }

  exportSubmissionsCsv(): void {
    const gamesMap = new Map(this.games().map((g) => [g.id, g.title]));
    const playersMap = this.playersById();
    const teamsMap = this.teamsById();
    const questionsMap = new Map(this.questions().map((q) => [q.id, q.label]));
    const postersMap = new Map(this.moviePosters().map((p) => [p.id, p]));

    const escape = (val: string) => `"${val.replace(/"/g, '""')}"`;
    const rows: string[][] = [
      [
        'Jeu',
        'Type',
        'Portée',
        'Équipe',
        'Soumis par',
        'Détail / Question',
        'Réponse / Défi',
        'Points',
        'Statut',
        'Mis à jour',
      ],
    ];

    const pushRow = (
      gameId: string,
      type: string,
      scope: string,
      teamId: string | null,
      playerId: string,
      detail: string,
      value: string,
      points: number | null,
      status: string,
      updatedAt: string
    ) => {
      rows.push([
        gamesMap.get(gameId) ?? gameId,
        type,
        scope,
        teamId ? (teamsMap.get(teamId)?.name ?? '') : '',
        playersMap.get(playerId)?.name ?? playerId,
        detail,
        value,
        points === null ? '' : String(points),
        status,
        new Date(updatedAt).toLocaleString('fr-FR'),
      ]);
    };

    for (const s of this.submissions()) {
      const isTeam = s.participant_key.startsWith('team:') && s.team_id !== null;
      pushRow(
        s.game_id,
        'Réponse',
        isTeam ? 'Équipe (partagé)' : 'Individuel',
        s.team_id,
        s.player_id,
        questionsMap.get(s.question_id) ?? s.question_id,
        s.answer,
        s.score,
        '',
        s.updated_at
      );
    }

    for (const entry of this.photoEntries()) {
      pushRow(
        entry.game_id,
        'Photo',
        'Individuel',
        null,
        entry.player_id,
        entry.caption || '(sans légende)',
        '',
        entry.score,
        entry.score === null ? 'En attente de notation' : 'Notée',
        entry.updated_at
      );
    }

    for (const guess of this.movieGuesses()) {
      const poster = postersMap.get(guess.poster_id);
      const isTeam = guess.participant_key.startsWith('team:') && guess.team_id !== null;
      pushRow(
        this.movieGameId(),
        'Proposition cinéma',
        isTeam ? 'Équipe (partagé)' : 'Individuel',
        guess.team_id,
        guess.player_id,
        poster ? `${poster.official_title} (${poster.year})` : guess.poster_id,
        guess.proposal || '(vide)',
        guess.points,
        guess.is_correct === true
          ? 'Correct'
          : guess.is_correct === false
            ? 'Incorrect'
            : 'En attente de validation',
        guess.updated_at
      );
    }

    for (const action of this.playerActions()) {
      pushRow(
        action.game_id,
        'Défi action',
        'Individuel',
        null,
        action.player_id,
        action.action_text,
        '',
        action.points,
        action.is_validated === true ? 'Validé' : action.is_validated === false ? 'Refusé' : 'En attente',
        action.updated_at
      );
    }

    const csv = '\uFEFF' + rows.map((r) => r.map(escape).join(';')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `reveillon-2027-export-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  private movieGameId(): string {
    return this.games().find((g) => g.game_type === 'movie')?.id ?? '';
  }

  /** Redimensionne/compresse les photos smartphone (max 1600px JPEG 82%) pour un envoi rapide */
  private async compressImage(file: File): Promise<File> {
    if (file.type === 'image/gif' || typeof createImageBitmap !== 'function') {
      return file;
    }

    try {
      const bitmap = await createImageBitmap(file);
      const maxDim = 1600;
      const scale = Math.min(1, maxDim / Math.max(bitmap.width, bitmap.height));
      const width = Math.max(1, Math.round(bitmap.width * scale));
      const height = Math.max(1, Math.round(bitmap.height * scale));

      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        bitmap.close();
        return file;
      }

      ctx.drawImage(bitmap, 0, 0, width, height);
      bitmap.close();

      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, 'image/jpeg', 0.82)
      );

      if (!blob) return file;
      const baseName = file.name.replace(/\.[^.]+$/, '') || 'photo';
      return new File([blob], `${baseName}.jpg`, { type: 'image/jpeg' });
    } catch {
      return file;
    }
  }

  private readFileAsDataUrl(file: Blob): Promise<string> {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(new Error('Impossible de lire la photo.'));
      reader.readAsDataURL(file);
    });
  }

  private readDemoStore(): DemoStore {
    try {
      const raw = localStorage.getItem(STORAGE_DEMO_KEY);
      if (raw) return JSON.parse(raw) as DemoStore;
    } catch {
      // ignore storage errors
    }
    const fresh = createInitialDemoStore();
    this.writeDemoStore(fresh);
    return fresh;
  }

  private writeDemoStore(store: DemoStore): void {
    try {
      localStorage.setItem(STORAGE_DEMO_KEY, JSON.stringify(store));
    } catch {
      // ignore storage errors
    }
  }

  private readLocalStorage(key: string): string | null {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  }

  private writeLocalStorage(key: string, value: string): void {
    try {
      localStorage.setItem(key, value);
    } catch {
      // ignore storage errors
    }
  }

  private readSessionStorage(key: string): string | null {
    try {
      return sessionStorage.getItem(key);
    } catch {
      return null;
    }
  }

  private writeSessionStorage(key: string, value: string): void {
    try {
      sessionStorage.setItem(key, value);
    } catch {
      // ignore storage errors
    }
  }
}
