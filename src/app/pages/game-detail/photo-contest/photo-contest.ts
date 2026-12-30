import { Component, computed, effect, inject, input, signal } from '@angular/core';
import { Game, PhotoEntry } from '../../../core/models';
import { PartyDataService } from '../../../core/party-data.service';

@Component({
  selector: 'app-photo-contest',
  templateUrl: './photo-contest.html',
  styleUrl: './photo-contest.scss',
})
export class PhotoContest {
  protected readonly data = inject(PartyDataService);
  readonly game = input.required<Game>();

  protected readonly captionInput = signal<string>('');
  protected readonly uploading = signal<boolean>(false);
  protected readonly votingEntryId = signal<string | null>(null);
  protected readonly actionMessage = signal<string | null>(null);
  protected readonly actionError = signal<string | null>(null);
  protected readonly lightboxUrl = signal<string | null>(null);
  protected readonly lightboxCaption = signal<string>('');

  protected readonly myEntry = computed<PhotoEntry | undefined>(() => {
    const playerId = this.data.selectedPlayerId();
    if (!playerId) return undefined;
    return this.data.getPlayerPhotoEntry(this.game().id, playerId);
  });

  protected readonly entries = computed(() =>
    this.data.getPhotoEntriesForGame(
      this.game().id,
      this.game().phase === 'closed' || this.game().phase === 'termine'
    )
  );

  protected readonly totalPhotos = computed(() => this.entries().length);
  protected readonly totalVotes = computed(() => this.data.getPhotoVotesCount(this.game().id));

  protected readonly myVoteEntryId = computed<string | null>(
    () => this.entries().find((e) => e.isVotedByCurrentPlayer)?.entry.id ?? null
  );

  constructor() {
    effect(() => {
      const existing = this.myEntry();
      this.captionInput.set(existing?.caption ?? '');
    });
  }

  onCaptionInput(event: Event): void {
    this.captionInput.set((event.target as HTMLInputElement).value);
  }

  async onFileSelected(event: Event): Promise<void> {
    const inputEl = event.target as HTMLInputElement;
    const file = inputEl.files?.[0];
    inputEl.value = '';
    if (!file) return;

    const playerId = this.data.selectedPlayerId();
    if (!playerId) {
      this.actionError.set("Sélectionnez d'abord votre prénom dans la liste ci-dessus.");
      return;
    }

    if (this.game().phase !== 'open') {
      this.actionError.set('Les dépôts de photos sont clôturés.');
      return;
    }

    this.uploading.set(true);
    this.actionError.set(null);
    this.actionMessage.set(null);

    try {
      const hadPrevious = Boolean(this.myEntry());
      await this.data.uploadPhoto(this.game().id, playerId, file, this.captionInput());
      this.actionMessage.set(
        hadPrevious ? 'Votre photo a bien été remplacée ! 📸' : 'Votre photo est bien enregistrée ! 📸'
      );
    } catch (err) {
      this.actionError.set(
        err instanceof Error ? err.message : "Impossible d'envoyer la photo."
      );
    } finally {
      this.uploading.set(false);
    }
  }

  async onSaveCaption(): Promise<void> {
    const entry = this.myEntry();
    if (!entry) return;

    this.uploading.set(true);
    this.actionError.set(null);
    this.actionMessage.set(null);
    try {
      await this.data.updatePhotoCaption(entry.id, this.captionInput());
      this.actionMessage.set('Légende mise à jour !');
    } catch (err) {
      this.actionError.set(
        err instanceof Error ? err.message : 'Impossible de mettre à jour la légende.'
      );
    } finally {
      this.uploading.set(false);
    }
  }

  async onDeleteMyPhoto(): Promise<void> {
    const entry = this.myEntry();
    if (!entry) return;
    if (!confirm('Retirer votre photo du concours ?')) return;

    this.uploading.set(true);
    this.actionError.set(null);
    this.actionMessage.set(null);
    try {
      await this.data.deletePhotoEntry(entry);
      this.captionInput.set('');
      this.actionMessage.set('Votre photo a été retirée.');
    } catch (err) {
      this.actionError.set(
        err instanceof Error ? err.message : 'Impossible de supprimer la photo.'
      );
    } finally {
      this.uploading.set(false);
    }
  }

  async onVote(entryId: string): Promise<void> {
    const playerId = this.data.selectedPlayerId();
    if (!playerId) {
      this.actionError.set("Sélectionnez d'abord votre prénom pour voter.");
      return;
    }
    if (this.game().phase !== 'voting') return;

    this.votingEntryId.set(entryId);
    this.actionError.set(null);
    this.actionMessage.set(null);
    try {
      await this.data.castPhotoVote(this.game().id, entryId, playerId);
      this.actionMessage.set('Votre vote est enregistré ! Vous pouvez le changer tant que le vote est ouvert.');
    } catch (err) {
      this.actionError.set(
        err instanceof Error ? err.message : "Impossible d'enregistrer votre vote."
      );
    } finally {
      this.votingEntryId.set(null);
    }
  }

  openLightbox(url: string, caption: string): void {
    this.lightboxUrl.set(url);
    this.lightboxCaption.set(caption);
  }

  closeLightbox(): void {
    this.lightboxUrl.set(null);
    this.lightboxCaption.set('');
  }
}
