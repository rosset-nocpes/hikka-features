import type { FC, Ref } from 'react';

import MaterialSymbolsCloseRounded from '~icons/material-symbols/close-rounded';
import MaterialSymbolsLibraryMusicRounded from '~icons/material-symbols/library-music-rounded';
import MaterialSymbolsOpenInFullRounded from '~icons/material-symbols/open-in-full-rounded';

import { FadeImage } from '@/components/fade-image';
import { MediaButton } from '@/components/media/controls';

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
import MusicProgress, { BEHIND_TIMES } from './music-progress';
import {
  BarVolume,
  useVolumeHint,
  useVolumeShown,
  VolumeHint,
} from './music-volume';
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
  const volumeShown = useVolumeShown();
  const hint = useVolumeHint() && !failed;

  return (
    <div className="group/view @container flex w-[min(calc(100vw-1rem),420px)] flex-col">
      <div
        className={cn(
          'flex items-center gap-1 p-2 pb-0',
          BEHIND_TIMES,
          // The keyboard's focus brings the times out here too.
          'group-has-[[data-slot=progress]_:focus-visible]/view:opacity-25 motion-safe:group-has-[[data-slot=progress]_:focus-visible]/view:blur-xs',
        )}
      >
        <button
          ref={expandRef}
          type="button"
          aria-expanded={false}
          aria-label={`Розгорнути програвач: «${track.title}»`}
          className="group/expand focus-visible:ring-ring mr-1 flex min-w-0 flex-1 items-center gap-3 rounded-md text-left outline-none focus-visible:ring-2"
          onClick={() => setExpanded(true)}
        >
          <span className="bg-muted border-overlay relative flex size-12 shrink-0 items-center justify-center overflow-hidden rounded-md">
            {!art && (
              <MaterialSymbolsLibraryMusicRounded className="text-muted-foreground size-5" />
            )}
            <FadeImage src={art} loading="eager" />
            <span className="absolute inset-0 flex items-center justify-center bg-black/50 text-white opacity-0 transition-opacity duration-150 group-hover/expand:opacity-100 group-focus-visible/expand:opacity-100">
              <MaterialSymbolsOpenInFullRounded className="size-5" />
            </span>
          </span>
          <span className="grid min-w-0 flex-1 gap-0.5">
            <span className="truncate text-sm leading-5 font-medium">
              {track.title}
            </span>
            {/* The hint takes the details' place under a mouse. */}
            <span className="relative grid">
              <span
                className={cn(
                  'text-muted-foreground truncate text-xs leading-4 transition-opacity duration-150 ease-out',
                  failed && FAILED_TEXT,
                  hint && 'group-hover/view:opacity-0',
                )}
              >
                {failed ? LOAD_FAILED : trackDetails(track, performer)}
              </span>
              {hint && <VolumeHint className="absolute inset-0" />}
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
      <div className="relative">
        <MusicProgress
          className={cn(
            'px-2 transition-opacity duration-150 ease-out',
            volumeShown && 'opacity-0',
          )}
        />
        <BarVolume />
      </div>
    </div>
  );
};

export default MusicBar;
