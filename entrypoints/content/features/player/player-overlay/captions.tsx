import { type CSSProperties, useEffect, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';

import type { Caption } from '@/integrations/iframe-player/subtitle-format';

import { SUBTITLE_COLORS, SUBTITLE_SIZES } from '@/constants/subtitles';

import { usePlayer } from '../context/player-context';

/** The controls' height, which subtitles at the bottom move up over while shown. */
const useControlsHeight = () => {
  const overlay = usePlayer((state) => state.overlay);
  const [height, setHeight] = useState(0);

  useEffect(() => {
    const controls = overlay?.querySelector<HTMLElement>(
      '[data-player-toolbar]',
    );
    if (!controls) return;
    const observer = new ResizeObserver(() => setHeight(controls.offsetHeight));
    observer.observe(controls);
    return () => observer.disconnect();
  }, [overlay]);

  return height;
};

/**
 * Where the video shows, in `layer`: the episode's frame, which may reach
 * under the sidebar, with the 16:9 picture fitted in it. Signs placed on
 * the picture go there; dialogue keeps to the overlay's own, visible part.
 */
const useVideoFrame = (layer: HTMLElement | null) => {
  const container = usePlayer((state) => state.container);
  const [frame, setFrame] = useState<CSSProperties>();

  useEffect(() => {
    const iframe = container?.querySelector<HTMLIFrameElement>(
      'iframe#hikka-features-player',
    );
    if (!layer || !iframe) return;
    const measure = () => {
      const outer = layer.getBoundingClientRect();
      const rect = iframe.getBoundingClientRect();
      const width = Math.min(rect.width, (rect.height * 16) / 9);
      const height = (width * 9) / 16;
      setFrame({
        left: rect.left - outer.left + (rect.width - width) / 2,
        top: rect.top - outer.top + (rect.height - height) / 2,
        width,
        height,
      });
    };
    const observer = new ResizeObserver(measure);
    observer.observe(layer);
    observer.observe(iframe);
    return () => observer.disconnect();
  }, [container, layer]);

  return frame;
};

/** Numpad places (see `Caption.align`) as a column and a row, 0–2. */
const column = (align: number) => (align - 1) % 3;
const row = (align: number) => Math.floor((align - 1) / 3);

const TEXT_ALIGN = ['text-left', 'text-center', 'text-right'];
const SELF_ALIGN = ['self-start', 'self-center', 'self-end'];

const BACKGROUNDS = {
  // The stroke is painted under the fill, so only its outer half shows.
  outline:
    '[paint-order:stroke_fill] [-webkit-text-stroke:0.17em_rgb(0_0_0/0.85)] [text-shadow:0_0.04em_0.14em_rgb(0_0_0/0.55)]',
  shadow:
    '[text-shadow:0_0.05em_0.16em_rgb(0_0_0/0.95),0_0_0.45em_rgb(0_0_0/0.65)]',
  box: 'rounded-[0.18em] bg-black/75 px-[0.35em] py-[0.05em] [box-decoration-break:clone]',
};

const Line = ({
  caption,
  className,
  style,
}: {
  caption: Caption;
  className?: string;
  style?: CSSProperties;
}) => {
  const background = useSettings(
    (state) => state.features.player.subtitleBackground,
  );
  return (
    <p
      className={cn(
        'max-w-full whitespace-pre-line',
        TEXT_ALIGN[column(caption.align)],
        className,
      )}
      style={style}
    >
      <span className={BACKGROUNDS[background]}>
        {caption.spans.map((span, index) => (
          <span
            key={index}
            className={cn(span.italic && 'italic', span.bold && 'font-bold')}
          >
            {span.text}
          </span>
        ))}
      </span>
    </p>
  );
};

/** Lines with no position of their own, stacked in their part of the frame. */
const Stack = ({
  captions,
  className,
  style,
}: {
  captions: Caption[];
  className: string;
  style?: CSSProperties;
}) => {
  if (!captions.length) return null;
  return (
    <div
      className={cn(
        'absolute inset-x-0 flex flex-col gap-[0.15em] px-[4cqw]',
        className,
      )}
      style={style}
    >
      {captions.map((caption, index) => (
        <Line
          key={index}
          caption={caption}
          className={cn(
            'max-w-[min(100%,36em)]',
            SELF_ALIGN[column(caption.align)],
          )}
        />
      ))}
    </div>
  );
};

/**
 * The provider's subtitles, which the episode's bridge times and the
 * overlay draws in the user's style (see `OwnSubtitles`), over a 16:9 frame
 * like the video's.
 */
const Captions = () => {
  const captions = useIFramePlayer((state) => state.captions);
  const shown = useIFramePlayer((state) => !!state.currentSubtitle);
  const uiShown = useIFramePlayer((state) => state.uiShown);
  const { size, color } = useSettings(
    useShallow((state) => ({
      size: state.features.player.subtitleSize,
      color: state.features.player.subtitleColor,
    })),
  );
  const controlsHeight = useControlsHeight();
  const [layer, setLayer] = useState<HTMLDivElement | null>(null);
  const frame = useVideoFrame(layer);
  // Kept while a track is on, so the frame isn't measured again each line.
  if (!shown) return null;

  const placed = captions.filter((caption) => caption.pos);
  const stacked = captions.filter((caption) => !caption.pos);
  const inRow = (index: number) =>
    stacked.filter((caption) => row(caption.align) === index);
  const scale = SUBTITLE_SIZES.find(({ value }) => value === size)?.scale ?? 1;
  const textColor =
    SUBTITLE_COLORS.find(({ value }) => value === color)?.color ?? '#fff';

  return (
    <div
      ref={setLayer}
      aria-hidden
      className="[container-type:size] pointer-events-none absolute inset-0 overflow-hidden"
    >
      <div
        className="absolute inset-0 leading-[1.25] font-medium"
        style={{
          color: textColor,
          fontSize: `max(11px, ${4.4 * scale}cqh)`,
        }}
      >
        <Stack captions={inRow(2)} className="top-[5cqh] items-center" />
        <Stack
          captions={inRow(1)}
          className="top-1/2 -translate-y-1/2 items-center"
        />
        <Stack
          captions={inRow(0)}
          className="bottom-[5cqh] items-center transition-[translate] duration-300 ease-out"
          style={{
            // Clear of the controls while they show, less the gap it keeps anyway.
            translate: uiShown
              ? `0 calc(-1 * max(0px, ${controlsHeight}px + 0.5rem - 5cqh))`
              : undefined,
          }}
        />
        {frame && placed.length > 0 && (
          <div className="[container-type:size] absolute" style={frame}>
            {placed.map((caption, index) => (
              <Line
                key={index}
                caption={caption}
                className="absolute w-max max-w-[90cqw]"
                style={{
                  left: `${caption.pos!.x * 100}%`,
                  top: `${caption.pos!.y * 100}%`,
                  translate: `${-50 * column(caption.align)}% ${-50 * (2 - row(caption.align))}%`,
                  // Typeset for the picture, so sized with it.
                  fontSize: caption.size
                    ? `max(8px, ${caption.size * 100}cqh)`
                    : undefined,
                }}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

export default Captions;
