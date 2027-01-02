import { type FC, useEffect, useRef } from 'react';
import MaterialSymbolsCloseRounded from '~icons/material-symbols/close-rounded';
import MaterialSymbolsMovieRounded from '~icons/material-symbols/movie-rounded';
import MaterialSymbolsOpenInFullRounded from '~icons/material-symbols/open-in-full-rounded';
import MaterialSymbolsPauseRounded from '~icons/material-symbols/pause-rounded';
import MaterialSymbolsPictureInPictureAltRounded from '~icons/material-symbols/picture-in-picture-alt-rounded';
import MaterialSymbolsPlayArrowRounded from '~icons/material-symbols/play-arrow-rounded';

import { FadeImage } from '@/components/fade-image';
import { MediaButton, MediaTooltip } from '@/components/media/controls';
import { BEHIND_TIMES, MediaProgress } from '@/components/media/progress';
import {
  useScrollVolume,
  useVolumeShown,
} from '@/components/media/scroll-volume';
import SwapIcon from '@/components/swap-icon';
import { playbackTime, useIFramePlayer } from '@/hooks/use-iframe-player';
import { sendIFramePlayerCommand } from '@/integrations/iframe-player/protocol';
import { onHikkaLinkClick } from '@/utils/hikka-router';

import { usePlayer } from './context/player-context';
import { closePlayer } from './player';
import { Mute } from './player-overlay/buttons/toggles';
import NextInQueue from './queue/next-in-queue';
import UpNext, { useUpNext } from './queue/up-next';
import { useNowPlaying } from './use-now-playing';
import { VideoVolume, videoVolume } from './video-volume';

/**
 * Back to the full player. Said to both: the video may have left
 * picture-in-picture on its own, e.g. as the next episode replaced it.
 */
const expand = () => {
  usePlayer.getState().setVideoPiPActive(false);
  void sendIFramePlayerCommand({ action: 'exit-picture-in-picture' });
};

/**
 * An episode that began by itself has no click to open picture-in-picture
 * with, so the user's next one, anywhere on the page, brings it back.
 */
const useRetryPiP = () => {
  const blocked = useIFramePlayer((state) => state.pipBlocked);
  const retryPiP = useIFramePlayer((state) => state.retryPiP);
  useEffect(() => {
    if (!blocked) return;
    // After the click itself, which may close the bar or open the full player.
    const retry = () => setTimeout(retryPiP);
    window.addEventListener('click', retry, true);
    window.addEventListener('keydown', retry, true);
    return () => {
      window.removeEventListener('click', retry, true);
      window.removeEventListener('keydown', retry, true);
    };
  }, [blocked, retryPiP]);
  return { blocked, retryPiP };
};

/**
 * The player in one row while the browser's picture-in-picture shows the
 * video, laid out as the music player's bar is; its poster opens the full one.
 */
const PlayerMiniBar = () => {
  const { slug, title, subtitle, art } = useNowPlaying();
  const { blocked, retryPiP } = useRetryPiP();
  const offersNext = useUpNext((state) => state.status !== 'idle');
  const barRef = useRef<HTMLDivElement>(null);
  const onVolumeKey = useScrollVolume(barRef, videoVolume);
  const volumeShown = useVolumeShown(videoVolume);

  return (
    <div
      ref={barRef}
      className="group/view @container flex w-[min(calc(100vw-1rem),420px)] flex-col"
      onKeyDown={onVolumeKey}
    >
      <UpNext inline />
      <div
        className={cn(
          'flex items-center gap-1 p-2 pb-0',
          BEHIND_TIMES,
          // The keyboard's focus brings the times out here too.
          'group-has-[[data-slot=progress]_:focus-visible]/view:opacity-25 motion-safe:group-has-[[data-slot=progress]_:focus-visible]/view:blur-xs',
        )}
      >
        <MediaTooltip label="Розгорнути програвач">
          <button
            type="button"
            className="group/expand bg-muted border-overlay focus-visible:ring-ring relative flex size-12 shrink-0 cursor-pointer items-center justify-center overflow-hidden rounded-md outline-none focus-visible:ring-2"
            onClick={expand}
          >
            {!art && (
              <MaterialSymbolsMovieRounded className="text-muted-foreground size-5" />
            )}
            <FadeImage src={art} loading="eager" />
            {/* Always there on touch screens, which can't hover to find it. */}
            <span className="absolute inset-0 flex items-center justify-center bg-black/50 text-white opacity-0 transition-opacity duration-150 group-hover/expand:opacity-100 group-focus-visible/expand:opacity-100 [@media(hover:none)]:opacity-100">
              <MaterialSymbolsOpenInFullRounded className="size-5" />
            </span>
          </button>
        </MediaTooltip>
        <div className="mx-2 grid min-w-0 flex-1 gap-0.5">
          <a
            href={`/anime/${slug}`}
            draggable={false}
            className="focus-visible:ring-ring w-fit max-w-full truncate rounded-sm text-sm leading-5 font-medium underline-offset-2 outline-none hover:underline focus-visible:ring-2"
            onClick={onHikkaLinkClick}
          >
            {title}
          </a>
          <span className="text-muted-foreground truncate text-xs leading-4 tabular-nums">
            {subtitle}
          </span>
        </div>
        {blocked && (
          <MediaButton
            label="Повернути вікно з відео"
            className="text-primary"
            onClick={retryPiP}
          >
            <MaterialSymbolsPictureInPictureAltRounded className="size-5" />
          </MediaButton>
        )}
        {/* On a phone the title needs the room, and there are volume keys. */}
        <span className="contents @max-[24rem]:hidden">
          <Mute />
        </span>
        <PlayButton />
        {/* The offer over the row has its own. */}
        {!offersNext && <NextInQueue icon="size-6" />}
        <MediaButton
          label="Закрити"
          className="text-muted-foreground"
          onClick={closePlayer}
        >
          <MaterialSymbolsCloseRounded className="size-5" />
        </MediaButton>
      </div>
      <div className="relative">
        <VideoProgress
          className={cn(
            'px-2 transition-opacity duration-150 ease-out',
            volumeShown && 'opacity-0',
          )}
        />
        <VideoVolume />
      </div>
    </div>
  );
};

/** The music bar's play button, for the video. */
const PlayButton = () => {
  const { isPlaying, play, pause } = useIFramePlayer();
  return (
    <MediaButton
      label={isPlaying ? 'Призупинити' : 'Відтворити'}
      className="size-9 rounded-full"
      onClick={isPlaying ? pause : play}
    >
      <SwapIcon
        active={isPlaying}
        on={<MaterialSymbolsPauseRounded className="size-7" />}
        off={<MaterialSymbolsPlayArrowRounded className="size-7" />}
      />
    </MediaButton>
  );
};

/** On its own, so the time doesn't render the whole bar. */
const VideoProgress: FC<{ className?: string }> = ({ className }) => {
  const {
    isReady,
    isBuffering,
    currentTime,
    duration,
    bufferedTime,
    seek,
    checkBuffering,
  } = useIFramePlayer();
  const shownTime = useIFramePlayer(playbackTime);

  useEffect(() => {
    checkBuffering();
  }, [checkBuffering, currentTime]);

  return (
    <MediaProgress
      className={className}
      currentTime={shownTime}
      duration={duration}
      bufferedTime={bufferedTime}
      loading={!isReady || isBuffering}
      seek={seek}
    />
  );
};

export default PlayerMiniBar;
