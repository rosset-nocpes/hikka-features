/** The transport the music player's bar and its full view share. */
import type { FC, ReactNode } from 'react';

import MaterialSymbolsPauseRounded from '~icons/material-symbols/pause-rounded';
import MaterialSymbolsPlayArrowRounded from '~icons/material-symbols/play-arrow-rounded';
import MaterialSymbolsRepeatOneRounded from '~icons/material-symbols/repeat-one-rounded';
import MaterialSymbolsRepeatRounded from '~icons/material-symbols/repeat-rounded';
import MaterialSymbolsShuffleRounded from '~icons/material-symbols/shuffle-rounded';
import MaterialSymbolsSkipNextRounded from '~icons/material-symbols/skip-next-rounded';
import MaterialSymbolsSkipPreviousRounded from '~icons/material-symbols/skip-previous-rounded';

import { MediaButton } from '@/components/media/controls';
import SwapIcon from '@/components/swap-icon';

import type { MusicTrack } from './animethemes';

import { type RepeatMode, trackLabel, useMusic } from './use-music';

/** What each view shows of the playing track. */
export interface NowPlayingProps {
  track: MusicTrack;
  /** Its cover, else its anime's poster. */
  art?: string;
  performer?: string | null;
  /** Its store page and album, once known. */
  release?: MusicTrack['release'];
}

export const LOAD_FAILED = 'Не вдалося завантажити';

/** The error red, lit enough to read over the cover's colours. */
export const FAILED_TEXT =
  'text-[color-mix(in_oklab,var(--destructive),var(--foreground)_40%)]';

/** "Опенінґ 1 · LiSA", leaving out what isn't known. */
export const trackDetails = (
  track: MusicTrack,
  ...details: (string | null | undefined | false)[]
) => [trackLabel(track), ...details].filter(Boolean).join(' · ');

interface ButtonProps {
  className?: string;
  /** The icon's size. */
  icon: string;
}

/**
 * Plays or pauses. A ring turns around it while the audio loads, late
 * enough that a quick seek or track change doesn't flash one.
 */
export const PlayButton: FC<ButtonProps & { ring?: string }> = ({
  className,
  icon,
  ring = '-inset-0.5',
}) => {
  const playing = useMusic((state) => state.playing);
  const loading = useMusic((state) => state.loading);
  const failed = useMusic((state) => state.failed);
  const toggle = useMusic((state) => state.toggle);
  return (
    <MediaButton
      label={
        failed ? 'Спробувати ще раз' : playing ? 'Призупинити' : 'Відтворити'
      }
      className={cn('relative rounded-full', className)}
      onClick={toggle}
    >
      <SwapIcon
        active={playing}
        on={<MaterialSymbolsPauseRounded className={icon} />}
        off={<MaterialSymbolsPlayArrowRounded className={icon} />}
      />
      <span
        role="status"
        aria-label={loading ? 'Завантаження' : undefined}
        className={cn(
          'border-foreground/20 border-t-foreground pointer-events-none absolute rounded-full border-2 transition-opacity',
          ring,
          loading
            ? 'animate-spin opacity-100 delay-400 duration-200'
            : 'opacity-0 duration-100',
        )}
      />
    </MediaButton>
  );
};

export const PreviousButton: FC<ButtonProps> = ({ className, icon }) => (
  <MediaButton
    label="Попередній"
    className={className}
    onClick={useMusic((state) => state.previous)}
  >
    <MaterialSymbolsSkipPreviousRounded className={icon} />
  </MediaButton>
);

export const NextButton: FC<ButtonProps> = ({ className, icon }) => (
  <MediaButton
    label="Наступний"
    className={className}
    // Only repeating the queue goes on past its end.
    disabled={useMusic(
      ({ queue, index, repeat }) =>
        index >= queue.length - 1 && (repeat !== 'all' || queue.length < 2),
    )}
    onClick={useMusic((state) => state.next)}
  >
    <MaterialSymbolsSkipNextRounded className={icon} />
  </MediaButton>
);

/** What a click on the repeat button turns it to. */
const REPEAT_LABELS: Record<RepeatMode, string> = {
  off: 'Повторювати всі',
  all: 'Повторювати трек',
  one: 'Не повторювати',
};

/** A mode that's on: lit in the accent, with a dot under it. */
const ModeIcon = ({ on, children }: { on: boolean; children: ReactNode }) => (
  <span
    className={cn(
      'relative flex transition-colors',
      on
        ? 'text-primary after:bg-primary after:absolute after:-bottom-1.5 after:left-1/2 after:size-1 after:-translate-x-1/2 after:rounded-full'
        : 'text-muted-foreground',
    )}
  >
    {children}
  </span>
);

export const RepeatButton: FC<{ className?: string }> = ({ className }) => {
  const repeat = useMusic((state) => state.repeat);
  const cycleRepeat = useMusic((state) => state.cycleRepeat);
  return (
    <MediaButton
      label={REPEAT_LABELS[repeat]}
      className={className}
      onClick={cycleRepeat}
    >
      <ModeIcon on={repeat !== 'off'}>
        {repeat === 'one' ? (
          <MaterialSymbolsRepeatOneRounded className="size-5" />
        ) : (
          <MaterialSymbolsRepeatRounded className="size-5" />
        )}
      </ModeIcon>
    </MediaButton>
  );
};

export const ShuffleButton: FC<{ className?: string }> = ({ className }) => {
  const shuffle = useMusic((state) => state.shuffle);
  const single = useMusic((state) => state.queue.length < 2);
  const toggleShuffle = useMusic((state) => state.toggleShuffle);
  return (
    <MediaButton
      label={shuffle ? 'Не перемішувати' : 'Перемішати'}
      className={className}
      disabled={single}
      onClick={toggleShuffle}
    >
      <ModeIcon on={shuffle}>
        <MaterialSymbolsShuffleRounded className="size-5" />
      </ModeIcon>
    </MediaButton>
  );
};
