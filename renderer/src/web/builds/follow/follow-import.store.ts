import { Injectable, inject, signal } from '@angular/core';
import type { FollowErrorCode } from '../../background/bridge';
import { FollowService } from './follow.service';

// Shared by the import field and the Library's "Follow this build": one import at a time, its state survives switching tabs.
@Injectable({ providedIn: 'root' })
export class FollowImportStore {
  private readonly follow = inject(FollowService);
  readonly busy = signal(false);
  readonly error = signal<FollowErrorCode | null>(null);

  async run(input: string): Promise<boolean> {
    if (this.busy()) return false;
    this.busy.set(true);
    this.error.set(null);
    try {
      const r = await this.follow.importBuild(input);
      if (!r.ok && r.code !== 'cancelled') this.error.set(r.code);
      return r.ok;
    } catch {
      this.error.set('network');
      return false;
    } finally {
      this.busy.set(false);
    }
  }

  clearError(): void {
    this.error.set(null);
  }
}
