import { Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { PartyDataService } from '../../core/party-data.service';

@Component({
  selector: 'app-leaderboard',
  imports: [RouterLink],
  templateUrl: './leaderboard.html',
  styleUrl: './leaderboard.scss',
})
export class Leaderboard {
  protected readonly data = inject(PartyDataService);

  formatPoints(value: number): string {
    return `${value} pt${Math.abs(value) > 1 ? 's' : ''}`;
  }
}