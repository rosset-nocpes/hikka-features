import { create } from 'zustand';

import { usePlayer } from '@/entrypoints/content/features/player/context/player-context';
import {
  type Recap,
  recapsOf,
  requestRecaps,
} from '@/integrations/iframe-player/moon';
import {
  type IFramePlayerEvent,
  isIFramePlayerEvent,
  sendIFramePlayerCommand,
} from '@/integrations/iframe-player/protocol';

interface IFramePlayerState {
  isReady: boolean;
  isPlaying: boolean;
  isMuted: boolean;
  qualities: string[];
  currentQuality: string;
  currentTime: number;
  /** When the player reported `currentTime`, by `Date.now()`. */
  timeAt: number;
  /**
   * Where the last seek went, until the player reports it got there: its
   * reports still give the old time for a moment.
   */
  seeking: { to: number; at: number } | null;
  currentSpeed: number;
  currentSubtitle: string;
  subtitles: string[];
  speedOptions: number[];
  volume: number;
  duration: number;
  isBuffering: boolean;
  bufferedTime: number;
  adInProgress: boolean;
  uiShown: boolean;
  /** Prevents auto-hiding the overlay UI (e.g. while a menu is open) */
  uiLocked: boolean;
  endedCount: number;
  /**
   * The browser refused to play without the user's click, as it does with
   * sound until the page is used. Playing clears it.
   */
  playBlocked: boolean;
  /**
   * The browser refused to carry picture-in-picture over to this episode
   * without the user's click or key press, as when it began by itself.
   */
  pipBlocked: boolean;
  /** The recaps the player marks, if it does (Moon's). */
  recaps: Recap[];
}

interface IFramePlayerActions {
  play: () => void;
  pause: () => void;
  seek: (time: number) => void;
  toggleMute: () => void;
  setCurrentQuality: (quality: string) => void;
  setCurrentSubtitle: (subtitle: string) => void;
  changeVolume: (volume: number) => void;
  changeSpeed: (speed: number) => void;
  checkBuffering: () => void;
  /** Brings the picture-in-picture the browser refused back. */
  retryPiP: () => void;
  reset: () => void;
}

/** A playback change the user asked for, unlike one the player reports. */
export type PlaybackIntent =
  | { type: 'play' | 'pause' }
  | { type: 'seek'; position: number }
  | { type: 'rate'; rate: number };

let playbackIntentListener: ((intent: PlaybackIntent) => void) | undefined;

/** Lets watch together share the user's playback changes with the room. */
export const onPlaybackIntent = (
  listener: ((intent: PlaybackIntent) => void) | undefined,
) => {
  playbackIntentListener = listener;
};

let nextTrackListener: (() => void) | undefined;

/**
 * Lets the player skip to what follows when the episode's player asks: from
 * media keys, or the picture-in-picture window's next button.
 */
export const onNextTrack = (listener: (() => void) | undefined) => {
  nextTrackListener = listener;
};

/** A seek the player hasn't reached by now went elsewhere, e.g. with the room. */
const SEEK_TIMEOUT_MS = 5000;

/** Where the video is, or is about to be after a seek. */
export const playbackTime = ({
  seeking,
  currentTime,
}: Pick<IFramePlayerState, 'seeking' | 'currentTime'>) =>
  seeking?.to ?? currentTime;

const UI_HIDE_MS = 4000;

/** The overlay's controls: shown on activity, hidden again during playback. */
class PlayerControls {
  private hideTimer?: ReturnType<typeof setTimeout>;

  /** Shows the controls, which hide again in a moment. */
  show = () => {
    useIFramePlayer.setState({ uiShown: true });
    this.scheduleHide();
  };

  /** Hides the controls in a moment, unless playback stops or they're held. */
  scheduleHide = () => {
    clearTimeout(this.hideTimer);
    this.hideTimer = setTimeout(() => {
      const { isPlaying, uiLocked } = useIFramePlayer.getState();
      if (isPlaying && !uiLocked) useIFramePlayer.setState({ uiShown: false });
    }, UI_HIDE_MS);
  };

  cancelHide = () => clearTimeout(this.hideTimer);
}

export const playerControls = new PlayerControls();

/** A new episode's player starts from this; its provider sets the speeds. */
const initialPlayback: Omit<IFramePlayerState, 'speedOptions'> = {
  isReady: false,
  isPlaying: false,
  isMuted: false,
  qualities: [],
  currentQuality: '',
  currentTime: 0,
  timeAt: 0,
  seeking: null,
  currentSpeed: 1,
  currentSubtitle: '',
  subtitles: [],
  volume: 1,
  duration: 0,
  isBuffering: false,
  bufferedTime: 0,
  adInProgress: false,
  uiShown: true,
  uiLocked: false,
  endedCount: 0,
  playBlocked: false,
  pipBlocked: false,
  recaps: [],
};

export const useIFramePlayer = create<IFramePlayerState & IFramePlayerActions>(
  (set, get) => ({
    ...initialPlayback,
    speedOptions: [0.25, 0.5, 0.75, 1, 1.25, 1.5, 2],

    play: () => {
      sendIFramePlayerCommand({ action: 'play' });
      playbackIntentListener?.({ type: 'play' });
    },

    pause: () => {
      sendIFramePlayerCommand({ action: 'pause' });
      playbackIntentListener?.({ type: 'pause' });
    },

    toggleMute: () => {
      const { isMuted, volume, changeVolume } = get();
      // Turned all the way down it's silent too: back from there, unmuting
      // alone would stay silent.
      if (volume === 0) changeVolume(0.5);
      sendIFramePlayerCommand({
        action: isMuted || volume === 0 ? 'unmute' : 'mute',
      });
    },

    seek: (time: number) => {
      set({ seeking: { to: time, at: Date.now() } });
      sendIFramePlayerCommand({ action: 'seek', value: time });
      playbackIntentListener?.({ type: 'seek', position: time });
    },

    setCurrentQuality: (quality: string) => {
      const { qualities } = get();
      const index = qualities.indexOf(quality);

      sendIFramePlayerCommand({
        action: 'set-quality',
        value: quality,
        index,
      });
    },

    setCurrentSubtitle: (subtitle: string) => {
      const { subtitles } = get();
      const index = subtitles.indexOf(subtitle);

      sendIFramePlayerCommand({
        action: 'set-subtitle',
        value: subtitle,
        index,
      });
    },

    changeVolume: (volume: number) => {
      sendIFramePlayerCommand({ action: 'set-volume', value: volume });
    },

    changeSpeed: (speed: number) => {
      const { speedOptions } = get();
      const index = speedOptions.indexOf(speed);

      sendIFramePlayerCommand({
        action: 'set-speed',
        value: speed,
        index,
      });
      playbackIntentListener?.({ type: 'rate', rate: speed });
    },

    checkBuffering: () => {
      sendIFramePlayerCommand({ action: 'get-buffered' });
    },

    retryPiP: () => {
      if (!get().pipBlocked || !usePlayer.getState().videoPiPActive) return;
      set({ pipBlocked: false });
      sendIFramePlayerCommand({ action: 'enter-picture-in-picture' });
    },

    reset: () => set(initialPlayback),
  }),
);

const getCurrentPlayerIFrame = () => {
  const selector = 'iframe#hikka-features-player';
  return (
    usePlayer
      .getState()
      .container?.querySelector<HTMLIFrameElement>(selector) ??
    document.querySelector<HTMLIFrameElement>(selector)
  );
};

const set = useIFramePlayer.setState;

const strings = (value: unknown) =>
  Array.isArray(value)
    ? value.filter((item): item is string => typeof item === 'string' && !!item)
    : [];

/** The selected subtitle, or the list of them. */
const subtitles = ({ data, answer }: IFramePlayerEvent) => {
  if (data !== undefined) {
    set({ currentSubtitle: typeof data === 'string' ? data : '' });
  } else if (Array.isArray(answer)) {
    set({ subtitles: strings(answer) });
  }
};

/** How long a player gets to load its qualities before it's asked again. */
const QUALITY_RETRY_MS = 500;
const QUALITY_RETRIES = 10;
const qualityRetries = { 'get-quality': 0, 'get-qualities': 0 };

/**
 * Players answer `1` while their qualities load: asks again a little later,
 * a few times, rather than as fast as they answer.
 */
const askAgain = (action: keyof typeof qualityRetries) => {
  if (qualityRetries[action] >= QUALITY_RETRIES) return;
  qualityRetries[action] += 1;
  setTimeout(() => sendIFramePlayerCommand({ action }), QUALITY_RETRY_MS);
};

/** How the store follows each event the episode's player reports. */
const PLAYER_EVENTS: Record<string, (event: IFramePlayerEvent) => void> = {
  // The last episode's picture-in-picture closed with its player: this one's
  // takes over. Asked for this early, while the click that changed the episode
  // still counts; the player waits until the video can.
  attached: () => {
    if (usePlayer.getState().videoPiPActive) {
      sendIFramePlayerCommand({ action: 'enter-picture-in-picture' });
    }
  },
  'pip-blocked': () => set({ pipBlocked: true }),
  // Each episode's player says so once, so the last one's recaps go.
  inited: () => set({ isReady: true, recaps: [] }),
  start: () => {
    qualityRetries['get-quality'] = 0;
    qualityRetries['get-qualities'] = 0;
    const iframe = getCurrentPlayerIFrame();
    if (iframe) requestRecaps(iframe);
    sendIFramePlayerCommand({ action: 'get-quality' });
    sendIFramePlayerCommand({ action: 'get-qualities' });
    sendIFramePlayerCommand({ action: 'get-subtitles' });
    sendIFramePlayerCommand({ action: 'get-volume' });
  },
  play: () => set({ isPlaying: true, playBlocked: false }),
  'play-blocked': () => {
    if (!useIFramePlayer.getState().isPlaying) set({ playBlocked: true });
  },
  pause: () => set({ isPlaying: false }),
  end: () =>
    set((state) => ({ endedCount: state.endedCount + 1, isPlaying: false })),
  nexttrack: () => nextTrackListener?.(),
  duration: ({ data }) => set({ duration: Number(data) }),
  time: ({ data }) =>
    set(({ seeking }) => {
      const currentTime = Number(data);
      const timeAt = Date.now();
      const arrived =
        !seeking ||
        Math.abs(currentTime - seeking.to) <= 1 ||
        timeAt - seeking.at > SEEK_TIMEOUT_MS;
      return { currentTime, timeAt, seeking: arrived ? null : seeking };
    }),
  mute: () => set({ isMuted: true }),
  unmute: () => set({ isMuted: false }),
  volume: ({ data, answer }) => set({ volume: Number(data ?? answer) }),
  quality: ({ data, answer }) => {
    const quality = data ?? answer;
    if (typeof quality !== 'string' || !quality) return;
    if (quality === '1') askAgain('get-quality');
    else set({ currentQuality: quality });
  },
  qualities: ({ answer }) => {
    if (!Array.isArray(answer)) return;
    if (answer[0] === 1) askAgain('get-qualities');
    else set({ qualities: strings(answer) });
  },
  speed: ({ data, answer }) => {
    if (data || answer) set({ currentSpeed: Number(data || answer) });
  },
  vast_start: () => set({ adInProgress: true }),
  vast_finish: () => set({ adInProgress: false }),
  buffering: () => set({ isBuffering: true }),
  buffered: ({ answer }) =>
    set({ isBuffering: false, bufferedTime: Number(answer) }),
  // Loaded more, still waiting for enough to play.
  'buffer-progress': ({ answer }) => set({ bufferedTime: Number(answer) }),
  subtitle: subtitles,
  subtitles,
  pip: ({ data }) => {
    set({ pipBlocked: false });
    const { setVideoPiPActive } = usePlayer.getState();
    if (!data) setVideoPiPActive(false);
    else if (
      useSettings.getState().features.player.miniModeType === 'video-native'
    ) {
      setVideoPiPActive(true);
    }
  },
  ui: ({ data }) => {
    const shouldShow = Boolean(data);
    if (
      !shouldShow &&
      (useIFramePlayer.getState().uiLocked ||
        usePlayer.getState().overlay?.matches(':hover'))
    ) {
      return;
    }
    set({ uiShown: shouldShow });
  },
};

/** Events that count before the player is ready; the bridge's own, but one. */
const BEFORE_READY = new Set(['inited', 'attached', 'pip', 'pip-blocked']);

window.addEventListener('message', (event: MessageEvent) => {
  if (event.data === 'hikka-features-player-check') {
    const iframeWindow = getCurrentPlayerIFrame()?.contentWindow;
    event.ports[0]?.postMessage(
      !!iframeWindow && event.source === iframeWindow,
    );
    event.ports[0]?.close();
    return;
  }

  const recaps = recapsOf(event.data);
  if (!recaps && !isIFramePlayerEvent(event.data)) return;
  const iframeWindow = getCurrentPlayerIFrame()?.contentWindow;
  if (!iframeWindow || event.source !== iframeWindow) return;
  if (recaps) {
    set({ recaps });
    return;
  }
  if (!isIFramePlayerEvent(event.data)) return;
  if (
    !BEFORE_READY.has(event.data.event) &&
    !useIFramePlayer.getState().isReady
  ) {
    return;
  }
  if (Object.hasOwn(PLAYER_EVENTS, event.data.event)) {
    PLAYER_EVENTS[event.data.event]!(event.data);
  }
});
