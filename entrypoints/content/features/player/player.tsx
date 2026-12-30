import { MotionConfig } from 'motion/react';
import { type ReactNode, useLayoutEffect, useRef } from 'react';

import type { HikkaContent } from '@/hooks/use-hikka';

import {
  FLOATING_TONES,
  MediaTooltipProvider,
} from '@/components/media/controls';
import { Card, CardContent } from '@/components/ui/card';
import { SidebarProvider, useSidebar } from '@/components/ui/sidebar';
import { useIFramePlayer } from '@/hooks/use-iframe-player';
import { watchDataQuery } from '@/hooks/use-watch-data';
import { playerSrc } from '@/integrations/iframe-player/moon';

import { ModalUi } from '../../core/base-feature';
import { queryClient } from '../../core/query-client';
import { activityReporter } from './activity-reporter';
import { compactMode, usePlayer } from './context/player-context';
import {
  layoutOf,
  useLayoutTransition,
  useMiniPlayerDrag,
} from './mini-player-layout';
import PlayerMobilePanel from './mobile/player-mobile-panel';
import { useStackedLayout } from './mobile/use-stacked-layout';
import PlayerIFrameEffects from './player-iframe-effects';
import PlayerMiniBar from './player-mini-bar';
import PlayerNavbar from './player-navbar';
import PlayerOverlay from './player-overlay/player-overlay';
import { watchRecorder } from './progress/watch-recorder';
import { watchTracker } from './progress/watch-tracker';
import { setPanelTab } from './queue/panel-tabs';
import { notifyQueue } from './queue/queue-notice';
import { type QueueItem, queueKey, useQueue } from './queue/use-queue';
import { useWatchTogether } from './watch-together/use-watch-together';
import WatchTogetherInvite from './watch-together/watch-together-invite';

const playerUi = new ModalUi({
  name: 'player-ui',
  onMount(container, wrapper) {
    usePlayer.getState().setContainer(container);
    wrapper.className = 'size-full';
    // The controls draw their own pressed state; also covers popups portalled here.
    container.classList.add(
      'h-full',
      '[-webkit-tap-highlight-color:transparent]',
    );
    activityReporter.start();
    watchTracker.start();
    watchRecorder.start();
  },
  render: () => (
    // Under reduced motion, Motion keeps only the fades.
    <MotionConfig reducedMotion="user">
      <SidebarProvider className="h-full w-full">
        <PlayerFrame />
      </SidebarProvider>
    </MotionConfig>
  ),
  onRemove: () => {
    // First, while the room's members are still known.
    watchRecorder.stop();
    useWatchTogether.getState().leave();
    activityReporter.stop();
    watchTracker.stop();

    const { fullscreen, toggleFullscreen, setVideoPiPActive, setMiniPlayer } =
      usePlayer.getState();
    if (fullscreen) toggleFullscreen();
    // The next open starts full size, wherever this one was left.
    setMiniPlayer(false);
    setVideoPiPActive(false);
    document.body.classList.remove('h-full', 'overflow-hidden');

    useIFramePlayer.getState().reset();
    setPanelTab('episodes');
  },
});

export const isPlayerOpen = () => playerUi.isOpen;

/** Counts what the player was asked to show, so a slower load can't win. */
let request = 0;

/**
 * Shows `slug`'s `data` in the player, opening it or bringing it out of mini
 * mode.
 */
export const openPlayer = (data: API.WatchData, slug: string) => {
  request += 1;
  const { initialize, setMiniPlayer, setVideoPiPActive } = usePlayer.getState();
  initialize(data, slug);
  if (playerUi.isOpen) {
    setMiniPlayer(false);
    setVideoPiPActive(false);
  } else {
    playerUi.open();
  }
};

/** `slug`'s watch data, unless the player was asked for more meanwhile. */
const loadAnime = async (slug: string) => {
  const current = request + 1;
  request = current;
  const data = await queryClient
    .fetchQuery(watchDataQuery(slug))
    .catch((error: unknown) => console.error(error));
  return data && request === current ? data : undefined;
};

/**
 * Shows the watch together room's episode, of another anime than the
 * player's. False when its anime didn't load or no source has the episode.
 */
export const followRoom = async (item: QueueItem) => {
  const data = await loadAnime(item.slug);
  return !!data && usePlayer.getState().initialize(data, item.slug, item);
};

/**
 * Plays a queued episode in the open player, whatever its mode, taking it
 * off the queue. False when it can't: its anime didn't load, or no source
 * has the episode any more, which drops it.
 */
export const playQueued = async (item: QueueItem) => {
  const key = queueKey(item);
  useQueue.setState({ loading: key });
  const data = await loadAnime(item.slug).finally(() => {
    if (useQueue.getState().loading === key) {
      useQueue.setState({ loading: undefined });
    }
  });
  if (!data) return false;

  useQueue.getState().remove(item);
  const { slug, currentEpisode, initialize } = usePlayer.getState();
  // Already playing; a closed player's last episode isn't.
  if (
    playerUi.isOpen &&
    slug === item.slug &&
    currentEpisode?.episode === item.episode
  ) {
    return false;
  }
  if (initialize(data, item.slug, item)) return true;

  const anime = queryClient.getQueryData<HikkaContent>([
    'hikka',
    'anime',
    item.slug,
  ]);
  notifyQueue(
    `«${hikkaTitle(anime) ?? item.slug}», епізод ${item.episode} більше ніде не доступний, тож його прибрано з черги`,
  );
  return false;
};

/** Plays the queue's first episode that is still available. */
export const playNextQueued = async () => {
  let item = useQueue.getState().items[0];
  while (item) {
    if (await playQueued(item)) return true;
    const next = useQueue.getState().items[0];
    // Still first: its anime didn't load, or the player was asked for more.
    if (next && queueKey(next) === queueKey(item)) return false;
    item = next;
  }
  return false;
};

/**
 * Starts the user's own queue from its first episode still available,
 * opening the player when it is closed. Mini mode stays as it is, so
 * browsing goes on.
 */
export const playQueue = async () => {
  if (!(await playNextQueued())) return false;
  if (!playerUi.isOpen) playerUi.open();
  return true;
};

/**
 * Brings the open player out of mini mode, its panel on the queue. Leaving
 * mini mode opens the sidebar too; a phone on its side keeps the panel in a
 * drawer, left for the user to open on the queue.
 */
export const showQueue = () => {
  const { setMiniPlayer, setVideoPiPActive } = usePlayer.getState();
  setPanelTab('queue');
  setMiniPlayer(false);
  setVideoPiPActive(false);
};

export const closePlayer = () => {
  request += 1;
  playerUi.close();
};

const PlayerFrame = () => {
  const { fullscreen, container } = usePlayer();
  const isCompactMode = usePlayer(compactMode);
  const { disableBlur } = useSettings().features.player;
  const { setOpen } = useSidebar();

  // A layout effect: the page must settle before the player measures its
  // new size for the mini player transition.
  useLayoutEffect(() => {
    container?.classList.toggle('pointer-events-none', isCompactMode);
    document.body.classList.toggle('h-full', !isCompactMode);
    document.body.classList.toggle('overflow-hidden', !isCompactMode);
  }, [isCompactMode, container]);

  // The sidebar gives way to the video in fullscreen and the compact modes.
  useLayoutEffect(() => {
    setOpen(!isCompactMode && !fullscreen);
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [isCompactMode, fullscreen]);

  return (
    <div
      id="player-frame"
      className={cn(
        'relative flex size-full items-center justify-center md:p-8',
        fullscreen && 'md:p-0',
        // Without the blur, menus turn solid so their text stays readable.
        disableBlur &&
          '**:[.player-menu]:bg-background **:[.player-glass]:backdrop-filter-none **:[[class*=backdrop-blur]]:backdrop-blur-none',
        isCompactMode && 'pointer-events-none',
      )}
    >
      <div
        className={cn(
          'fixed inset-0 z-0 bg-black/70 transition-[opacity,visibility] duration-300',
          isCompactMode && 'invisible opacity-0',
        )}
        onClick={closePlayer}
      />
      <Player />
    </div>
  );
};

const Player = () => {
  const { currentEpisode, fullscreen, theatreMode } = usePlayer();
  const layout = usePlayer(layoutOf);
  const cardRef = useRef<HTMLDivElement>(null);
  const stacked = useStackedLayout();
  const { disableBlur } = useSettings().features.player;

  const startDrag = useMiniPlayerDrag(cardRef, layout);
  useLayoutTransition(cardRef, layout);

  return (
    <Card
      ref={cardRef}
      style={layout === 'bar' ? FLOATING_TONES : undefined}
      // The whole bar is its handle, as the music player's card is.
      onPointerDown={layout === 'bar' ? startDrag : undefined}
      className={cn(
        // Position and size changes animate in mini-player-layout.ts; only
        // theatre mode's size and the corners use CSS transitions. Corners
        // grown past the radius take the `min` with it, so they're square,
        // like the rest, when the user's hikka theme squares the corners.
        'md:border-overlay relative z-10 box-content flex size-full overflow-hidden rounded-none border-none transition-[max-width,max-height,border-radius] duration-300 motion-reduce:transition-none md:max-h-[720px] md:max-w-[1280px] md:rounded-[min(calc(var(--radius)+8px),var(--radius)*100)]',
        theatreMode && 'md:max-h-full md:max-w-full',
        fullscreen && 'max-h-full! max-w-full! rounded-none! outline-none!',
        layout !== 'full' &&
          'pointer-events-auto fixed top-0 left-0 z-30 cursor-default border data-dragging:cursor-grabbing data-dragging:select-none [&[data-dragging]_iframe]:pointer-events-none',
        // Concentric with the controls inside: their radius, 8px inset and
        // the border. Not `--radius-md`, which resolves at the shadow root
        // and so misses the user's theme radius set below it.
        layout === 'mini' &&
          'aspect-video h-auto w-[min(calc(100vw-1rem),420px)] rounded-[min(calc(var(--radius)+9px),var(--radius)*100)] shadow-2xl md:rounded-[min(calc(var(--radius)+9px),var(--radius)*100)]',
        // The music player's bar: hikka's own glass, edge and corners. The
        // glass's colour is a `bg-` class too, so it replaces the card's.
        layout === 'bar' &&
          'surface-glass border-border text-foreground h-auto w-auto touch-none rounded-lg border-solid bg-(--surface-glass,var(--card)) shadow-lg select-none data-dragging:**:cursor-grabbing md:rounded-lg md:outline-none',
        layout === 'bar' && disableBlur && 'bg-card! backdrop-filter-none',
        // Phones held upright: the video on top, its episode panel below.
        stacked && 'bg-background flex-col',
      )}
    >
      <PlayerIFrameEffects />
      {layout === 'mini' && (
        <div
          className="absolute inset-x-0 top-0 z-10 h-12 cursor-grab touch-none"
          onPointerDown={startDrag}
        />
      )}
      <CardContent
        className={cn(
          'flex min-h-0 min-w-0 flex-1 flex-col p-0',
          stacked && 'aspect-video w-full flex-none bg-black',
          layout === 'bar' &&
            'pointer-events-none invisible absolute inset-0 z-0',
        )}
      >
        <iframe
          id="hikka-features-player"
          key={`${currentEpisode?.episode}:${currentEpisode?.video_url}`}
          src={playerSrc(currentEpisode?.video_url)}
          loading="lazy"
          className="size-full"
          allow="fullscreen; accelerometer; gyroscope; autoplay; encrypted-media; picture-in-picture;"
          allowFullScreen
        ></iframe>
      </CardContent>
      <PlayerTooltips bar={layout === 'bar'}>
        {layout === 'bar' ? (
          <PlayerMiniBar />
        ) : (
          <>
            {stacked && <PlayerMobilePanel />}
            <PlayerNavbar onDragStart={startDrag} />
            <PlayerOverlay />
            {layout === 'full' && <WatchTogetherInvite />}
          </>
        )}
      </PlayerTooltips>
    </Card>
  );
};

/**
 * The controls' tooltips: in the player's shadow root, kept inside the video
 * and hidden along with the controls. The bar has no video, and its controls
 * always show.
 */
const PlayerTooltips = ({
  bar,
  children,
}: {
  bar: boolean;
  children: ReactNode;
}) => {
  const container = usePlayer((state) => state.container);
  const overlay = usePlayer((state) => state.overlay);
  const uiShown = useIFramePlayer((state) => state.uiShown);
  return (
    <MediaTooltipProvider
      value={{
        container,
        collisionBoundary: overlay ?? undefined,
        sideOffset: bar ? 8 : 32,
        disabled: !bar && !uiShown,
      }}
    >
      {children}
    </MediaTooltipProvider>
  );
};
