import { Slider as SliderPrimitive } from '@base-ui/react/slider';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';

import { formatTime } from '@/utils/time';

const useSeeking = (duration: number, seek: (t: number) => void) => {
  const [isSeeking, setIsSeeking] = useState(false);
  /** Where the last seek went, in the episode (told by its duration) it was made on. */
  const seekTargetRef = useRef<{ time: number; duration: number } | null>(null);

  /** Where this drag or click last sought to, as a slider value. */
  const draggedToRef = useRef<number | null>(null);

  const seekToSliderValue = (sliderValue: number) => {
    const time = (sliderValue / 100) * duration;
    seekTargetRef.current = { time, duration };
    seek(time);
  };

  const seekWhileDragging = (sliderValue: number) => {
    draggedToRef.current = sliderValue;
    seekToSliderValue(sliderValue);
  };

  /**
   * Letting go seeks only if the bar moved since its last seek: the video has
   * played on from there, and seeking again would replay it.
   */
  const commitSeek = (sliderValue: number) => {
    const draggedTo = draggedToRef.current;
    draggedToRef.current = null;
    if (draggedTo !== null && draggedTo !== sliderValue) {
      seekToSliderValue(sliderValue);
    }
  };

  /** The player hasn't reached the last seek yet, so the bar stays put. */
  const shouldSkipSync = useCallback(
    (currentTime: number, currentDuration: number): boolean => {
      const target = seekTargetRef.current;
      if (!target) return false;
      // A seek made on another episode says nothing about this one.
      if (
        target.duration === currentDuration &&
        Math.abs(currentTime - target.time) > 1
      ) {
        return true;
      }
      seekTargetRef.current = null;
      return false;
    },
    [],
  );

  return {
    isSeeking,
    setIsSeeking,
    seekWhileDragging,
    commitSeek,
    shouldSkipSync,
  };
};

const useSliderTooltip = ({
  isSeeking,
  duration,
  step,
  overlay,
}: {
  isSeeking: boolean;
  duration: number;
  step: number;
  overlay: HTMLElement | null;
}) => {
  const trackRef = useRef<HTMLDivElement>(null);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const tooltipRef = useRef<HTMLDivElement>(null);
  const [hoverTime, setHoverTime] = useState<number | null>(null);
  const [hoverX, setHoverX] = useState<number | null>(null);
  const [tooltipStyle, setTooltipStyle] = useState<React.CSSProperties>({});

  const COLLISION_PADDING = 8;

  const updateFromClientX = useCallback(
    (clientX: number) => {
      if (!trackRef.current) return;
      const rect = trackRef.current.getBoundingClientRect();
      const percent = Math.max(
        0,
        Math.min(1, (clientX - rect.left) / rect.width),
      );
      const raw = percent * duration;
      const stepped = Math.round(raw / step) * step;
      setHoverTime(Math.max(0, Math.min(duration, stepped)));
      setHoverX(clientX);
    },
    [duration, step],
  );

  // A mouse only: after a tap nothing would say the pointer has left.
  const handlePointerMove = (e: React.PointerEvent) => {
    if (e.pointerType === 'mouse') updateFromClientX(e.clientX);
  };

  const handlePointerLeave = () => {
    if (isSeeking) return;
    setHoverTime(null);
    setHoverX(null);
  };

  // Follow pointer globally while dragging
  useEffect(() => {
    if (!isSeeking) return;

    const onMove = (e: PointerEvent) => updateFromClientX(e.clientX);
    const onUp = (e: PointerEvent) => {
      // Let go over the bar, a mouse still hovers it.
      if (e.pointerType === 'mouse' && trackRef.current?.matches(':hover')) {
        return;
      }
      setHoverTime(null);
      setHoverX(null);
    };

    document.addEventListener('pointermove', onMove);
    document.addEventListener('pointerup', onUp);
    document.addEventListener('pointercancel', onUp);
    return () => {
      document.removeEventListener('pointermove', onMove);
      document.removeEventListener('pointerup', onUp);
      document.removeEventListener('pointercancel', onUp);
    };
  }, [isSeeking, updateFromClientX]);

  useLayoutEffect(() => {
    const track = trackRef.current?.getBoundingClientRect();
    if (!tooltipRef.current || !track || hoverX === null || hoverTime === null)
      return;

    const { width: tw, height: th } =
      tooltipRef.current.getBoundingClientRect();
    const container = overlay?.getBoundingClientRect() ?? {
      left: COLLISION_PADDING,
      top: COLLISION_PADDING,
      right: window.innerWidth - COLLISION_PADDING,
      bottom: window.innerHeight - COLLISION_PADDING,
    };

    let x = hoverX;
    let y = track.top - 32;

    if (y - th / 2 < container.top + COLLISION_PADDING) y = track.top + 16;

    const halfW = tw / 2;
    x = Math.max(
      container.left + COLLISION_PADDING + halfW,
      Math.min(container.right - COLLISION_PADDING - halfW, x),
    );

    const origin = wrapperRef.current?.getBoundingClientRect();
    setTooltipStyle({
      left: x - (origin?.left ?? 0),
      top: y - (origin?.top ?? 0),
    });
  }, [hoverX, hoverTime, overlay]);

  return {
    trackRef,
    wrapperRef,
    tooltipRef,
    hoverTime,
    hoverX,
    tooltipStyle,
    handlePointerMove,
    handlePointerLeave,
  };
};

/** For a slider that `grows`: its thumb, which only the keyboard's focus shows. */
export const GROWING_THUMB =
  'has-focus-visible:ring-ring/60 size-2 rounded-full has-focus-visible:ring-3';

/** And its track, thicker under the pointer, dragged or focused. */
export const GROWING_TRACK =
  'transition-[height] duration-150 ease-out group-hover:h-2 group-has-focus-visible:h-2 data-dragging:h-2 motion-reduce:transition-none';

/**
 * Shows late enough that a quick seek or track change doesn't flash it. Under
 * reduced motion, the whole track pulses instead.
 */
const LoadingSweep = ({ loading }: { loading: boolean }) => (
  <div
    role="status"
    aria-label={loading ? 'Завантаження' : undefined}
    className={cn(
      'pointer-events-none absolute inset-0 transition-opacity',
      loading ? 'opacity-100 delay-400 duration-200' : 'opacity-0 duration-150',
    )}
  >
    <div
      className={cn(
        'motion-safe:via-foreground motion-reduce:bg-foreground/60 h-full motion-safe:w-2/5 motion-safe:animate-[seek-loading_1.4s_linear_infinite] motion-safe:bg-linear-to-r motion-safe:from-transparent motion-safe:to-transparent motion-reduce:animate-pulse',
        !loading && '[animation-play-state:paused]!',
      )}
    />
  </div>
);

/** Classes for a seek bar's place in its toolbar. */
export interface SeekBarLayout {
  className?: string;
  trackClassName?: string;
}

export interface SeekBarProps extends SeekBarLayout {
  currentTime: number;
  duration: number;
  bufferedTime: number;
  /** A light sweeps along the track while it's on. */
  loading?: boolean;
  seek: (time: number) => void;
  /** The thin track of the compact layouts. */
  compact: boolean;
  /** Thickens under the pointer, within a strip that keeps its height. */
  grows?: boolean;
  /**
   * Takes the time under the pointer, to show it in place of the bar's own
   * tooltip; null once the pointer is gone.
   */
  onHover?: (time: number | null) => void;
  /** Keeps the hover time inside it; the viewport otherwise. */
  overlay?: HTMLElement | null;
}

/** A seek bar with the time under the pointer, for any player. */
export const SeekBar = ({
  className,
  trackClassName,
  currentTime,
  duration,
  bufferedTime,
  loading,
  seek,
  compact: isCompact,
  grows,
  onHover,
  overlay = null,
}: SeekBarProps) => {
  const step = duration > 0 ? (1 / duration) * 100 : 1;
  // Kept with the duration it was set for: a new episode starts at 0.
  const [value, setValue] = useState({ percent: 0, duration });

  const {
    isSeeking,
    setIsSeeking,
    seekWhileDragging,
    commitSeek,
    shouldSkipSync,
  } = useSeeking(duration, seek);

  const {
    trackRef,
    wrapperRef,
    tooltipRef,
    hoverTime,
    hoverX,
    tooltipStyle,
    handlePointerMove,
    handlePointerLeave,
  } = useSliderTooltip({ isSeeking, duration, step, overlay });

  useEffect(() => {
    if (isSeeking || shouldSkipSync(currentTime, duration)) return;
    setValue({
      percent: duration > 0 ? (currentTime / duration) * 100 : 0,
      duration,
    });
  }, [currentTime, duration, isSeeking, shouldSkipSync]);

  const handleValueChange = (newValue: number) => {
    setIsSeeking(true);
    setValue({ percent: newValue, duration });
    seekWhileDragging(newValue);
  };

  const handleValueCommitted = (newValue: number) => {
    setIsSeeking(false);
    commitSeek(newValue);
  };

  const bufferedPercent = duration > 0 ? (bufferedTime / duration) * 100 : 0;
  const showTooltip =
    hoverTime !== null && !isNaN(hoverTime) && hoverX !== null && duration > 0;

  const hovered = showTooltip ? hoverTime : null;
  useEffect(() => onHover?.(hovered), [hovered, onHover]);

  return (
    <div ref={wrapperRef} className={cn('relative flex w-full', className)}>
      <SliderPrimitive.Root
        ref={trackRef}
        className={cn(
          'group relative inline-flex w-full cursor-pointer touch-none pb-1 outline-none select-none',
          trackClassName,
        )}
        value={value.duration === duration ? value.percent : 0}
        disabled={duration === 0}
        step={step}
        onValueChange={handleValueChange}
        // Chrome moves a tap to the nearest thing with a click handler: without
        // one here, a tap on the bar can press a button beside it.
        onClick={() => {}}
        onPointerDown={() => setIsSeeking(true)}
        onPointerUp={() => setIsSeeking(false)}
        onValueCommitted={handleValueCommitted}
        onPointerMove={handlePointerMove}
        onPointerLeave={handlePointerLeave}
      >
        <SliderPrimitive.Control
          className={cn(
            'relative flex w-full touch-none items-center select-none data-disabled:opacity-50 data-vertical:h-full data-vertical:min-h-40 data-vertical:w-auto data-vertical:flex-col',
            grows
              ? 'h-4.5 [@media(hover:none)]:h-6'
              : isCompact
                ? 'pt-2'
                : 'pt-4',
            // Disabled until the length is known, but not dimmed: it's busy.
            loading && 'data-disabled:opacity-100',
          )}
        >
          <SliderPrimitive.Track
            className={cn(
              'border-shadow bg-secondary relative w-full grow overflow-hidden rounded-full',
              grows
                ? GROWING_TRACK
                : 'transition-transform duration-100 motion-safe:group-hover:scale-y-150',
              isCompact ? 'h-0.5' : 'h-1',
            )}
          >
            <div
              className={cn(
                'absolute h-full',
                grows
                  ? 'bg-secondary-foreground/15'
                  : 'bg-secondary-foreground/30',
              )}
              style={{ width: `${bufferedPercent}%` }}
            />
            {showTooltip && (
              <div
                className="bg-secondary-foreground/30 absolute h-full"
                style={{ width: `${(hoverTime / duration) * 100}%` }}
              />
            )}
            <SliderPrimitive.Indicator className="bg-primary absolute h-full" />
            {loading !== undefined && <LoadingSweep loading={loading} />}
          </SliderPrimitive.Track>
          <SliderPrimitive.Thumb
            className={cn(grows && GROWING_THUMB)}
            getAriaLabel={() => 'Час відтворення'}
            getAriaValueText={(_, percent) =>
              `${formatTime((percent / 100) * duration)} з ${formatTime(duration)}`
            }
          />
        </SliderPrimitive.Control>
      </SliderPrimitive.Root>

      {showTooltip && !onHover && (
        <div
          ref={tooltipRef}
          className="bg-tooltip text-tooltip-foreground pointer-events-none absolute z-50 -translate-x-1/2 rounded-md px-3 py-1.5 text-xs font-medium tabular-nums shadow-md"
          style={tooltipStyle}
        >
          {formatTime(hoverTime)}
        </div>
      )}
    </div>
  );
};
