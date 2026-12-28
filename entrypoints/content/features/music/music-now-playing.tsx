import { AnimatePresence, motion } from 'motion/react';
import { type FC, type Ref, useState } from 'react';
import MaterialSymbolsCloseRounded from '~icons/material-symbols/close-rounded';
import MaterialSymbolsKeyboardArrowDownRounded from '~icons/material-symbols/keyboard-arrow-down-rounded';
import MaterialSymbolsLibraryMusicRounded from '~icons/material-symbols/library-music-rounded';
import MaterialSymbolsQueueMusicRounded from '~icons/material-symbols/queue-music-rounded';

import { FadeImage } from '@/components/fade-image';
import {
  MediaButton,
  VolumeIcon,
  VolumeSlider,
} from '@/components/media/controls';
import { SeekBar } from '@/components/media/seek-bar';
import { Button } from '@/components/ui/button';
import { Hint } from '@/components/ui/tooltip';
import { onHikkaLinkClick } from '@/utils/hikka-router';
import { formatTime } from '@/utils/time';

import LikeButton from './like-button';
import {
  FAILED_TEXT,
  LOAD_FAILED,
  NextButton,
  type NowPlayingProps,
  PlayButton,
  PreviousButton,
  RepeatButton,
  ShuffleButton,
  trackDetails,
} from './music-controls';
import MusicQueue from './music-queue';
import SongLink from './song-link';
import { useMusic } from './use-music';

interface Props extends NowPlayingProps {
  /** The button that goes back to the bar, for moving focus to it. */
  collapseRef: Ref<HTMLButtonElement>;
  onClose: () => void;
}

/**
 * The full music player: the cover, or the queue in its place, over the
 * controls, which stay where they are either way.
 */
const MusicNowPlaying: FC<Props> = ({
  track,
  art,
  performer,
  release,
  collapseRef,
  onClose,
}) => {
  const [showQueue, setShowQueue] = useState(false);
  const failed = useMusic((state) => state.failed);
  const hasQueue = useMusic((state) => state.queue.length > 1);
  const setExpanded = useMusic((state) => state.setExpanded);
  const queueShown = showQueue && hasQueue;

  return (
    <div className="flex w-[min(calc(100vw-1rem),340px)] flex-col px-4 pt-1.5 pb-3">
      <div className="-mx-2.5 flex items-center justify-between">
        <Button
          ref={collapseRef}
          variant="ghost"
          size="icon-sm"
          aria-label="Згорнути програвач"
          aria-expanded
          className="text-muted-foreground aria-expanded:not-hover:text-muted-foreground aria-expanded:not-hover:bg-transparent"
          onClick={() => setExpanded(false)}
        >
          <MaterialSymbolsKeyboardArrowDownRounded className="size-6" />
        </Button>
        {/* The whole card drags; this says so. */}
        <span aria-hidden className="bg-foreground/25 h-1 w-9 rounded-full" />
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Закрити програвач"
          className="text-muted-foreground"
          onClick={onClose}
        >
          <MaterialSymbolsCloseRounded className="size-5" />
        </Button>
      </div>

      {/* A square that gives way on a short screen, so the controls fit; on a
          phone, over hikka's bottom navigation, whose height is its variable. */}
      <div className="relative mt-1.5 h-[clamp(8rem,min(100vw-3rem,100dvh-23rem-var(--below,0px)),308px)] max-md:[--below:var(--tab-bar-height,0px)]">
        <AnimatePresence initial={false}>
          {queueShown ? (
            <motion.div
              key="queue"
              className="absolute -inset-x-2 inset-y-0"
              {...FADE}
            >
              <MusicQueue />
            </motion.div>
          ) : (
            <motion.div key="cover" className="absolute inset-0" {...FADE}>
              <Cover art={art} />
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      <div className="mt-4 flex min-h-15 items-center gap-1">
        <div className="mr-1 grid min-w-0 flex-1">
          <Hint label={track.title}>
            <span className="truncate text-base leading-6 font-semibold">
              {track.title}
            </span>
          </Hint>
          {(failed || performer) && (
            <span
              role={failed ? 'alert' : undefined}
              className={cn(
                'truncate text-sm leading-5',
                failed ? FAILED_TEXT : 'text-foreground/80',
              )}
            >
              {failed ? LOAD_FAILED : performer}
            </span>
          )}
          <Hint label={track.animeTitle}>
            <a
              href={`/anime/${track.slug}`}
              draggable={false}
              className="text-muted-foreground hover:text-foreground focus-visible:ring-ring w-fit max-w-full truncate rounded-sm text-xs leading-4 underline-offset-2 transition-colors outline-none hover:underline focus-visible:ring-2"
              onClick={onHikkaLinkClick}
            >
              {trackDetails(track, track.animeTitle)}
            </a>
          </Hint>
        </div>
        <SongLink release={release} tooltip />
        <LikeButton song={track} release={release} tooltip />
      </div>

      <Scrubber />

      <div className="mt-1 flex items-center justify-between">
        <ShuffleButton className="size-9" />
        <PreviousButton className="size-11" icon="size-8" />
        <PlayButton
          className="bg-foreground text-background hover:bg-foreground/85 hover:text-background dark:hover:bg-foreground/85 mx-1 size-14"
          icon="size-9"
          ring="-inset-1.5"
        />
        <NextButton className="size-11" icon="size-8" />
        <RepeatButton className="size-9" />
      </div>

      <div className="mt-3 flex items-center gap-1">
        <Volume />
        {hasQueue && (
          <MediaButton
            label={queueShown ? 'Показати обкладинку' : 'Показати чергу'}
            pressed={queueShown}
            className="ml-2"
            onClick={() => setShowQueue(!queueShown)}
          >
            <MaterialSymbolsQueueMusicRounded className="size-5" />
          </MediaButton>
        )}
      </div>
    </div>
  );
};

const FADE = {
  initial: { opacity: 0, scale: 0.96 },
  animate: { opacity: 1, scale: 1 },
  exit: { opacity: 0, scale: 0.96 },
  transition: { duration: 0.2, ease: 'easeOut' },
} as const;

/** The cover, which steps back while the music is paused. */
const Cover: FC<{ art?: string }> = ({ art }) => {
  // Loading, it plays or is about to: only a pause moves it.
  const active = useMusic((state) => state.playing || state.loading);
  return (
    <div
      className={cn(
        'bg-muted border-overlay relative mx-auto flex aspect-square h-full items-center justify-center overflow-hidden rounded-lg transition-[scale,box-shadow] duration-400 ease-[cubic-bezier(0.2,0,0,1)] motion-reduce:transition-none',
        active
          ? 'shadow-[0_12px_32px_-8px_rgb(0_0_0/0.45)]'
          : 'scale-[0.88] shadow-md motion-reduce:scale-100',
      )}
    >
      {!art && (
        <MaterialSymbolsLibraryMusicRounded className="text-muted-foreground size-16" />
      )}
      <FadeImage src={art} loading="eager" />
    </div>
  );
};

/** On its own, so the time doesn't render the whole player. */
const Scrubber = () => {
  const currentTime = useMusic((state) => state.currentTime);
  const duration = useMusic((state) => state.duration);
  const bufferedTime = useMusic((state) => state.bufferedTime);
  const seek = useMusic((state) => state.seek);
  return (
    <div className="mt-2">
      <SeekBar
        currentTime={currentTime}
        duration={duration}
        bufferedTime={bufferedTime}
        seek={seek}
        compact={false}
        knob
        trackClassName="pb-0"
      />
      <div className="text-muted-foreground flex justify-between text-xs leading-4 tabular-nums">
        <span>{formatTime(currentTime)}</span>
        <span>
          {duration
            ? `−${formatTime(Math.max(0, duration - currentTime))}`
            : '--:--'}
        </span>
      </div>
    </div>
  );
};

const Volume = () => {
  const volume = useMusic((state) => state.volume);
  const muted = useMusic((state) => state.muted);
  const setVolume = useMusic((state) => state.setVolume);
  const toggleMute = useMusic((state) => state.toggleMute);
  const silent = muted || volume === 0;
  return (
    <>
      <MediaButton
        label={silent ? 'Увімкнути звук' : 'Вимкнути звук'}
        className="text-muted-foreground -ml-1.5"
        onClick={toggleMute}
      >
        <VolumeIcon silent={silent} volume={volume} />
      </MediaButton>
      {/* In the text's colour: the accent is the track's progress. */}
      <div className="min-w-0 flex-1 [--primary:var(--foreground)]">
        <VolumeSlider volume={silent ? 0 : volume} onChange={setVolume} knob />
      </div>
    </>
  );
};

export default MusicNowPlaying;
