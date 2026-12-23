import {
  MAX_TIME_STEP,
  PLAYED_SHARE,
  WATCHED_SHARE,
} from '../player.constants';

/** What the user keeps about an anime in their hikka.io list. */
export interface WatchArgs {
  status: 'planned' | 'watching' | 'completed' | 'on_hold' | 'dropped';
  /** Episodes watched. */
  episodes: number;
  score: number;
  rewatches: number;
  note: string | null;
  start_date: number | null;
  end_date: number | null;
}

interface EpisodeCounts {
  episodes_total?: number | null;
  episodes_released?: number | null;
}

/** Seconds played between two of the player's time reports; a seek is none. */
export const playedBetween = (from: number, to: number) =>
  to > from && to - from <= MAX_TIME_STEP ? to - from : 0;

/**
 * Whether an episode counts as watched: it is near its end, and enough of it
 * played for the user not to have just skipped there.
 */
export const isWatched = (playback: {
  time: number;
  duration: number;
  /** Seconds of it that played. */
  played: number;
}) =>
  playback.duration > 0 &&
  playback.time / playback.duration > WATCHED_SHARE &&
  playback.played / playback.duration >= PLAYED_SHARE;

export type MarkPlan =
  | { action: 'skip' }
  /** `ask` where the user may not want it: the list would say more than they did. */
  | { action: 'save' | 'ask'; args: WatchArgs };

/**
 * What a watched `episode` changes in the user's list, where the anime is
 * `entry`, or null when it isn't there. The episode after their progress is
 * saved; adding the anime or passing over episodes is asked about first.
 */
export const planMark = (
  entry: WatchArgs | null,
  { episodes_total: total, episodes_released: released }: EpisodeCounts,
  episode: number,
): MarkPlan => {
  const progress = entry?.episodes ?? 0;
  if (!Number.isInteger(episode) || episode <= progress) {
    return { action: 'skip' };
  }

  const isNext = episode === progress + 1;
  // Some teams number episodes across seasons, so theirs isn't hikka.io's.
  // Its count of released ones may lag, which the next episode is let off.
  if (
    (total && episode > total) ||
    (!isNext && released && episode > released)
  ) {
    return { action: 'skip' };
  }

  return {
    action: entry && isNext ? 'save' : 'ask',
    args: {
      score: entry?.score ?? 0,
      rewatches: entry?.rewatches ?? 0,
      note: entry?.note ?? null,
      start_date: entry?.start_date ?? null,
      end_date: entry?.end_date ?? null,
      episodes: episode,
      status:
        episode === total || entry?.status === 'completed'
          ? 'completed'
          : 'watching',
    },
  };
};
