import { Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { environment } from '../../../environments/environment';
import { PartyDataService } from '../../core/party-data.service';

@Component({
  selector: 'app-home',
  imports: [RouterLink],
  templateUrl: './home.html',
  styleUrl: './home.scss',
})
export class Home {
  protected readonly data = inject(PartyDataService);
  protected readonly appName = environment.appName;

  protected readonly activeGames = computed(() =>
    this.data.gameSummaries().filter((s) => s.game.phase !== 'closed')
  );

  onPlayerChange(event: Event): void {
    const select = event.target as HTMLSelectElement;
    this.data.selectPlayer(select.value);
  }

  getTeamName(teamId: string | null): string | null {
    return this.data.getTeamById(teamId)?.name ?? null;
  }

  teammateNames(): string {
    return this.data
      .selectedPlayerTeammates()
      .map((p) => p.name)
      .join(', ');
  }
}
