import { useIFramePlayer } from '@/hooks/use-iframe-player';

import { usePlayer } from '../context/player-context';
import { markWatched, type WatchedEpisode } from './mark-watched';
import { isWatched, playedBetween } from './rules';

type Playback = ReturnType<typeof useIFramePlayer.getState>;

/**
 * Follows what the open player plays, and marks each episode watched once.
 * It goes by the player's own anime, never the page's, which may be any.
 */
class WatchTracker {
  private watching?: WatchedEpisode;
  /** Seconds of the episode that played, from any of its sources. */
  private played = 0;
  private lastTime?: number;
  private marked = false;
  /**
   * The playback is the episode's: right after a switch, the player still
   * reports the previous one's, until it is reset.
   */
  private loaded = false;
  private unsubscribers: (() => void)[] = [];

  start() {
    this.stop();
    this.followEpisode();
    this.unsubscribers = [
      usePlayer.subscribe(this.followEpisode),
      useIFramePlayer.subscribe(this.followPlayback),
    ];
  }

  stop() {
    this.unsubscribers.forEach((unsubscribe) => unsubscribe());
    this.unsubscribers = [];
    this.watching = undefined;
  }

  private followEpisode = () => {
    const { slug, currentEpisode } = usePlayer.getState();
    const episode = currentEpisode?.episode;
    if (this.watching?.slug === slug && this.watching?.episode === episode) {
      return;
    }

    this.watching =
      slug && episode !== undefined ? { slug, episode } : undefined;
    this.played = 0;
    this.lastTime = undefined;
    this.marked = false;
    this.loaded = !useIFramePlayer.getState().isReady;
  };

  private followPlayback = (state: Playback, previous: Playback) => {
    if (!state.isReady) {
      this.loaded = true;
      this.lastTime = undefined;
      return;
    }
    if (
      !this.watching ||
      !this.loaded ||
      this.marked ||
      state.adInProgress ||
      state.currentTime === previous.currentTime
    ) {
      return;
    }

    const { currentTime: time, duration } = state;
    if (this.lastTime !== undefined) {
      this.played += playedBetween(this.lastTime, time);
    }
    this.lastTime = time;

    if (
      isWatched({ time, duration, played: this.played }) &&
      useSettings.getState().features.player.autoMark
    ) {
      this.marked = true;
      void markWatched(this.watching);
    }
  };
}

export const watchTracker = new WatchTracker();
