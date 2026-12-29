import { Injectable, computed, signal } from '@angular/core';
import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { environment } from '../../environments/environment';
import { createInitialDemoStore, DemoStore } from './demo-data';
import {
  Game,
  GameMode,
  GameQuestion,
  GameSummary,
  InfoPage,
  Player,
  PlayerLeaderboardRow,
  Submission,
  Team,
  TeamLeaderboardRow,
} from './models';

const STORAGE_PLAYER_KEY = 'ny2027_selected_player_id';
const STORAGE_ADMIN_KEY = 'ny2027_admin_unlocked';
const STORAGE_DEMO_KEY = 'ny2027_demo_store_v2';

@Injectable({ providedIn: 'root' })
export class PartyDataService {
  private readonly supabase: SupabaseClient | null;
  readonly isDemoMode: boolean;

  readonly teams = signal<Team[]>([]);
  readonly players = signal<Player[]>([]);
  readonly games = signal<Game[]>([]);
  readonly questions = signal<GameQuestion[]>([]);
  readonly submissions = signal<Submission[]>([]);
  readonly infoPages = signal<InfoPage[]>([]);

  readonly loading = signal<boolean>(false);
  readonly error = signal<string | null>(null);
  readonly lastRefreshedAt = signal<Date | null>(null);

  readonly selectedPlayerId = signal<string>(this.readLocalStorage(STORAGE_PLAYER_KEY) ?? '');
  readonly isAdminUnlocked = signal<boolean>(
    this.readSessionStorage(STORAGE_ADMIN_KEY) === 'true'
  );

  readonly teamsById = computed<Map<string, Team>>(
    () => new Map(this.teams().map((t) => [t.id, t]))
  );

  readonly playersById = computed<Map<string, Player>>(
    () => new Map(this.players().map((p) => [p.id, p]))
  );

  readonly selectedPlayer = computed<Player | null>(() => {
    const id = this.selectedPlayerId();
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

    return this.games().map((game) => {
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

  /**
   * Classement individuel des joueurs :
   * - Points de leurs réponses individuelles (participant_key = 'player:...')
   * - + points de TOUTES les réponses d'équipe (participant_key = 'team:...') de leur équipe actuelle
   */
  readonly playerLeaderboard = computed<PlayerLeaderboardRow[]>(() => {
    const allSubs = this.submissions();
    const teamsMap = this.teamsById();

    return this.players()
      .map((player) => {
        const team = player.team_id ? (teamsMap.get(player.team_id) ?? null) : null;
        let individualScore = 0;
        let teamSharedScore = 0;
        let answeredCount = 0;

        for (const sub of allSubs) {
          const isTeamSub = sub.participant_key.startsWith('team:') && sub.team_id !== null;
          const matchesTeam = isTeamSub && player.team_id !== null && sub.team_id === player.team_id;
          const matchesIndividual = !isTeamSub && sub.player_id === player.id;

          if (matchesTeam) {
            teamSharedScore += sub.score ?? 0;
            if (sub.answer.trim().length > 0) answeredCount++;
          } else if (matchesIndividual) {
            individualScore += sub.score ?? 0;
            if (sub.answer.trim().length > 0) answeredCount++;
          }
        }

        return {
          player,
          team,
          individualScore,
          teamSharedScore,
          totalScore: individualScore + teamSharedScore,
          answeredCount,
        };
      })
      .sort(
        (a, b) =>
          b.totalScore - a.totalScore ||
          b.answeredCount - a.answeredCount ||
          a.player.name.localeCompare(b.player.name)
      );
  });

  /**
   * Classement des équipes :
   * - Points des réponses d'équipe (participant_key = 'team:<id>')
   * - + points individuels de tous les joueurs appartenant actuellement à l'équipe
   */
  readonly teamLeaderboard = computed<TeamLeaderboardRow[]>(() => {
    const allSubs = this.submissions();
    const allPlayers = this.players();

    return this.teams()
      .map((team) => {
        const memberIds = new Set(allPlayers.filter((p) => p.team_id === team.id).map((p) => p.id));
        let totalScore = 0;
        let answeredCount = 0;

        for (const sub of allSubs) {
          const isTeamSub = sub.participant_key.startsWith('team:') && sub.team_id === team.id;
          const isMemberIndividualSub =
            !sub.participant_key.startsWith('team:') && memberIds.has(sub.player_id);

          if (isTeamSub || isMemberIndividualSub) {
            totalScore += sub.score ?? 0;
            if (sub.answer.trim().length > 0) answeredCount++;
          }
        }

        return {
          team,
          memberCount: memberIds.size,
          totalScore,
          answeredCount,
        };
      })
      .sort(
        (a, b) =>
          b.totalScore - a.totalScore ||
          b.answeredCount - a.answeredCount ||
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
    this.writeLocalStorage(STORAGE_PLAYER_KEY, playerId);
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
        this.infoPages.set(store.infoPages);
      } else {
        const [teamsRes, playersRes, gamesRes, questionsRes, submissionsRes, infoRes] =
          await Promise.all([
            this.supabase.from('teams').select('*').order('sort_order').order('name'),
            this.supabase.from('players').select('*').order('sort_order').order('name'),
            this.supabase.from('games').select('*').order('sort_order').order('title'),
            this.supabase.from('game_questions').select('*').order('sort_order'),
            this.supabase.from('submissions').select('*').order('updated_at', { ascending: false }),
            this.supabase.from('info_pages').select('*').order('sort_order'),
          ]);

        const firstError =
          teamsRes.error ||
          playersRes.error ||
          gamesRes.error ||
          questionsRes.error ||
          submissionsRes.error ||
          infoRes.error;

        if (firstError) {
          throw new Error(firstError.message);
        }

        this.teams.set((teamsRes.data ?? []) as Team[]);
        this.players.set((playersRes.data ?? []) as Player[]);
        this.games.set((gamesRes.data ?? []) as Game[]);
        this.questions.set((questionsRes.data ?? []) as GameQuestion[]);
        this.submissions.set((submissionsRes.data ?? []) as Submission[]);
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

  async toggleGameOpen(gameId: string, isOpen: boolean): Promise<void> {
    if (this.isDemoMode || !this.supabase) {
      const store = this.readDemoStore();
      store.games = store.games.map((g) => (g.id === gameId ? { ...g, is_open: isOpen } : g));
      this.writeDemoStore(store);
      this.games.set([...store.games]);
      return;
    }

    const { error } = await this.supabase
      .from('games')
      .update({ is_open: isOpen })
      .eq('id', gameId);

    if (error) throw new Error(error.message);
    this.games.set(this.games().map((g) => (g.id === gameId ? { ...g, is_open: isOpen } : g)));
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
      this.writeDemoStore(store);
      this.players.set([...store.players]);
      this.submissions.set([...store.submissions]);
      if (this.selectedPlayerId() === playerId) this.selectPlayer('');
      return;
    }

    const { error } = await this.supabase.from('players').delete().eq('id', playerId);
    if (error) throw new Error(error.message);
    this.players.set(this.players().filter((p) => p.id !== playerId));
    this.submissions.set(this.submissions().filter((s) => s.player_id !== playerId));
    if (this.selectedPlayerId() === playerId) this.selectPlayer('');
  }

  exportSubmissionsCsv(): void {
    const gamesMap = new Map(this.games().map((g) => [g.id, g.title]));
    const playersMap = this.playersById();
    const teamsMap = this.teamsById();
    const questionsMap = new Map(this.questions().map((q) => [q.id, q.label]));

    const escape = (val: string) => `"${val.replace(/"/g, '""')}"`;
    const rows = [
      ['Jeu', 'Portée', 'Équipe', 'Soumis par', 'Question', 'Réponse', 'Score', 'Mis à jour'],
      ...this.submissions().map((s) => {
        const isTeam = s.participant_key.startsWith('team:') && s.team_id !== null;
        return [
          gamesMap.get(s.game_id) ?? s.game_id,
          isTeam ? 'Équipe (partagé)' : 'Individuel',
          s.team_id ? (teamsMap.get(s.team_id)?.name ?? '') : '',
          playersMap.get(s.player_id)?.name ?? s.player_id,
          questionsMap.get(s.question_id) ?? s.question_id,
          s.answer,
          s.score === null ? '' : String(s.score),
          new Date(s.updated_at).toLocaleString('fr-FR'),
        ];
      }),
    ];

    const csv = '\uFEFF' + rows.map((r) => r.map(escape).join(';')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `reveillon-2027-reponses-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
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
