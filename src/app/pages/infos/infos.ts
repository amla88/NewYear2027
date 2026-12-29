import { Component, DestroyRef, inject, signal } from '@angular/core';
import { environment } from '../../../environments/environment';
import { PartyDataService } from '../../core/party-data.service';

interface Countdown {
  done: boolean;
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
}

@Component({
  selector: 'app-infos',
  templateUrl: './infos.html',
  styleUrl: './infos.scss',
})
export class Infos {
  protected readonly data = inject(PartyDataService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly targetMs = new Date(environment.partyTargetDate).getTime();

  protected readonly countdown = signal<Countdown>(this.computeCountdown());

  constructor() {
    const timer = setInterval(() => {
      this.countdown.set(this.computeCountdown());
    }, 1000);
    this.destroyRef.onDestroy(() => clearInterval(timer));
  }

  splitLines(content: string): string[] {
    return content
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => l.length > 0);
  }

  private computeCountdown(): Countdown {
    const diff = this.targetMs - Date.now();
    if (diff <= 0) {
      return { done: true, days: 0, hours: 0, minutes: 0, seconds: 0 };
    }
    const totalSeconds = Math.floor(diff / 1000);
    return {
      done: false,
      days: Math.floor(totalSeconds / 86400),
      hours: Math.floor((totalSeconds % 86400) / 3600),
      minutes: Math.floor((totalSeconds % 3600) / 60),
      seconds: totalSeconds % 60,
    };
  }
}
