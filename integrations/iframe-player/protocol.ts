import { sendToBackground } from '@/utils/messaging';

const IFRAME_PLAYER_COMMAND_TYPE = 'iframe-player-command';

const SIMPLE_COMMAND_ACTIONS = [
  'play',
  'pause',
  'mute',
  'unmute',
  'get-volume',
  'get-quality',
  'get-qualities',
  'get-subtitles',
  'get-buffered',
  'toggle-picture-in-picture',
] as const;

type SimpleCommandAction = (typeof SIMPLE_COMMAND_ACTIONS)[number];

type SimpleCommand = {
  [Action in SimpleCommandAction]: { action: Action };
}[SimpleCommandAction];

export type IFramePlayerCommandPayload =
  | SimpleCommand
  | { action: 'seek'; value: number }
  /**
   * Plays at `value` times the chosen speed, without the player or its
   * speed setting knowing, to catch up with others a little at a time; 1
   * ends it.
   */
  | { action: 'nudge'; value: number }
  | { action: 'set-volume'; value: number }
  | { action: 'set-speed'; value: number; index: number }
  | { action: 'set-quality'; value: string; index: number }
  | { action: 'set-subtitle'; value: string; index: number }
  | { action: 'set-subtitle-look'; value: SubtitleLook };

/**
 * How the user wants subtitles drawn: libass for ASS (the release's look,
 * with theirs on its dialogue) or the overlay for everything.
 */
export interface SubtitleLook {
  renderer: 'libass' | 'simple';
  /** Times the size. */
  scale: number;
  /** `#rrggbb`, or none for the release's. */
  color?: string;
  background: 'outline' | 'shadow' | 'box';
}

type IFramePlayerCommand = IFramePlayerCommandPayload & {
  type: typeof IFRAME_PLAYER_COMMAND_TYPE;
};

/** The commands a bridge forwards to its player; the base handles the rest. */
export type IFramePlayerBridgeCommand = Exclude<
  IFramePlayerCommandPayload,
  { action: 'toggle-picture-in-picture' | 'nudge' | 'set-subtitle-look' }
>;

export interface IFramePlayerEvent {
  event: string;
  data?: unknown;
  answer?: unknown;
}

/** Sends `command` to the episode's player through the background. */
export const sendIFramePlayerCommand = (command: IFramePlayerCommandPayload) =>
  sendToBackground(IFRAME_PLAYER_COMMAND_TYPE, command);

export const isIFramePlayerCommand = (
  message: unknown,
): message is IFramePlayerCommand => {
  if (!message || typeof message !== 'object') return false;

  const candidate = message as Record<string, unknown>;
  if (
    candidate.type !== IFRAME_PLAYER_COMMAND_TYPE ||
    typeof candidate.action !== 'string'
  ) {
    return false;
  }

  if (SIMPLE_COMMAND_ACTIONS.some((action) => action === candidate.action)) {
    return true;
  }

  switch (candidate.action) {
    case 'seek':
    case 'set-volume':
      return isFiniteNumber(candidate.value);
    case 'nudge':
      return (
        isFiniteNumber(candidate.value) &&
        candidate.value >= MIN_NUDGE &&
        candidate.value <= MAX_NUDGE
      );
    case 'set-speed':
      return (
        isFiniteNumber(candidate.value) && Number.isInteger(candidate.index)
      );
    case 'set-quality':
    case 'set-subtitle':
      return (
        typeof candidate.value === 'string' && Number.isInteger(candidate.index)
      );
    case 'set-subtitle-look':
      return isSubtitleLook(candidate.value);
    default:
      return false;
  }
};

const isSubtitleLook = (value: unknown): value is SubtitleLook => {
  if (!value || typeof value !== 'object') return false;
  const look = value as Record<string, unknown>;
  return (
    (look.renderer === 'libass' || look.renderer === 'simple') &&
    isFiniteNumber(look.scale) &&
    look.scale > 0 &&
    look.scale <= 4 &&
    (look.color === undefined ||
      (typeof look.color === 'string' && /^#[0-9a-f]{6}$/i.test(look.color))) &&
    (look.background === 'outline' ||
      look.background === 'shadow' ||
      look.background === 'box')
  );
};

/** How far a nudge may move the speed: enough to catch up, not to be heard. */
const MIN_NUDGE = 0.8;
const MAX_NUDGE = 1.2;

const isFiniteNumber = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value);

export const isIFramePlayerEvent = (
  message: unknown,
): message is IFramePlayerEvent =>
  !!message &&
  typeof message === 'object' &&
  'event' in message &&
  typeof message.event === 'string';
