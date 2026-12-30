import { type FC, useState } from 'react';

import { SeekBar, type SeekBarProps } from '@/components/media/seek-bar';
import { formatTime } from '@/utils/time';

/**
 * For what the times show over, in a `group/view` with a `MediaProgress`: it
 * steps back while the pointer is on the progress, just late enough not to
 * blink as the pointer crosses it on its way to a button.
 */
export const BEHIND_TIMES =
  'transition-[opacity,filter] duration-150 ease-out group-has-data-scrubbing/view:opacity-25 group-has-data-scrubbing/view:delay-75 motion-safe:group-has-data-scrubbing/view:blur-xs';

/** How near an end, of the bar's length, the pointer's time covers its label. */
const NEAR_END = 0.16;

interface Props extends Pick<
  SeekBarProps,
  'currentTime' | 'duration' | 'bufferedTime' | 'loading' | 'seek'
> {
  /**
   * The times played and left stay under it. Otherwise they show over it,
   * like the pointer's, while it's hovered or has the keyboard's focus.
   */
  timesBelow?: boolean;
  className?: string;
}

/**
 * A floating player's progress, thicker under the pointer, with the time a
 * click goes to above it, and a light sweeping along it while it loads.
 */
export const MediaProgress: FC<Props> = ({
  currentTime,
  duration,
  bufferedTime,
  loading,
  seek,
  timesBelow = false,
  className,
}) => {
  const [hoverTime, setHoverTime] = useState<number | null>(null);
  const at = hoverTime === null ? undefined : hoverTime / duration;

  const played = formatTime(currentTime);
  const left = duration
    ? `−${formatTime(Math.max(0, duration - currentTime))}`
    : '--:--';

  return (
    <div
      data-slot="progress"
      data-scrubbing={hoverTime === null ? undefined : ''}
      className={cn('group/progress', className)}
    >
      <div className="relative">
        {/* The slider says its time itself. */}
        <div
          aria-hidden
          className={cn(
            'pointer-events-none absolute inset-x-0 bottom-full -mb-0.5 flex h-4 justify-between text-xs leading-4 font-medium tabular-nums opacity-0 transition-opacity duration-150 ease-out group-data-scrubbing/progress:opacity-100 group-data-scrubbing/progress:delay-75',
            !timesBelow && 'group-has-focus-visible/progress:opacity-100',
          )}
        >
          {!timesBelow && (
            <>
              <EndTime covered={at !== undefined && at < NEAR_END}>
                {played}
              </EndTime>
              <EndTime covered={at !== undefined && at > 1 - NEAR_END}>
                {left}
              </EndTime>
            </>
          )}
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
          loading={loading}
          seek={seek}
          compact={!timesBelow}
          grows
          onHover={setHoverTime}
          trackClassName="pb-0"
        />
      </div>
      {timesBelow && (
        <div className="text-muted-foreground flex justify-between text-xs leading-4 tabular-nums">
          <span>{played}</span>
          <span>{left}</span>
        </div>
      )}
    </div>
  );
};

/** The time at an end, which makes way for the pointer's. */
const EndTime: FC<{ covered: boolean; children: string }> = ({
  covered,
  children,
}) => (
  <span
    className={cn('transition-opacity duration-100', covered && 'opacity-0')}
  >
    {children}
  </span>
);
