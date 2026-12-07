import type { Root } from 'react-dom/client';

import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useState } from 'react';
import { create } from 'zustand';
import MaterialSymbolsPlannerBannerAdPtOutlineRounded from '~icons/material-symbols/planner-banner-ad-pt-outline-rounded';
import MaterialSymbolsPlannerBannerAdPtRounded from '~icons/material-symbols/planner-banner-ad-pt-rounded';

import { BaseFeature } from '../core/base-feature';
import { HikkaPages } from '../core/core.enums';

/**
 * The site's posters: the sidebar's from `lg` up, the header's below it.
 * Both are on the page at once, one hidden by the breakpoint.
 */
const POSTERS = ['#content-cover', '#content-hero-poster'].map(
  (poster) => `${poster} div.relative div.relative`,
);

export default class LocalizedPosterFeature extends BaseFeature {
  readonly id = 'localized-poster';
  readonly pages = [HikkaPages.AnimeMainPage];
  private posters: ShadowRootContentScriptUi<Root>[] = [];

  async init() {
    this.posters = await Promise.all(
      POSTERS.map((anchor) =>
        this.createUi({
          position: 'inline',
          append: 'first',
          anchor,
          // Covers the site's poster.
          onMount: (container, wrapper) => {
            Object.assign(container.style, {
              position: 'absolute',
              zIndex: '1',
              inset: '0',
              width: '100%',
              height: '100%',
            });
            Object.assign(wrapper.style, { width: '100%', height: '100%' });
          },
          render: () => <LocalizedPoster />,
        }),
      ),
    );
  }

  override get isMounted() {
    return this.posters.every((ui) => ui.mounted && ui.shadowHost.isConnected);
  }

  override mount() {
    for (const ui of this.posters) {
      if (ui.mounted && ui.shadowHost.isConnected) continue;
      // The page re-rendered the poster along with the UI.
      if (ui.mounted) ui.remove();
      try {
        ui.mount();
      } catch {
        // This poster isn't on the page yet; the next change tries again.
      }
    }
  }

  override unmount() {
    for (const ui of this.posters) if (ui.mounted) ui.remove();
  }
}

/** Which poster the page's title shows, the same in both of its posters. */
const usePosterChoice = create<{ slug?: string; localized?: boolean }>(
  () => ({}),
);

const EASE = [0.22, 1, 0.36, 1] as const;

/** Waits for `src` to load, so it never shows half drawn. */
const useImageLoaded = (src?: string) => {
  const [loaded, setLoaded] = useState<string>();

  useEffect(() => {
    if (!src) return;
    const img = new Image();
    img.onload = () => setLoaded(src);
    img.src = src;
    return () => {
      img.onload = null;
    };
  }, [src]);

  return !!src && loaded === src;
};

const LocalizedPoster = () => {
  const { enabled, autoShow } = useSettings().features.localizedPoster;
  const { data: poster } = useLocalizedPoster(enabled);
  const imageLoaded = useImageLoaded(enabled ? poster : undefined);
  const { slug } = usePageStore();
  const choice = usePosterChoice();
  const visible =
    choice.slug === slug ? (choice.localized ?? autoShow) : autoShow;

  return (
    // Hovering anywhere on the poster brings the button's label out.
    <div className="group/poster relative size-full">
      <AnimatePresence>
        {imageLoaded && (
          <motion.img
            key="poster"
            alt="Локалізований постер"
            aria-hidden={!visible}
            decoding="async"
            className="size-full object-cover [overflow-clip-margin:unset]"
            style={{ color: 'transparent' }}
            src={poster}
            initial={{ opacity: 0, clipPath: 'inset(100% 0% 0% 0%)' }}
            animate={{
              opacity: 1,
              clipPath: visible ? 'inset(0% 0% 0% 0%)' : 'inset(100% 0% 0% 0%)',
              filter: visible ? 'blur(0px)' : 'blur(6px)',
            }}
            exit={{ opacity: 0, clipPath: 'inset(100% 0% 0% 0%)' }}
            transition={{ duration: 0.5, ease: EASE }}
          />
        )}
        {imageLoaded && (
          <motion.button
            key="poster-toggle"
            type="button"
            aria-pressed={visible}
            aria-label="Локалізований постер"
            onClick={() =>
              usePosterChoice.setState({ slug, localized: !visible })
            }
            className={cn(
              'group absolute inset-x-0 bottom-0 z-10 flex cursor-pointer items-end justify-center gap-1.5 pt-8 pb-2.5 outline-none',
              'bg-linear-to-t from-black/55 via-black/25 to-transparent text-white',
              'mask-[linear-gradient(to_top,black_55%,transparent)] backdrop-blur-[2px]',
              'transition-[padding-top] duration-300 ease-out hover:pt-12 focus-visible:pt-12',
            )}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
          >
            <span
              className={cn(
                'flex items-center gap-1.5 rounded-full bg-white/10 px-2.5 py-1 text-xs font-medium tracking-wide backdrop-blur-md',
                'translate-y-1 opacity-0 transition-[opacity,translate,background-color] duration-200 ease-out',
                'group-hover/poster:translate-y-0 group-hover/poster:opacity-100',
                'group-focus-visible:translate-y-0 group-focus-visible:bg-white/20 group-focus-visible:opacity-100',
                // Nothing to hover on touch screens: always out there.
                'pointer-coarse:translate-y-0 pointer-coarse:opacity-100',
              )}
            >
              {visible ? (
                <MaterialSymbolsPlannerBannerAdPtRounded className="text-base" />
              ) : (
                <MaterialSymbolsPlannerBannerAdPtOutlineRounded className="text-base" />
              )}
              Локалізований постер
            </span>
          </motion.button>
        )}
      </AnimatePresence>
    </div>
  );
};
