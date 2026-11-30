import { create } from 'zustand';

import { SUBTITLE_COLORS, SUBTITLE_SIZES } from '@/constants/subtitles';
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
  type SubtitleLook,
} from '@/integrations/iframe-player/protocol';
import {
  type Caption,
  isCaptionList,
} from '@/integrations/iframe-player/subtitle-format';

interface IFramePlayerState {
  isReady: boolean;
  isPlaying: boolean;
  isMuted: boolean;
  qualities: string[];
  currentQuality: string;
  currentTime: number;
  /** When the player reported `currentTime`, by `Date.now()`. */
  timeAt: number;
  currentSpeed: number;
  currentSubtitle: string;
  subtitles: string[];
  /** The subtitle lines on screen, when the extension draws them. */
  captions: Caption[];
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
  /** The recaps the player marks, if it does (Moon's). */
  recaps: Recap[];
}

interface IFramePlayerActions {
  play: () => void;
  pause: () => void;
  seek: (time: number) => void;
  toggleMute: () => void;
  setCurrentQuality: (quality: string) => void;
  /** The user's pick, remembered for the team's kind (dub or subtitles). */
  setCurrentSubtitle: (subtitle: string) => void;
  /** Off, or back to the track last picked (else the first). */
  toggleSubtitles: () => void;
  changeVolume: (volume: number) => void;
  changeSpeed: (speed: number) => void;
  checkBuffering: () => void;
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
  currentSpeed: 1,
  currentSubtitle: '',
  subtitles: [],
  captions: [],
  volume: 1,
  duration: 0,
  isBuffering: false,
  bufferedTime: 0,
  adInProgress: false,
  uiShown: true,
  uiLocked: false,
  endedCount: 0,
  playBlocked: false,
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
      sendIFramePlayerCommand({ action: get().isMuted ? 'unmute' : 'mute' });
    },

    seek: (time: number) => {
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
      selectSubtitle(subtitle);
      const kind = usePlayer.getState().team?.translationType ?? 'dub';
      const { features, updateFeatureSettings } = useSettings.getState();
      updateFeatureSettings('player', {
        subtitleChoice: { ...features.player.subtitleChoice, [kind]: subtitle },
      });
    },

    toggleSubtitles: () => {
      const { subtitles, currentSubtitle, setCurrentSubtitle } = get();
      if (!subtitles.length) return;
      if (currentSubtitle) {
        setCurrentSubtitle('');
        return;
      }
      setCurrentSubtitle(findSubtitle(subtitles, lastShown) ?? subtitles[0]!);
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

/**
 * The user's subtitle look, for the bridge, where libass draws ASS. White
 * leaves a release's dialogue its own colour, which is nearly always white.
 */
const subtitleLook = (): SubtitleLook => {
  const { subtitleRenderer, subtitleSize, subtitleColor, subtitleBackground } =
    useSettings.getState().features.player;
  return {
    renderer: subtitleRenderer,
    scale:
      SUBTITLE_SIZES.find(({ value }) => value === subtitleSize)?.scale ?? 1,
    color:
      subtitleColor === 'white'
        ? undefined
        : SUBTITLE_COLORS.find(({ value }) => value === subtitleColor)?.color,
    background: subtitleBackground,
  };
};

const sendSubtitleLook = () =>
  sendIFramePlayerCommand({
    action: 'set-subtitle-look',
    value: subtitleLook(),
  });

useSettings.subscribe((state, previous) => {
  const now = state.features.player;
  const before = previous.features.player;
  if (
    useIFramePlayer.getState().isReady &&
    (now.subtitleRenderer !== before.subtitleRenderer ||
      now.subtitleSize !== before.subtitleSize ||
      now.subtitleColor !== before.subtitleColor ||
      now.subtitleBackground !== before.subtitleBackground)
  ) {
    sendSubtitleLook();
  }
});

/** The track last shown, which `toggleSubtitles` brings back. */
let lastShown: string | undefined;

const selectSubtitle = (subtitle: string) =>
  sendIFramePlayerCommand({
    action: 'set-subtitle',
    value: subtitle,
    index: useIFramePlayer.getState().subtitles.indexOf(subtitle),
  });

/** The track named `name` (ignoring case), if there is one. */
const findSubtitle = (subtitles: string[], name: string | undefined) => {
  const wanted = name?.trim().toLowerCase();
  return wanted
    ? subtitles.find((subtitle) => subtitle.trim().toLowerCase() === wanted)
    : undefined;
};

/**
 * The track to start an episode with: none until the user picks one, as
 * the players do (a subtitled team's upload is often hard-subbed as well,
 * so its file would show the lines twice). Then the pick for the team's
 * kind: the same track if this upload has it, else, for subtitled teams,
 * the first; dubs' picks are often signs only, which others' may lack.
 */
const startingSubtitle = (subtitles: string[]) => {
  const kind = usePlayer.getState().team?.translationType ?? 'dub';
  const choice = useSettings.getState().features.player.subtitleChoice[kind];
  if (!choice) return '';
  return (
    findSubtitle(subtitles, choice) ??
    (kind === 'sub' ? (subtitles[0] ?? '') : '')
  );
};

/** The selected subtitle, or the list of them, which picks one to start. */
const subtitles = ({ data, answer }: IFramePlayerEvent) => {
  if (data !== undefined) {
    const current = typeof data === 'string' ? data : '';
    set({ currentSubtitle: current });
    if (current) lastShown = current;
  } else if (Array.isArray(answer)) {
    const list = strings(answer);
    set({ subtitles: list });
    const starting = startingSubtitle(list);
    if (starting) selectSubtitle(starting);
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
  // Each episode's player says so once, so the last one's recaps go.
  inited: () => set({ isReady: true, recaps: [] }),
  start: () => {
    qualityRetries['get-quality'] = 0;
    qualityRetries['get-qualities'] = 0;
    const iframe = getCurrentPlayerIFrame();
    if (iframe) requestRecaps(iframe);
    sendIFramePlayerCommand({ action: 'get-quality' });
    sendIFramePlayerCommand({ action: 'get-qualities' });
    // Before the track, so it's drawn in the look from the start.
    sendSubtitleLook();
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
  time: ({ data }) => set({ currentTime: Number(data), timeAt: Date.now() }),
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
  captions: ({ data }) => set({ captions: isCaptionList(data) ? data : [] }),
  pip: ({ data }) => {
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
  if (event.data.event !== 'inited' && !useIFramePlayer.getState().isReady) {
    return;
  }
  if (Object.hasOwn(PLAYER_EVENTS, event.data.event)) {
    PLAYER_EVENTS[event.data.event]!(event.data);
  }
});
