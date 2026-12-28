import type { CSSProperties, PointerEvent as ReactPointerEvent } from 'react';

import { MotionConfig, motion } from 'motion/react';
import { useEffect, useLayoutEffect, useRef } from 'react';

import { FadeImage } from '@/components/fade-image';
import { MediaTooltipProvider } from '@/components/media/controls';
import {
  FLOATING_DURATION_MS,
  FLOATING_EASE,
  reducedMotion,
  useFloatingCard,
} from '@/hooks/use-floating-card';
import { useIFramePlayer } from '@/hooks/use-iframe-player';

import { ModalUi } from '../../core/base-feature';
import { type MusicTrack, performerOf } from './animethemes';
import MusicBar from './music-bar';
import MusicNowPlaying from './music-now-playing';
import { useScrollVolume, VolumeStatus } from './music-volume';
import {
  currentTrack,
  musicCorner,
  setMediaRelease,
  useMusic,
} from './use-music';
import { artOf, useTrackRelease } from './use-song-releases';

const musicUi = new ModalUi({
  name: 'music-player',
  // Under the video player, whose backdrop covers it while it's full size.
  zIndex: 99,
  onMount(container) {
    // Only the card takes the pointer; the page stays usable around it.
    container.classList.add(
      'pointer-events-none',
      '[-webkit-tap-highlight-color:transparent]',
    );
  },
  render: (container) => (
    // Under reduced motion, Motion keeps only the fades.
    <MotionConfig reducedMotion="user">
      {/* Tooltips go inside the player's shadow root, for its styles. */}
      <MediaTooltipProvider value={{ container, sideOffset: 8 }}>
        <MusicCard />
      </MediaTooltipProvider>
    </MotionConfig>
  ),
  onRemove: () => useMusic.getState().stop(),
});

/** Plays `queue` from `index` in the floating music player, opening it. */
export const playMusic = (queue: MusicTrack[], index: number) => {
  useMusic.getState().playQueue(queue, index);
  if (!musicUi.isOpen) musicUi.open();
};

const closeMusic = () => musicUi.close();

// The video and the music never play over each other: whichever starts
// pauses the other. The music also steps back to its bar, out of the way of
// the video's mini player.
useIFramePlayer.subscribe((state, previous) => {
  if (state.isPlaying && !previous.isPlaying) {
    useMusic.getState().pause();
    useMusic.getState().setExpanded(false);
  }
});
useMusic.subscribe((state, previous) => {
  if (state.playing && !previous.playing) {
    const video = useIFramePlayer.getState();
    if (video.isPlaying) video.pause();
  }
});

/** Where a press is for the control, not for dragging the card. */
const NO_DRAG = '[data-no-drag], [data-orientation]:has(input[type="range"])';

/**
 * Over the cover's colours, the glass's own greys turn muddy: text and fills
 * are the foreground, faded. Inline, to win over the glass's.
 */
const ON_COVER = {
  '--muted': 'color-mix(in oklab, var(--foreground) 14%, transparent)',
  '--secondary': 'var(--muted)',
  '--muted-foreground':
    'color-mix(in oklab, var(--foreground) 70%, transparent)',
} as CSSProperties;

/** The floating music player: a bar, or the full player it opens into. */
const MusicCard = () => {
  const track = useMusic(currentTrack);
  const expanded = useMusic((state) => state.expanded);
  const { disableBlur } = useSettings().features.player;
  const cardRef = useRef<HTMLElement>(null);
  const release = useTrackRelease(track);
  const art = artOf(track, release);
  const performer = track && performerOf(track, release);

  // The OS's controls show the cover and performer too, once they're known.
  useEffect(
    () => setMediaRelease(art, performer),
    [art, performer, track?.key],
  );

  // Stacks above the video's mini player when they share a corner.
  const startDrag = useFloatingCard(cardRef, {
    floating: true,
    corner: musicCorner,
    order: 1,
  });
  const onPointerDown = (event: ReactPointerEvent<HTMLElement>) => {
    if (!(event.target as Element).closest(NO_DRAG)) startDrag(event);
  };

  // Slides in where it lands, like the video's bar.
  useEffect(() => {
    cardRef.current?.animate(
      reducedMotion()
        ? [{ opacity: 0 }, { opacity: 1 }]
        : [{ opacity: 0, transform: 'translateY(12px)' }, { opacity: 1 }],
      { duration: FLOATING_DURATION_MS, easing: FLOATING_EASE },
    );
  }, []);

  const toggleRef = useViewChange(cardRef, expanded);
  const onVolumeKey = useScrollVolume(cardRef);

  if (!track) return null;
  const nowPlaying = { track, art, performer, release, onClose: closeMusic };

  return (
    <section
      ref={cardRef}
      aria-label="Музика"
      style={ON_COVER}
      className={cn(
        // hikka's own floating bars: their glass, edge and corners. The view
        // inside keeps its size while the card grows or shrinks to it, from
        // the bottom, where both have their controls.
        'surface-glass border-border text-foreground pointer-events-auto fixed top-0 left-0 z-30 flex touch-none flex-col items-center justify-end overflow-hidden rounded-lg border shadow-lg select-none data-dragging:cursor-grabbing data-dragging:**:cursor-grabbing',
        // Without the blur, solid, as the player's menus turn.
        disableBlur && 'bg-card! backdrop-filter-none',
      )}
      onPointerDown={onPointerDown}
      onKeyDown={(event) => {
        onVolumeKey(event);
        if (event.key !== 'Escape' || !expanded) return;
        event.stopPropagation();
        useMusic.getState().setExpanded(false);
      }}
    >
      {/* The cover's colours, washed over the full player's glass; the bar
          stays as plain as hikka's own. */}
      {!disableBlur && (
        <div
          aria-hidden
          className={cn(
            'pointer-events-none absolute inset-0 -z-10 overflow-hidden transition-opacity duration-300 ease-out',
            expanded ? 'opacity-30' : 'opacity-0',
          )}
        >
          <div className="absolute inset-0 scale-150 blur-3xl saturate-150 dark:brightness-75">
            <FadeImage src={art} loading="eager" />
          </div>
        </div>
      )}
      <motion.div
        key={expanded ? 'full' : 'bar'}
        className="shrink-0"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.25, ease: 'easeOut' }}
      >
        {expanded ? (
          <MusicNowPlaying {...nowPlaying} collapseRef={toggleRef} />
        ) : (
          <MusicBar {...nowPlaying} expandRef={toggleRef} />
        )}
      </motion.div>
      <VolumeStatus />
    </section>
  );
};

/**
 * Grows or shrinks the card from one view's size to the other's; it follows
 * its corner on the way (see `useFloatingCard`). Focus goes to the new
 * view's own toggle, which the returned ref is for: the old one is gone.
 */
const useViewChange = (
  cardRef: React.RefObject<HTMLElement | null>,
  expanded: boolean,
) => {
  const toggleRef = useRef<HTMLButtonElement>(null);
  const shown = useRef({ expanded, width: 0, height: 0 });
  const resize = useRef<Animation>(undefined);

  useLayoutEffect(() => {
    const card = cardRef.current;
    if (!card) return;
    const before = shown.current;
    // Turned back midway, it starts from the size it has got to.
    const from =
      resize.current?.playState === 'running'
        ? { width: card.offsetWidth, height: card.offsetHeight }
        : before;
    resize.current?.cancel();
    const { offsetWidth: width, offsetHeight: height } = card;
    shown.current = { expanded, width, height };
    if (before.expanded === expanded) return;

    const root = card.getRootNode() as ShadowRoot | Document;
    // The old toggle took the focus with it, unless it was elsewhere.
    if (!root.activeElement || card.contains(root.activeElement)) {
      toggleRef.current?.focus({ preventScroll: true });
    }
    if (reducedMotion()) return;
    resize.current = card.animate(
      [
        { width: `${from.width}px`, height: `${from.height}px` },
        { width: `${width}px`, height: `${height}px` },
      ],
      { duration: FLOATING_DURATION_MS, easing: FLOATING_EASE },
    );
  }, [cardRef, expanded]);

  return toggleRef;
};
