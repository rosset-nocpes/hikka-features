import { ScrollArea as ScrollAreaPrimitive } from '@base-ui/react/scroll-area';
import { type FC, type Ref, useLayoutEffect, useRef } from 'react';
import MaterialSymbolsPauseRounded from '~icons/material-symbols/pause-rounded';
import MaterialSymbolsPlayArrowRounded from '~icons/material-symbols/play-arrow-rounded';

import { FadeImage } from '@/components/fade-image';
import { ScrollArea } from '@/components/ui/scroll-area';

import { type MusicTrack, performerOf } from './animethemes';
import Equalizer from './equalizer';
import LikeButton from './like-button';
import { trackDetails } from './music-controls';
import { useMusic } from './use-music';
import {
  artOf,
  findRelease,
  type SongRelease,
  useSongReleases,
} from './use-song-releases';

/** What plays, in order, opened at the track that does. */
const MusicQueue = () => {
  const queue = useMusic((state) => state.queue);
  const index = useMusic((state) => state.index);
  const playing = useMusic((state) => state.playing);
  const playAt = useMusic((state) => state.playAt);
  const toggle = useMusic((state) => state.toggle);
  // Favourites from a profile come from many anime: each row says which.
  const mixed = new Set(queue.map((item) => item.slug)).size > 1;
  // One anime's covers, followed once for the whole list. Favourites bring
  // theirs along: a profile's long list asks the backend for nothing.
  const songs = useSongReleases(mixed ? undefined : queue[0]?.slug);

  const viewportRef = useRef<HTMLDivElement>(null);
  const currentRef = useRef<HTMLLIElement>(null);
  // By hand: `scrollIntoView` could scroll the page as well.
  useLayoutEffect(() => {
    const viewport = viewportRef.current;
    const row = currentRef.current;
    if (!viewport || !row) return;
    viewport.scrollTop =
      row.offsetTop - (viewport.clientHeight - row.offsetHeight) / 2;
  }, [index, queue]);

  return (
    <div className="flex h-full flex-col">
      <div className="flex shrink-0 items-baseline justify-between px-2 pb-1.5">
        <span className="text-sm leading-5 font-semibold">Черга</span>
        <span className="text-muted-foreground text-xs tabular-nums">
          {index + 1} з {queue.length}
        </span>
      </div>
      <ScrollArea
        ref={viewportRef}
        scrollFade
        // The list scrolls under a finger, rather than dragging the card.
        data-no-drag
        className="min-h-0 flex-1 touch-pan-y [&>[data-slot=scroll-area-viewport]]:overscroll-contain"
      >
        <ScrollAreaPrimitive.Content
          // Not the default fit-content, which would stop titles truncating.
          style={{ minWidth: 0 }}
        >
          <ol className="relative">
            {queue.map((item, position) => (
              <QueueRow
                key={item.key}
                ref={position === index ? currentRef : undefined}
                track={item}
                current={position === index}
                playing={playing}
                mixed={mixed}
                release={
                  item.release ??
                  findRelease(songs, { type: item.type, index: item.index })
                }
                onPlay={() =>
                  position === index ? toggle() : playAt(position)
                }
              />
            ))}
          </ol>
        </ScrollAreaPrimitive.Content>
      </ScrollArea>
    </div>
  );
};

interface QueueRowProps {
  ref?: Ref<HTMLLIElement>;
  track: MusicTrack;
  current: boolean;
  playing: boolean;
  /** The queue spans several anime: the row says which. */
  mixed: boolean;
  /** Its cover, album and performer, once known. */
  release?: SongRelease | MusicTrack['release'];
  onPlay: () => void;
}

/** A queued track: its cover, with the equalizer over it while it plays. */
const QueueRow: FC<QueueRowProps> = ({
  ref,
  track,
  current,
  playing,
  mixed,
  release,
  onPlay,
}) => {
  const art = artOf(track, release);
  const pauses = current && playing;
  return (
    <li
      ref={ref}
      className={cn(
        'group/track hover:bg-foreground/8 flex items-center rounded-lg pr-1.5 transition-colors',
        current && 'bg-foreground/10',
      )}
    >
      <button
        type="button"
        aria-current={current}
        aria-label={`${pauses ? 'Призупинити' : 'Слухати'} «${track.title}»`}
        className="group/play focus-visible:ring-ring flex min-w-0 flex-1 items-center gap-3 rounded-lg p-2 text-left outline-none focus-visible:ring-2 focus-visible:ring-inset"
        onClick={onPlay}
      >
        <span className="bg-muted border-overlay relative flex size-10 shrink-0 overflow-hidden rounded-md">
          <FadeImage src={art} />
          <span
            className={cn(
              'absolute inset-0 flex items-center justify-center bg-black/50 text-white transition-opacity duration-150 group-hover/track:opacity-100 group-focus-visible/play:opacity-100',
              !current && 'opacity-0',
            )}
          >
            {current && (
              <Equalizer
                playing={playing}
                className="group-hover/track:hidden group-focus-visible/play:hidden"
              />
            )}
            <span
              className={cn(
                current &&
                  'hidden group-hover/track:block group-focus-visible/play:block',
              )}
            >
              {pauses ? (
                <MaterialSymbolsPauseRounded className="size-6" />
              ) : (
                <MaterialSymbolsPlayArrowRounded className="size-6" />
              )}
            </span>
          </span>
        </span>
        <span className="grid min-w-0 flex-1 gap-0.5">
          <span
            className={cn(
              'truncate text-sm leading-5 font-medium',
              current && 'text-primary',
            )}
          >
            {track.title}
          </span>
          <span className="text-muted-foreground truncate text-xs leading-4">
            {trackDetails(
              track,
              mixed && track.animeTitle,
              performerOf(track, release),
            )}
          </span>
        </span>
      </button>
      {/* Only the liked ones' hearts show, until the row is pointed at. */}
      <LikeButton
        song={track}
        release={release}
        className="opacity-0 transition-opacity group-hover/track:opacity-100 focus-visible:opacity-100 disabled:opacity-0 aria-pressed:opacity-100 [@media(hover:none)]:opacity-100"
      />
    </li>
  );
};

export default MusicQueue;
