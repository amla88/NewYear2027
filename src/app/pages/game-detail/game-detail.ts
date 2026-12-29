import { Component, computed, effect, inject, OnDestroy, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { map } from 'rxjs';
import { PartyDataService } from '../../core/party-data.service';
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

  private readonly slug = toSignal(
    this.route.paramMap.pipe(map((params) => params.get('slug') ?? '')),
    { initialValue: '' }
  );

  protected readonly game = computed(() => this.data.getGameBySlug(this.slug()));
  protected readonly questions = computed(() => {
    const g = this.game();
    return g ? this.data.getQuestionsForGame(g.id) : [];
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
    // Pré-remplit les réponses existantes dès que le jeu ou le joueur change
    effect(() => {
      const g = this.game();
      const playerId = this.data.selectedPlayerId();
      const qs = this.questions();

      // Ne pas écraser pendant la saisie
      const active = document.activeElement;
      const isTyping = active instanceof HTMLInputElement || active instanceof HTMLTextAreaElement;
      if (isTyping) return;

      const next: Record<string, string> = {};
      for (const q of qs) {
        const existing =
          g && playerId ? this.data.getSubmissionForGame(g, q.id, playerId) : undefined;
        next[q.id] = existing?.answer ?? '';
      }
      this.answers.set(next);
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
  }

  onInput(questionId: string, event: Event): void {
    const el = event.target as HTMLInputElement | HTMLTextAreaElement;
    this.setAnswer(questionId, el.value);
  }

  async onSubmit(event: Event): Promise<void> {
    event.preventDefault();
    const g = this.game();
    const playerId = this.data.selectedPlayerId();

    if (!g) return;
    if (!playerId) {
      this.saveError.set('Sélectionnez d’abord votre joueur ou votre équipe.');
      return;
    }
    if (!g.is_open) {
      this.saveError.set('Ce mini-jeu est actuellement fermé.');
      return;
    }

    const currentAnswers = this.answers();
    const missingRequired = this.questions().find(
      (q) => q.required && !(currentAnswers[q.id] ?? '').trim()
    );
    if (missingRequired) {
      this.saveError.set(`Merci de répondre à : « ${missingRequired.label} »`);
      return;
    }

    this.saving.set(true);
    this.saveError.set(null);
    this.saveMessage.set(null);

    try {
      await this.data.saveAnswers(g, playerId, currentAnswers);
      this.saveMessage.set(
        g.mode === 'team' && this.data.selectedPlayerTeam()
          ? `Réponses enregistrées pour l'équipe ${this.data.selectedPlayerTeam()?.name} ! 🎉`
          : 'Vos réponses sont bien enregistrées ! 🎉'
      );
    } catch (err) {
      this.saveError.set(
        err instanceof Error ? err.message : "Impossible d'enregistrer vos réponses."
      );
    } finally {
      this.saving.set(false);
    }
  }
}
