import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { useEffect } from 'react';

import { BaseFeature } from '../../core/base-feature';
import { HikkaPages } from '../../core/core.enums';
import useMediaCover from './hooks/use-media-cover';

export default class MediaCoverFeature extends BaseFeature {
  readonly id = 'media-cover';
  readonly pages = [HikkaPages.All];

  async init() {
    this.ui = await this.createUi({
      position: 'inline',
      append: 'last',
      anchor: 'main',
      inheritStyles: false,
      themeVariables: false,
      render: (container) => (
        <MediaCover host={(container.getRootNode() as ShadowRoot).host} />
      ),
    });
  }
}

/**
 * Fades to nothing along an ease-in-out curve: no band where a linear fade
 * starts, and the top keeps its full strength.
 */
const FADE_MASK = `linear-gradient(to bottom, ${[
  [0, 1],
  [8.1, 0.987],
  [15.5, 0.951],
  [22.5, 0.896],
  [29, 0.825],
  [35.3, 0.741],
  [41.2, 0.648],
  [47.1, 0.55],
  [52.9, 0.45],
  [58.8, 0.352],
  [64.7, 0.259],
  [71, 0.175],
  [77.5, 0.104],
  [84.5, 0.049],
  [91.9, 0.013],
  [100, 0],
]
  .map(([stop, alpha]) => `rgb(0 0 0 / ${alpha}) ${stop}%`)
  .join(', ')})`;

const EASE_OUT = [0.16, 1, 0.3, 1] as const;

/**
 * The title's AniList banner behind the top of the page, as hikka.io draws a
 * profile's cover: it settles in once decoded, crossfades between titles and
 * drifts slower than the page as it scrolls away.
 */
const MediaCover = ({ host }: { host: Element }) => {
  const { enabled } = useSettings().features.aniBackground;
  const { data: cover } = useMediaCover(enabled);
  const reduceMotion = useReducedMotion();
  const shown = enabled && !!cover;

  // hikka.io dims its backdrop glow under its own covers; this is one too.
  useEffect(() => {
    host.toggleAttribute('data-cover-image', shown);
  }, [host, shown]);

  return (
    <div
      aria-hidden
      className="pointer-events-none absolute inset-x-0 top-0 -z-20 h-80 overflow-hidden opacity-40"
      style={{ maskImage: FADE_MASK }}
    >
      <AnimatePresence initial={false}>
        {shown && (
          <motion.img
            key={cover}
            src={cover}
            alt=""
            decoding="async"
            draggable={false}
            className="cover-parallax absolute inset-0 size-full object-cover select-none"
            initial={
              reduceMotion ? { opacity: 0 } : { opacity: 0, scale: 1.03 }
            }
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, transition: { duration: 0.25 } }}
            transition={{
              opacity: { duration: 0.4, ease: 'easeOut' },
              scale: { duration: 0.7, ease: EASE_OUT },
            }}
          />
        )}
      </AnimatePresence>
    </div>
  );
};
