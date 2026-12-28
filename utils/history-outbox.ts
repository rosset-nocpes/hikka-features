import { ConvexError } from 'convex/values';

import { STORAGE_KEYS } from '@/constants/storage';

import type { Sitting } from './convex-api';

import { StoredValue } from './stored-value';

/** Sittings the backend takes in one report. */
const BATCH = 50;

/** Sittings that may wait; past it, the oldest are given up. */
const MAX_WAITING = 300;

interface Outbox {
  /** Whose they are: another account's are never sent. */
  hikkaId: string;
  /** Oldest first. */
  sittings: Sitting[];
}

/** The backend will never take these, so asking again is no use. */
const isRefused = (error: unknown) =>
  error instanceof ConvexError &&
  (error.data as { code?: string } | null)?.code === 'INVALID_ARGUMENT';

/**
 * Sittings on their way to the account, kept in storage until the backend
 * has them: the browser may close, or be offline, at any time.
 * Background-only, so that one context edits it.
 */
export class HistoryOutbox {
  private readonly stored = new StoredValue<Outbox>(STORAGE_KEYS.historyOutbox);
  private edits: Promise<unknown> = Promise.resolve();

  /** `record` reports sittings to the backend. */
  constructor(
    private readonly record: (sittings: Sitting[]) => Promise<unknown>,
  ) {}

  /** Adds a sitting, in place of an earlier report of it. */
  add(hikkaId: string, sitting: Sitting) {
    return this.edit(hikkaId, (sittings) =>
      [...sittings.filter(({ key }) => key !== sitting.key), sitting].slice(
        -MAX_WAITING,
      ),
    );
  }

  /** Sends what waits; what fails to go waits for the next time. */
  async send(hikkaId: string) {
    const waiting = await this.edit(hikkaId, (sittings) => sittings);
    for (let start = 0; start < waiting.length; start += BATCH) {
      const batch = waiting.slice(start, start + BATCH);
      try {
        await this.record(batch);
      } catch (error) {
        if (!isRefused(error)) throw error;
        console.error(error);
      }
      await this.remove(hikkaId, batch);
    }
  }

  clear() {
    return this.queue(() => this.stored.remove());
  }

  /** Takes out sittings as they were sent; one that grew since stays. */
  private remove(hikkaId: string, sent: Sitting[]) {
    const reports = new Map(sent.map((sitting) => [sitting.key, sitting]));
    return this.edit(hikkaId, (sittings) =>
      sittings.filter(
        (sitting) =>
          JSON.stringify(reports.get(sitting.key)) !== JSON.stringify(sitting),
      ),
    );
  }

  private edit(hikkaId: string, change: (sittings: Sitting[]) => Sitting[]) {
    return this.queue(async () => {
      const outbox = await this.stored.get();
      const before = outbox?.hikkaId === hikkaId ? outbox.sittings : [];
      const sittings = change(before);
      if (sittings !== before) await this.stored.set({ hikkaId, sittings });
      return sittings;
    });
  }

  /** One edit at a time, as each reads what the last one stored. */
  private queue<T>(edit: () => Promise<T>) {
    const result = this.edits.then(edit);
    this.edits = result.catch(() => undefined);
    return result;
  }
}
