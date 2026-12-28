import type { Sitting } from '@/utils/convex-api';

import { account } from '@/utils/account';
import { sendToBackground } from '@/utils/messaging';

import {
  MAX_SITTING_TICK_MS,
  MIN_SITTING_SECONDS,
  SITTING_GAP_MS,
  SITTING_SAVE_MS,
  SITTING_TICK_MS,
} from './core.constants';

/** What the player, reader or music player shows at one moment. */
interface Moment extends Pick<Sitting, 'subject' | 'finished' | 'companions'> {
  /** It really plays or is being read: not paused, loading or left open. */
  active: boolean;
}

/**
 * Keeps what the user watches, reads or listens to for their year's recap.
 * Looks at `current` every few seconds and counts the time it was active;
 * another subject, or a long pause, begins another sitting. The background
 * sends them to the account.
 */
export class SittingRecorder {
  private sitting?: Sitting;
  private timer?: ReturnType<typeof setInterval>;
  private lookedAt = 0;
  private activeAt = 0;
  private savedAt = 0;

  /** `current` gets the seconds the sitting has lasted. */
  constructor(
    private readonly current: (seconds: number) => Moment | undefined,
  ) {}

  start() {
    if (this.timer !== undefined) return;
    this.lookedAt = Date.now();
    this.timer = setInterval(this.look, SITTING_TICK_MS);
    // Leaving the page; one restored from the back/forward cache goes on.
    window.addEventListener('pagehide', this.save);
  }

  stop() {
    if (this.timer === undefined) return;
    this.look();
    clearInterval(this.timer);
    this.timer = undefined;
    window.removeEventListener('pagehide', this.save);
    this.end();
  }

  /** Counts seconds of an opening, ending or recap the user skipped. */
  skipped(seconds: number) {
    // One right at the start comes before the first look.
    if (this.timer !== undefined) this.look();
    if (!this.sitting || !(seconds > 0)) return;
    this.sitting.skipped = (this.sitting.skipped ?? 0) + seconds;
  }

  private look = () => {
    const now = Date.now();
    const elapsed = now - this.lookedAt;
    this.lookedAt = now;

    let moment = this.current(this.sitting?.seconds ?? 0);
    if (
      this.sitting &&
      (now - this.activeAt > SITTING_GAP_MS ||
        JSON.stringify(moment?.subject) !==
          JSON.stringify(this.sitting.subject))
    ) {
      this.end();
      moment = this.current(0);
    }
    if (!moment?.active) return;

    this.activeAt = now;
    if (!this.sitting) {
      this.savedAt = now;
      this.sitting = {
        key: crypto.randomUUID(),
        startedAt: now,
        utcOffset: -new Date(now).getTimezoneOffset(),
        seconds: 0,
        subject: moment.subject,
      };
    } else if (elapsed > 0 && elapsed <= MAX_SITTING_TICK_MS) {
      this.sitting.seconds += elapsed / 1_000;
    }

    const { sitting } = this;
    if (moment.finished) sitting.finished = true;
    if (moment.companions?.length) {
      sitting.companions = [
        ...new Set([...(sitting.companions ?? []), ...moment.companions]),
      ];
    }
    if (now - this.savedAt >= SITTING_SAVE_MS) this.save();
  };

  private end() {
    this.save();
    this.sitting = undefined;
  }

  private save = () => {
    const { sitting } = this;
    if (!sitting || sitting.seconds < MIN_SITTING_SECONDS) return;
    if (!account.signedIn) return;
    this.savedAt = Date.now();
    const report = {
      ...sitting,
      seconds: Math.round(sitting.seconds),
      ...(sitting.skipped && { skipped: Math.round(sitting.skipped) }),
    };
    // Async, as sending throws at once after the extension was updated.
    void (async () =>
      sendToBackground('record-sitting', { sitting: report }))().catch(
      console.error,
    );
  };
}
