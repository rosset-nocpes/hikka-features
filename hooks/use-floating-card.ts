import {
  type PointerEvent as ReactPointerEvent,
  type RefObject,
  useCallback,
  useId,
  useLayoutEffect,
  useRef,
} from 'react';
import { create } from 'zustand';

export type FloatingCorner =
  | 'top-left'
  | 'top-right'
  | 'bottom-left'
  | 'bottom-right';

/** Where a floating card is kept, e.g. in its feature's store. */
export interface CornerStore {
  get: () => FloatingCorner;
  set: (corner: FloatingCorner) => void;
}

/** Gap to the viewport edges; top corners also clear hikka's header. */
const MARGIN = 16;
const HEADER_HEIGHT = 64;
/** hikka's bottom navigation on phones; hidden, so 0 high, on wider screens. */
const TAB_BAR = 'nav[class*="--tab-bar-height"]';
/** hikka's floating action bar, which sticks above the bottom edge. */
const ACTION_BAR = '.sticky[class*="bottom-[calc(var(--tab-bar-height"]';
/** Between cards that share a corner, and between a card and the action bar. */
const STACK_GAP = 8;
/** Where a press is for the control, not for dragging the card. */
const NO_DRAG = '[data-no-drag], [data-orientation]:has(input[type="range"])';
/** Movement before a press on a handle turns into a drag. */
const DRAG_THRESHOLD = 4;
/** How far ahead a release is projected, so a flick goes where it's thrown. */
const FLING_MS = 150;
const VELOCITY_WINDOW_MS = 80;
export const FLOATING_DURATION_MS = 320;
export const FLOATING_EASE = 'cubic-bezier(0.22, 1, 0.36, 1)';

interface Point {
  x: number;
  y: number;
}

interface StackedCard {
  corner: FloatingCorner;
  height: number;
  order: number;
  /** How far it's raised to clear the action bar. */
  lift: number;
}

/**
 * Every floating card on the page (the video's mini player, the music
 * player…), so cards in one corner stack instead of covering each other.
 */
const useFloatingStack = create<Record<string, StackedCard>>(() => ({}));

const setStacked = (id: string, card: StackedCard | undefined) =>
  useFloatingStack.setState((cards) => {
    const next = { ...cards };
    if (card) next[id] = card;
    else delete next[id];
    return next;
  }, true);

/**
 * How far from its corner `id` sits: past the cards below it in order. It's
 * raised at least as much as they are.
 */
const stackBelow = (cards: Record<string, StackedCard>, id: string) => {
  const own = cards[id];
  let offset = 0;
  let lift = 0;
  if (!own) return { offset, lift };
  for (const [other, card] of Object.entries(cards)) {
    if (other !== id && card.corner === own.corner && card.order < own.order) {
      offset += card.height + STACK_GAP;
      lift = Math.max(lift, card.lift);
    }
  }
  return { offset, lift };
};

export const reducedMotion = () =>
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const swallow = (event: Event) => {
  event.preventDefault();
  event.stopPropagation();
};

/**
 * Where the card's top-left corner may go: the viewport minus scrollbars,
 * margins and the bottom navigation, which stays in reach.
 */
const bounds = (width: number, height: number) => {
  const { clientWidth, clientHeight: viewportHeight } =
    document.documentElement;
  const tabBar = document.querySelector<HTMLElement>(TAB_BAR);
  const clientHeight = viewportHeight - (tabBar?.offsetHeight ?? 0);
  // Narrow screens get thinner margins rather than a cut-off card.
  const marginX = Math.max(0, Math.min(MARGIN, (clientWidth - width) / 2));
  const marginY = Math.max(0, Math.min(MARGIN, (clientHeight - height) / 2));
  return {
    minX: marginX,
    maxX: clientWidth - width - marginX,
    minY: marginY,
    maxY: clientHeight - height - marginY,
  };
};

const clamp = (value: number, min: number, max: number) =>
  Math.min(Math.max(value, min), Math.max(min, max));

const cornerPoint = (
  corner: FloatingCorner,
  width: number,
  height: number,
  offset: number,
): Point => {
  const { minX, maxX, minY, maxY } = bounds(width, height);
  return {
    x: corner.endsWith('left') ? minX : maxX,
    y: corner.startsWith('top')
      ? clamp(minY + HEADER_HEIGHT + offset, minY, maxY)
      : clamp(maxY - offset, minY, maxY),
  };
};

/**
 * How far to raise a card resting at `point`, already raised by `lift`, so it
 * sits above hikka's action bar instead of touching it. The bar's live box
 * counts: at the end of a page it scrolls up and out of the card's way.
 */
const liftOverActionBar = (
  { x, y }: Point,
  width: number,
  height: number,
  lift: number,
) => {
  for (const bar of document.querySelectorAll(ACTION_BAR)) {
    const box = bar.getBoundingClientRect();
    const top = y - lift;
    if (
      box.height > 0 &&
      box.left < x + width + STACK_GAP &&
      box.right > x - STACK_GAP &&
      box.top < top + height + STACK_GAP &&
      box.bottom > top - STACK_GAP &&
      // Near the top of a page, phones fade it out in place.
      getComputedStyle(bar).pointerEvents !== 'none'
    ) {
      lift = y + height + STACK_GAP - box.top;
    }
  }
  return Math.min(lift, y - bounds(width, height).minY);
};

const nearestCorner = (
  point: Point,
  width: number,
  height: number,
): FloatingCorner => {
  const { clientWidth, clientHeight } = document.documentElement;
  const vertical = point.y + height / 2 < clientHeight / 2 ? 'top' : 'bottom';
  const horizontal = point.x + width / 2 < clientWidth / 2 ? 'left' : 'right';
  return `${vertical}-${horizontal}`;
};

interface FloatingCardOptions {
  /** Off: the card is laid out by the page, and its position is cleared. */
  floating: boolean;
  corner: CornerStore;
  /** In a shared corner, cards of lower order sit nearer its edge. */
  order: number;
  /** Places the card again when it changes, e.g. a layout of another size. */
  layoutKey?: unknown;
}

/**
 * Keeps a floating card in its corner and lets it be dragged to another.
 * The position is the card's CSS `translate`, written directly, so dragging
 * never re-renders it. Returns the `pointerdown` handler for handles.
 */
export const useFloatingCard = (
  cardRef: RefObject<HTMLElement | null>,
  { floating, corner, order, layoutKey }: FloatingCardOptions,
) => {
  const id = useId();
  // Where the card is, `lift` pixels above `point`.
  const position = useRef({ point: { x: 0, y: 0 }, lift: 0 });

  // The lift is apart from the position, as `top`: it glides even while the
  // card tracks its corner at once, e.g. as it changes size.
  const place = useCallback(
    (point: Point, lift: number, glides: 'both' | 'lift' | 'none') => {
      const card = cardRef.current;
      if (!card) return;
      position.current = { point, lift };
      const duration = (on: boolean) =>
        `${on && !reducedMotion() ? FLOATING_DURATION_MS : 0}ms ${FLOATING_EASE}`;
      card.style.transition = `translate ${duration(glides === 'both')}, top ${duration(glides !== 'none')}`;
      card.style.translate = `${point.x}px ${point.y}px`;
      card.style.top = `${-lift}px`;
    },
    [cardRef],
  );

  const placeInCorner = useCallback(
    (glides: 'both' | 'lift' | 'none' = 'lift') => {
      const card = cardRef.current;
      if (!card || 'dragging' in card.dataset) return;
      const { offsetWidth: width, offsetHeight: height } = card;
      const below = stackBelow(useFloatingStack.getState(), id);
      const point = cornerPoint(corner.get(), width, height, below.offset);
      const lift = corner.get().startsWith('bottom')
        ? liftOverActionBar(point, width, height, below.lift)
        : 0;
      place(point, lift, glides);
      const stacked = useFloatingStack.getState()[id];
      if (stacked && stacked.lift !== lift)
        setStacked(id, { ...stacked, lift });
    },
    [cardRef, corner, id, place],
  );

  // Before paint, so a new card never shows up at the viewport origin.
  useLayoutEffect(() => {
    const card = cardRef.current;
    if (!card) return;
    if (!floating) {
      card.style.translate = '';
      card.style.top = '';
      card.style.transition = '';
      return;
    }

    const register = () =>
      setStacked(id, {
        corner: corner.get(),
        height: card.offsetHeight,
        order,
        lift: position.current.lift,
      });
    register();
    placeInCorner('none');

    // Cards sharing the corner move along as others come, go or resize.
    let below = stackBelow(useFloatingStack.getState(), id);
    const unsubscribe = useFloatingStack.subscribe((cards) => {
      const next = stackBelow(cards, id);
      const moved = next.offset !== below.offset;
      if (!moved && next.lift === below.lift) return;
      below = next;
      placeInCorner(moved ? 'both' : 'lift');
    });
    const resizeObserver = new ResizeObserver(() => {
      if (useFloatingStack.getState()[id]?.height === card.offsetHeight) return;
      register();
      placeInCorner();
    });
    resizeObserver.observe(card);
    const handleResize = () => placeInCorner();
    window.addEventListener('resize', handleResize);

    // The action bar comes and goes with the page, and moves or hides as it
    // scrolls. Once a frame at most: the page changes a lot while it renders.
    let frame = 0;
    const followActionBar = () => {
      frame ||= requestAnimationFrame(() => {
        frame = 0;
        placeInCorner();
      });
    };
    const pageObserver = new MutationObserver(followActionBar);
    pageObserver.observe(document.body, {
      childList: true,
      subtree: true,
      attributeFilter: ['class'],
    });
    window.addEventListener('scroll', followActionBar, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      pageObserver.disconnect();
      window.removeEventListener('scroll', followActionBar);
      window.removeEventListener('resize', handleResize);
      resizeObserver.disconnect();
      unsubscribe();
      setStacked(id, undefined);
    };
  }, [cardRef, corner, floating, id, layoutKey, order, placeInCorner]);

  return useCallback(
    (event: ReactPointerEvent<HTMLElement>) => {
      const card = cardRef.current;
      if (!floating || !card || event.button !== 0) return;
      if ((event.target as Element).closest(NO_DRAG)) return;

      // Capture keeps the moves coming while the pointer is over an iframe.
      // A control inside the handle captures them itself, or its click would
      // go to the handle instead; it also takes the focus, as any press does.
      const handle = event.currentTarget;
      const pressed = (event.target as Element).closest('a, button');
      const control = pressed && handle.contains(pressed) ? pressed : handle;
      if (control === handle) event.preventDefault();
      control.setPointerCapture(event.pointerId);

      const { offsetWidth: width, offsetHeight: height } = card;
      const { minX, maxX, minY, maxY } = bounds(width, height);
      const start = { x: event.clientX, y: event.clientY };
      const { point: rest, lift } = position.current;
      const origin = { x: rest.x, y: rest.y - lift };
      const samples: (Point & { t: number })[] = [];
      let dragging = false;
      let frame = 0;

      const handleMove = (moveEvent: PointerEvent) => {
        const dx = moveEvent.clientX - start.x;
        const dy = moveEvent.clientY - start.y;
        if (!dragging) {
          if (Math.hypot(dx, dy) < DRAG_THRESHOLD) return;
          dragging = true;
          card.dataset.dragging = '';
        }

        const point = {
          x: clamp(origin.x + dx, minX, maxX),
          y: clamp(origin.y + dy, minY, maxY),
        };
        samples.push({ ...point, t: moveEvent.timeStamp });
        while (moveEvent.timeStamp - samples[0]!.t > VELOCITY_WINDOW_MS) {
          samples.shift();
        }
        cancelAnimationFrame(frame);
        frame = requestAnimationFrame(() => place(point, 0, 'none'));
      };

      const handleEnd = () => {
        handle.removeEventListener('pointermove', handleMove);
        handle.removeEventListener('pointerup', handleEnd);
        handle.removeEventListener('pointercancel', handleEnd);
        cancelAnimationFrame(frame);
        if (!dragging) return;
        delete card.dataset.dragging;
        // Letting go over the control the drag began on isn't a click on it.
        card.addEventListener('click', swallow, { capture: true });
        setTimeout(() => card.removeEventListener('click', swallow, true));

        const first = samples[0]!;
        const last = samples.at(-1)!;
        const elapsed = last.t - first.t;
        const landing =
          elapsed > 0
            ? {
                x: last.x + ((last.x - first.x) / elapsed) * FLING_MS,
                y: last.y + ((last.y - first.y) / elapsed) * FLING_MS,
              }
            : last;

        place(last, 0, 'none');
        corner.set(nearestCorner(landing, width, height));
        const stacked = useFloatingStack.getState()[id];
        if (stacked) setStacked(id, { ...stacked, corner: corner.get() });
        placeInCorner('both');
      };

      handle.addEventListener('pointermove', handleMove);
      handle.addEventListener('pointerup', handleEnd);
      handle.addEventListener('pointercancel', handleEnd);
    },
    [cardRef, corner, floating, id, place, placeInCorner],
  );
};
