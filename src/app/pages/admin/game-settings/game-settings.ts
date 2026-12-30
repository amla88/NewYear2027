import { Component, computed, inject, OnDestroy, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Game, GameMode, GamePhase, GameQuestion } from '../../../core/models';
import { PartyDataService } from '../../../core/party-data.service';

@Component({
  selector: 'app-game-settings',
  templateUrl: './game-settings.html',
  styleUrl: './game-settings.scss',
  standalone: true,
  imports: [RouterLink, FormsModule],
})
export class GameSettings implements OnDestroy {
  protected readonly data = inject(PartyDataService);
  protected readonly route = inject(ActivatedRoute);
  protected readonly router = inject(Router);

  readonly slug = signal<string>('');
  readonly game = computed<Game | undefined>(() =>
    this.data.games().find((g) => g.slug === this.slug())
  );
  readonly questions = computed<GameQuestion[]>(() => {
    const g = this.game();
    return g ? this.data.getQuestionsForGame(g.id) : [];
  });

  protected readonly phaseLabels: Record<GamePhase, string> = {
    open: 'Ouvert',
    voting: 'Vote',
    closed: 'Fermé',
  };

  protected readonly modeLabels: Record<GameMode, string> = {
    individual: 'Individuel',
    team: 'En équipe',
  };

  protected readonly phaseOptions: GamePhase[] = ['open', 'voting', 'closed'];
  protected readonly modeOptions: GameMode[] = ['individual', 'team'];

  readonly editingQuestion = signal<GameQuestion | null>(null);
  readonly isAdding = signal<boolean>(false);
  readonly questionInput = signal<string>('');
  readonly optionsInput = signal<string[]>([]);
  readonly pointsInput = signal<number>(0);
  readonly requiredInput = signal<boolean>(true);
  readonly fieldTypeInput = signal<'short_text' | 'long_text' | 'choice' | 'number'>('short_text');

  constructor() {
    this.route.params.subscribe((p) => {
      this.slug.set(p['slug']);
    });
  }

  ngOnDestroy(): void {}

  async setPhase(phase: GamePhase): Promise<void> {
    const g = this.game();
    if (!g) return;
    await this.data.setGamePhase(g.id, phase);
  }

  async setMode(mode: GameMode): Promise<void> {
    const g = this.game();
    if (!g) return;
    await this.data.updateGameMode(g.id, mode);
  }

  goBack(): void {
    this.router.navigate(['/admin']);
  }

  startAddQuestion(): void {
    this.editingQuestion.set(null);
    this.isAdding.set(true);
    this.questionInput.set('');
    this.optionsInput.set([]);
    this.pointsInput.set(1);
    this.requiredInput.set(true);
    this.fieldTypeInput.set('short_text');
  }

  editQuestion(q: GameQuestion): void {
    this.editingQuestion.set(q);
    this.questionInput.set(q.label ?? '');
    this.optionsInput.set(q.options ?? []);
    this.pointsInput.set(q.points);
    this.requiredInput.set(q.required ?? false);
    this.fieldTypeInput.set(q.field_type as any);
  }

  addOption(): void {
    this.optionsInput.set([...this.optionsInput(), '']);
  }

  removeOption(i: number): void {
    this.optionsInput.set(this.optionsInput().filter((_, idx) => idx !== i));
  }

  onOptionInput(i: number, event: Event): void {
    const el = event.target as HTMLInputElement;
    const opts = [...this.optionsInput()];
    opts[i] = el.value;
    this.optionsInput.set(opts);
  }

  cancelEdit(): void {
    this.editingQuestion.set(null);
    this.isAdding.set(false);
    this.questionInput.set('');
    this.optionsInput.set([]);
  }

  async saveQuestion(): Promise<void> {
    const g = this.game();
    if (!g) return;
    const label = this.questionInput().trim();
    if (!label) return;

    const payload: Omit<GameQuestion, 'id'> = {
      game_id: g.id,
      label,
      helper_text: null,
      field_type: this.fieldTypeInput(),
      options: this.fieldTypeInput() === 'choice' ? this.optionsInput().filter((o) => o.trim()) : null,
      correct_answer: null,
      points: this.pointsInput(),
      required: this.requiredInput(),
      sort_order: this.questions().length + 1,
    };

    if (this.editingQuestion()) {
      await this.data.updateQuestion(this.editingQuestion()!.id, payload);
    } else {
      await this.data.addQuestion(g.id, payload);
    }
    this.cancelEdit();
  }

  async deleteQuestion(q: GameQuestion): Promise<void> {
    if (!confirm(`Supprimer la question « ${q.label} » ?`)) return;
    await this.data.deleteQuestion(q.id);
    if (this.editingQuestion()?.id === q.id) this.cancelEdit();
  }
}
