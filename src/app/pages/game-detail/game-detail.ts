import { Component, computed, effect, inject, OnDestroy, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { map } from 'rxjs';
import { PartyDataService } from '../../core/party-data.service';
import { PlayerAction, Submission } from '../../core/models';
import { PhotoContest } from './photo-contest/photo-contest';
import { MovieContest } from './movie-contest/movie-contest';

@Component({
  selector: 'app-game-detail',
  imports: [RouterLink, PhotoContest, MovieContest],
  templateUrl: './game-detail.html',
  styleUrl: './game-detail.scss',
})
export class GameDetail implements OnDestroy {
  protected readonly data = inject(PartyDataService);
  private readonly route = inject(ActivatedRoute);

  private pollTimer: ReturnType<typeof setInterval> | null = null;
  private saveTimer: ReturnType<typeof setTimeout> | null = null;

  private readonly slug = toSignal(
    this.route.paramMap.pipe(map((params) => params.get('slug') ?? '')),
    { initialValue: '' }
  );

  protected readonly game = computed(() => this.data.getGameBySlug(this.slug()));
  protected readonly questions = computed(() => {
    const g = this.game();
    return g ? this.data.getQuestionsForGame(g.id) : [];
  });
  protected readonly isClosed = computed(() => {
    const g = this.game();
    if (!g) return false;
    if (g.game_type === 'photo') return g.phase === 'closed' || g.phase === 'termine';
    return !g.is_open || g.phase === 'termine';
  });
  protected readonly showResults = computed(() => {
    const g = this.game();
    if (!g) return false;
    return g.phase === 'termine';
  });
  protected readonly mySubmissions = computed<Record<string, Submission>>(() => {
    const g = this.game();
    const playerId = this.data.selectedPlayerId();
    if (!g || !playerId) return {};
    const result: Record<string, Submission> = {};
    for (const q of this.questions()) {
      const sub = this.data.getSubmissionForGame(g, q.id, playerId);
      if (sub) result[q.id] = sub;
    }
    return result;
  });
  protected readonly myAction = computed<PlayerAction | undefined>(() => {
    const g = this.game();
    const playerId = this.data.selectedPlayerId();
    if (!g || !playerId) return undefined;
    return this.data.getPlayerActionForGame(g.id, playerId);
  });
  protected readonly descriptionParagraphs = computed(() => {
    const g = this.game();
    if (!g) return [];
    return g.description
      .split('\n')
      .map((line) => line.trim())
      .filter((line) => line.length > 0);
  });

  protected readonly answers = signal<Record<string, string>>({});
  protected readonly saving = signal<boolean>(false);
  protected readonly saveMessage = signal<string | null>(null);
  protected readonly saveError = signal<string | null>(null);

  constructor() {
    // Pré-remplit les réponses existantes dès que le jeu ou le joueur change,
    // sans écraser les réponses déjà saisies par le joueur dans cette session.
    effect(() => {
      const g = this.game();
      const playerId = this.data.selectedPlayerId();
      const qs = this.questions();

      // Ne pas écraser pendant la saisie
      const active = document.activeElement;
      const isTyping = active instanceof HTMLInputElement || active instanceof HTMLTextAreaElement;
      if (isTyping) return;

      const next: Record<string, string> = { ...this.answers() };
      let changed = false;
      for (const q of qs) {
        if (next[q.id] !== undefined && next[q.id].length > 0) continue;
        const existing =
          g && playerId ? this.data.getSubmissionForGame(g, q.id, playerId) : undefined;
        const value = existing?.answer ?? '';
        if (next[q.id] !== value) {
          next[q.id] = value;
          changed = true;
        }
      }
      if (changed) this.answers.set(next);
      this.saveMessage.set(null);
      this.saveError.set(null);
    });

    // Polling toutes les 3s en mode équipe pour synchroniser les coéquipiers
    this.pollTimer = setInterval(() => {
      const g = this.game();
      if (g?.mode === 'team') {
        this.data.loadAll();
      }
    }, 3000);
  }

  ngOnDestroy(): void {
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
    if (this.saveTimer) {
      clearTimeout(this.saveTimer);
      this.saveTimer = null;
    }
  }

  getTeamName(teamId: string | null): string | null {
    return this.data.getTeamById(teamId)?.name ?? null;
  }

  onPlayerChange(event: Event): void {
    const select = event.target as HTMLSelectElement;
    this.data.selectPlayer(select.value);
  }

  setAnswer(questionId: string, value: string): void {
    this.answers.update((prev) => ({ ...prev, [questionId]: value }));
    if (this.saveMessage()) this.saveMessage.set(null);
    this.scheduleSave();
  }

  onInput(questionId: string, event: Event): void {
    const el = event.target as HTMLInputElement | HTMLTextAreaElement;
    this.setAnswer(questionId, el.value);
  }

  private scheduleSave(): void {
    if (this.saveTimer) clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => {
      this.saveTimer = null;
      this.saveAnswersNow();
    }, 800);
  }

  private async saveAnswersNow(): Promise<void> {
    const g = this.game();
    const playerId = this.data.selectedPlayerId();

    if (!g || !playerId) return;
    if (!g.is_open) return;

    const currentAnswers = this.answers();

    this.saving.set(true);
    this.saveError.set(null);

    try {
      await this.data.saveAnswers(g, playerId, currentAnswers);
      this.saveMessage.set(
        g.mode === 'team' && this.data.selectedPlayerTeam()
          ? `Réponses enregistrées pour l'équipe ${this.data.selectedPlayerTeam()?.name} ! 🎉`
          : 'Réponses enregistrées automatiquement ! ✅'
      );
    } catch (err) {
      this.saveError.set(
        err instanceof Error ? err.message : "Impossible d'enregistrer vos réponses."
      );
    } finally {
      this.saving.set(false);
    }
  }

  async onSubmit(event: Event): Promise<void> {
    event.preventDefault();
    if (this.saveTimer) {
      clearTimeout(this.saveTimer);
      this.saveTimer = null;
    }
    await this.saveAnswersNow();
  }

  async validateAction(isValidated: boolean): Promise<void> {
    const action = this.myAction();
    if (!action) return;
    this.saving.set(true);
    this.saveError.set(null);
    try {
      await this.data.validatePlayerAction(action.id, isValidated);
      this.saveMessage.set(
        isValidated
          ? 'Défi validé ! 5 points remportés. 🎯'
          : 'Défi annulé.'
      );
    } catch (err) {
      this.saveError.set(err instanceof Error ? err.message : "Impossible de mettre à jour le défi.");
    } finally {
      this.saving.set(false);
    }
  }
}
