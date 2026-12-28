/** Changing the volume by scrolling over the player, in either view. */
import {
  type FC,
  type KeyboardEvent as ReactKeyboardEvent,
  type RefObject,
  useEffect,
} from 'react';
import { create } from 'zustand';
import MaterialSymbolsMouseOutline from '~icons/material-symbols/mouse-outline';

import {
  MediaButton,
  VolumeIcon,
  VolumeSlider,
} from '@/components/media/controls';
import { STORAGE_KEYS } from '@/constants/storage';
import { StoredValue } from '@/utils/stored-value';

import { useMusic } from './use-music';

/** A wheel's notch, or a press of an arrow key. */
const STEP = 0.05;
/**
 * A scroll event this long is a wheel's notch: their length depends on the
 * browser and the display's scale. Shorter, it's a touchpad's.
 */
const NOTCH_PX = 40;
/** What a touchpad scrolls for one step. */
const STEP_PX = 100;
/** Wheel events closer together than this are one scroll. */
const SCROLL_GAP_MS = 200;
/** How long the level stays after its last change. */
const SHOWN_MS = 1000;
/** After changing the volume this many times, one knows how: no more hint. */
const HINT_USES = 3;

const storedUses = new StoredValue<number>(STORAGE_KEYS.musicVolumeScrolls);

const useVolumeScroll = create(() => ({
  /** The volume is being changed: its level shows. */
  shown: false,
  /** Until it's read, enough of them not to flash the hint. */
  uses: HINT_USES,
}));

void storedUses
  .get()
  .then((uses = 0) => useVolumeScroll.setState({ uses }))
  .catch(() => undefined);

export const useVolumeShown = () => useVolumeScroll((state) => state.shown);

const useLevel = () => useMusic((state) => (state.muted ? 0 : state.volume));

const percentOf = (level: number) => `${Math.round(level * 100)}%`;

let hideTimer = 0;

const changeVolume = (by: number) => {
  const { volume, muted, setVolume } = useMusic.getState();
  // Turned up from muted, it starts from silence.
  const from = muted ? 0 : volume;
  // Rounded, so steps down end at 0 and not a hair over it.
  const to = Math.round(Math.min(1, Math.max(0, from + by)) * 1e4) / 1e4;
  if (to !== from) setVolume(to);

  useVolumeScroll.setState({ shown: true });
  clearTimeout(hideTimer);
  hideTimer = window.setTimeout(() => {
    // Counted once the level is gone, so the hint doesn't leave under it.
    const uses = useVolumeScroll.getState().uses + 1;
    useVolumeScroll.setState({ shown: false, uses });
    if (uses <= HINT_USES) void storedUses.set(uses);
  }, SHOWN_MS);
};

/** The list under the pointer, if it has anywhere to scroll. */
const isOverList = (event: Event) =>
  event
    .composedPath()
    .some(
      (node) =>
        node instanceof Element &&
        node.matches('[data-slot=scroll-area-viewport]') &&
        node.scrollHeight > node.clientHeight,
    );

/**
 * Changes the volume by scrolling over the card, or with the up and down keys
 * inside it, which the returned handler is for. A scroll belongs to what it
 * began over until it ends: the page, the queue or the volume.
 */
export const useScrollVolume = (cardRef: RefObject<HTMLElement | null>) => {
  // React's wheel listeners are passive, so they can't keep the page still.
  useEffect(() => {
    const card = cardRef.current;
    if (!card) return;

    let scrolls: 'page' | 'list' | 'volume' = 'page';
    let scrolledAt = -Infinity;
    let release = 0;

    const handleStart = (event: WheelEvent) => {
      if (event.timeStamp - scrolledAt >= SCROLL_GAP_MS) {
        scrolls = !event.composedPath().includes(card)
          ? 'page'
          : isOverList(event)
            ? 'list'
            : 'volume';
      }
      scrolledAt = event.timeStamp;
    };

    const stopHolding = () =>
      window.removeEventListener('wheel', handleWheel, true);

    const handleWheel = (event: WheelEvent) => {
      // Zooming stays the browser's.
      if (scrolls === 'page' || event.defaultPrevented || event.ctrlKey) return;
      if (scrolls === 'list' && isOverList(event)) return;
      event.preventDefault();

      // Past the card's edge too, or slipping off it, e.g. from the progress
      // line at its bottom, would scroll the page. Only for this scroll: such
      // a listener slows every other one down.
      window.addEventListener('wheel', handleWheel, {
        capture: true,
        passive: false,
      });
      clearTimeout(release);
      release = window.setTimeout(stopHolding, SCROLL_GAP_MS);

      const { deltaX, deltaY, deltaMode } = event;
      if (scrolls === 'list' || Math.abs(deltaX) >= Math.abs(deltaY)) return;
      const isNotch =
        deltaMode !== WheelEvent.DOM_DELTA_PIXEL ||
        Math.abs(deltaY) >= NOTCH_PX;
      const steps = isNotch ? Math.sign(deltaY) : deltaY / STEP_PX;
      changeVolume(-steps * STEP);
    };

    window.addEventListener('wheel', handleStart, {
      capture: true,
      passive: true,
    });
    card.addEventListener('wheel', handleWheel, { passive: false });
    return () => {
      clearTimeout(release);
      stopHolding();
      window.removeEventListener('wheel', handleStart, true);
      card.removeEventListener('wheel', handleWheel);
    };
  }, [cardRef]);

  return (event: ReactKeyboardEvent) => {
    const up = event.key === 'ArrowUp';
    if (!up && event.key !== 'ArrowDown') return;
    // On a slider they move it, and in the queue they scroll it.
    if (
      (event.target as Element).matches('input') ||
      isOverList(event.nativeEvent)
    ) {
      return;
    }
    event.preventDefault();
    changeVolume(up ? STEP : -STEP);
  };
};

/** Says the level to screen readers as it changes. */
export const VolumeStatus = () => {
  const shown = useVolumeShown();
  const level = useLevel();
  return (
    <span role="status" className="sr-only">
      {shown && `Гучність ${percentOf(level)}`}
    </span>
  );
};

/**
 * Whether to say that scrolling changes the volume: until one has done it a
 * few times. What shows it does so only under a mouse.
 */
export const useVolumeHint = () =>
  useVolumeScroll((state) => state.uses < HINT_USES);

export const VolumeHint: FC<{ className?: string }> = ({ className }) => (
  <span
    aria-hidden
    className={cn(
      'text-muted-foreground pointer-events-none flex items-center gap-1 text-xs leading-4 whitespace-nowrap opacity-0 transition-opacity duration-150 ease-out group-hover/view:opacity-100',
      className,
    )}
  >
    <MaterialSymbolsMouseOutline className="size-3.5 shrink-0" />
    Гучність — прокруткою
  </span>
);

/**
 * In the bar, the level takes the place of the progress and its times while
 * it changes. In the text's colour: the accent is the track's progress.
 */
export const BarVolume = () => {
  const shown = useVolumeShown();
  const level = useLevel();
  const percent = percentOf(level);
  return (
    <div
      aria-hidden
      // Steps the row above back, as the progress's own times do.
      data-scrubbing={shown ? '' : undefined}
      className={cn(
        'pointer-events-none absolute inset-x-2 inset-y-0 flex items-center transition-opacity duration-150 ease-out',
        !shown && 'opacity-0',
      )}
    >
      <div className="absolute inset-x-0 bottom-full -mb-0.5 flex h-4 items-center justify-between text-xs leading-4 font-medium tabular-nums">
        <span className="flex items-center gap-1.5 [&_svg]:size-4">
          <VolumeIcon silent={level === 0} volume={level} />
          Гучність
        </span>
        {percent}
      </div>
      <div className="bg-secondary h-2 w-full overflow-hidden rounded-full">
        <div
          className="bg-foreground h-full transition-[width] duration-100 ease-out motion-reduce:transition-none"
          style={{ width: percent }}
        />
      </div>
    </div>
  );
};

/** The full player's volume: a mute button and a slider, the level over it. */
export const VolumeControl = () => {
  const level = useLevel();
  const setVolume = useMusic((state) => state.setVolume);
  const toggleMute = useMusic((state) => state.toggleMute);
  const shown = useVolumeShown();
  const hint = useVolumeHint();
  const silent = level === 0;
  return (
    <>
      <MediaButton
        label={silent ? 'Увімкнути звук' : 'Вимкнути звук'}
        className="text-muted-foreground -ml-1.5"
        onClick={toggleMute}
      >
        <VolumeIcon silent={silent} volume={level} />
      </MediaButton>
      <div className="group/volume relative min-w-0 flex-1">
        {hint && (
          <VolumeHint
            className={cn(
              'absolute -top-1.5 left-0 group-hover/volume:opacity-0',
              shown && 'opacity-0!',
            )}
          />
        )}
        <span
          aria-hidden
          className={cn(
            'pointer-events-none absolute -top-1.5 -translate-x-1/2 text-xs leading-4 font-semibold tabular-nums opacity-0 transition-opacity duration-150 ease-out group-hover/volume:opacity-100 group-has-focus-visible/volume:opacity-100 group-has-data-dragging/volume:opacity-100',
            shown && 'opacity-100',
          )}
          style={{ left: `clamp(1rem, ${level * 100}%, 100% - 1rem)` }}
        >
          {percentOf(level)}
        </span>
        {/* In the text's colour: the accent is the track's progress. */}
        <div className="[--primary:var(--foreground)]">
          <VolumeSlider
            volume={level}
            onChange={setVolume}
            grows
            held={shown}
          />
        </div>
      </div>
    </>
  );
};
