import { Component, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Game, GameMode, GamePhase } from '../../../core/models';
import { PartyDataService } from '../../../core/party-data.service';

@Component({
  selector: 'app-game-settings',
  templateUrl: './game-settings.html',
  styleUrl: './game-settings.scss',
  standalone: true,
  imports: [RouterLink],
})
export class GameSettings {
  protected readonly data = inject(PartyDataService);
  protected readonly route = inject(ActivatedRoute);
  protected readonly router = inject(Router);

  readonly slug = signal<string>('');
  readonly game = computed<Game | undefined>(() =>
    this.data.games().find((g) => g.slug === this.slug())
  );

  constructor() {
    this.route.params.subscribe((p) => {
      this.slug.set(p['slug']);
    });
  }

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
}
