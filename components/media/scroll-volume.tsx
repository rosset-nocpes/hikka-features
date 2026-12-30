/** Changing a floating player's volume by scrolling over it. */
import {
  type FC,
  type KeyboardEvent as ReactKeyboardEvent,
  type RefObject,
  useEffect,
} from 'react';
import { createStore, useStore } from 'zustand';

import { VolumeIcon } from '@/components/media/controls';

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

interface VolumeTarget {
  /** The level now, 0 to 1; 0 while muted, so turning it up starts there. */
  getLevel: () => number;
  /** Unmutes too, unless it's 0. */
  setLevel: (level: number) => void;
}

/** One player's volume, as scrolling over it changes it. */
export const createScrollVolume = ({ getLevel, setLevel }: VolumeTarget) => {
  /** Whether the volume is being changed, which its level shows for. */
  const store = createStore(() => ({ shown: false }));
  let hideTimer = 0;

  const change = (by: number) => {
    const from = getLevel();
    // Rounded, so steps down end at 0 and not a hair over it.
    const to = Math.round(Math.min(1, Math.max(0, from + by)) * 1e4) / 1e4;
    if (to !== from) setLevel(to);

    store.setState({ shown: true });
    clearTimeout(hideTimer);
    hideTimer = window.setTimeout(
      () => store.setState({ shown: false }),
      SHOWN_MS,
    );
  };

  return { store, change };
};

export type ScrollVolume = ReturnType<typeof createScrollVolume>;

export const useVolumeShown = ({ store }: ScrollVolume) =>
  useStore(store, (state) => state.shown);

export const percentOf = (level: number) => `${Math.round(level * 100)}%`;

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
export const useScrollVolume = (
  cardRef: RefObject<HTMLElement | null>,
  { change }: ScrollVolume,
) => {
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
      change(-steps * STEP);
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
  }, [cardRef, change]);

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
    change(up ? STEP : -STEP);
  };
};

interface LevelProps {
  volume: ScrollVolume;
  /** 0 to 1, 0 while muted. */
  level: number;
}

/** Says the level to screen readers as it changes. */
export const VolumeStatus: FC<LevelProps> = ({ volume, level }) => {
  const shown = useVolumeShown(volume);
  return (
    <span role="status" className="sr-only">
      {shown && `Гучність ${percentOf(level)}`}
    </span>
  );
};

/**
 * In the bar, the level takes the place of the progress and its times while
 * it changes. In the text's colour: the accent is the progress.
 */
export const BarVolume: FC<LevelProps> = ({ volume, level }) => {
  const shown = useVolumeShown(volume);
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
