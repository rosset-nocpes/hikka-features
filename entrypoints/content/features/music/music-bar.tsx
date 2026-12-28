import { type FC, type Ref, useState } from 'react';
import MaterialSymbolsCloseRounded from '~icons/material-symbols/close-rounded';
import MaterialSymbolsLibraryMusicRounded from '~icons/material-symbols/library-music-rounded';
import MaterialSymbolsOpenInFullRounded from '~icons/material-symbols/open-in-full-rounded';

import { FadeImage } from '@/components/fade-image';
import { MediaButton } from '@/components/media/controls';
import { SeekBar } from '@/components/media/seek-bar';
import { formatTime } from '@/utils/time';

import LikeButton from './like-button';
import {
  FAILED_TEXT,
  LOAD_FAILED,
  NextButton,
  type NowPlayingProps,
  PlayButton,
  PreviousButton,
  trackDetails,
} from './music-controls';
import { useMusic } from './use-music';

interface Props extends NowPlayingProps {
  /** The button that opens the full player, for returning focus to it. */
  expandRef: Ref<HTMLButtonElement>;
  onClose: () => void;
}

/** The music player in one row; its cover and title open the full one. */
const MusicBar: FC<Props> = ({
  track,
  art,
  performer,
  release,
  expandRef,
  onClose,
}) => {
  const failed = useMusic((state) => state.failed);
  const hasQueue = useMusic((state) => state.queue.length > 1);
  const setExpanded = useMusic((state) => state.setExpanded);

  return (
    <div className="group/bar @container flex w-[min(calc(100vw-1rem),420px)] flex-col">
      {/* Steps back for the times while the pointer is on the progress, just
          late enough not to blink as it crosses it on its way to a button. */}
      <div
        className={cn(
          'flex items-center gap-1 p-2 pb-0 transition-[opacity,filter] duration-150 ease-out',
          'group-has-data-scrubbing/bar:opacity-25 group-has-data-scrubbing/bar:delay-75 motion-safe:group-has-data-scrubbing/bar:blur-xs',
          'group-has-[[data-slot=progress]_:focus-visible]/bar:opacity-25 motion-safe:group-has-[[data-slot=progress]_:focus-visible]/bar:blur-xs',
        )}
      >
        <button
          ref={expandRef}
          type="button"
          aria-expanded={false}
          aria-label={`Розгорнути програвач: «${track.title}»`}
          className="group/expand focus-visible:ring-ring mr-1 flex min-w-0 flex-1 items-center gap-3 rounded-lg text-left outline-none focus-visible:ring-2"
          onClick={() => setExpanded(true)}
        >
          <span className="bg-muted border-overlay relative flex size-12 shrink-0 items-center justify-center overflow-hidden rounded-lg">
            {!art && (
              <MaterialSymbolsLibraryMusicRounded className="text-muted-foreground size-5" />
            )}
            <FadeImage src={art} loading="eager" />
            <span className="absolute inset-0 flex items-center justify-center bg-black/50 text-white opacity-0 transition-opacity duration-150 group-hover/expand:opacity-100 group-focus-visible/expand:opacity-100">
              <MaterialSymbolsOpenInFullRounded className="size-5" />
            </span>
          </span>
          <span className="grid min-w-0 flex-1 gap-0.5">
            <span className="truncate text-sm leading-5 font-semibold">
              {track.title}
            </span>
            <span
              className={cn(
                'text-muted-foreground truncate text-xs leading-4',
                failed && FAILED_TEXT,
              )}
            >
              {failed ? LOAD_FAILED : trackDetails(track, performer)}
            </span>
          </span>
        </button>
        {/* On a phone the title needs the room; the full player has both. */}
        <span className="contents @max-[24rem]:hidden">
          <LikeButton song={track} release={release} tooltip />
          {hasQueue && <PreviousButton icon="size-6" />}
        </span>
        <PlayButton className="size-9" icon="size-7" />
        {hasQueue && <NextButton icon="size-6" />}
        <MediaButton
          label="Закрити"
          className="text-muted-foreground"
          onClick={onClose}
        >
          <MaterialSymbolsCloseRounded className="size-5" />
        </MediaButton>
      </div>
      <Progress />
    </div>
  );
};

/** How near an end, of the bar's length, the pointer's time covers its label. */
const NEAR_END = 0.16;

/**
 * The progress along the bar's bottom edge. Over it, the times take the
 * bar's place: played, left and, following the pointer, where a click goes.
 * On its own, so the time doesn't render the whole bar.
 */
const Progress = () => {
  const currentTime = useMusic((state) => state.currentTime);
  const duration = useMusic((state) => state.duration);
  const bufferedTime = useMusic((state) => state.bufferedTime);
  const seek = useMusic((state) => state.seek);
  const [hoverTime, setHoverTime] = useState<number | null>(null);
  const at = hoverTime === null ? undefined : hoverTime / duration;

  return (
    <div
      data-slot="progress"
      data-scrubbing={hoverTime === null ? undefined : ''}
      className="group/progress relative px-3"
    >
      {/* The slider says its time itself. */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-3 bottom-full -mb-0.5 flex justify-between text-xs leading-4 font-medium tabular-nums opacity-0 transition-opacity duration-150 ease-out group-has-focus-visible/progress:opacity-100 group-data-scrubbing/progress:opacity-100 group-data-scrubbing/progress:delay-75"
      >
        <span
          className={cn(
            'transition-opacity duration-100',
            at !== undefined && at < NEAR_END && 'opacity-0',
          )}
        >
          {formatTime(currentTime)}
        </span>
        <span
          className={cn(
            'transition-opacity duration-100',
            at !== undefined && at > 1 - NEAR_END && 'opacity-0',
          )}
        >
          −{formatTime(Math.max(0, duration - currentTime))}
        </span>
        {at !== undefined && (
          <span
            className="text-primary absolute -translate-x-1/2 font-semibold"
            style={{ left: `clamp(1rem, ${at * 100}%, 100% - 1rem)` }}
          >
            {formatTime(hoverTime!)}
          </span>
        )}
      </div>
      <SeekBar
        currentTime={currentTime}
        duration={duration}
        bufferedTime={bufferedTime}
        seek={seek}
        compact
        grows
        onHover={setHoverTime}
        trackClassName="pb-0"
      />
    </div>
  );
};

export default MusicBar;
