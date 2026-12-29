import { Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { PartyDataService } from '../../core/party-data.service';

@Component({
  selector: 'app-games',
  imports: [RouterLink],
  templateUrl: './games.html',
  styleUrl: './games.scss',
})
export class Games {
  protected readonly data = inject(PartyDataService);

  async refresh(): Promise<void> {
    await this.data.loadAll();
  }

  firstLine(text: string): string {
    return text.split('\n')[0] ?? '';
  }
}
