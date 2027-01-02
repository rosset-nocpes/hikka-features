import { useEffect, useRef } from 'react';

import { useSidebar } from '@/components/ui/sidebar';
import {
  playbackTime,
  playerControls,
  useIFramePlayer,
} from '@/hooks/use-iframe-player';

import { usePlayer } from '../context/player-context';
import { closePlayer } from '../player';
import { playNext } from '../player-iframe-effects';
import { upNext, useUpNext } from '../queue/up-next';
import { dispatchPlayerOverlayAction } from './action-popup';

/** Keys the page keeps while the mini player is up (see `handleKeyDown`). */
const PAGE_KEYS = /^(?:\d| |Arrow\w+|Home|End|Escape)$/;

/** Where keys type or pick something. A slider is an `input` too, but doesn't. */
const TYPING =
  'input:not([type=range]), textarea, select, [role=dialog], [role=menu]';

/**
 * Whether `target`, reached with Tab, has its own use for `key`: Space presses
 * a button, and arrows move a slider, a tab or a queue row.
 */
const usesKey = (target: Element, key: string) =>
  key === ' '
    ? !!target.closest('button, a, [role=button]')
    : /^(?:Arrow\w+|Home|End)$/.test(key) &&
      !!target.closest('input[type=range], [role=tab], [data-handle]');

/** Clicks, taps, holds and keyboard shortcuts on the video. */
const Gestures = () => {
  const surfaceRef = useRef<HTMLDivElement>(null);
  const tabbedRef = useRef(false);
  const speedupRef = useRef(false);
  const pointerTypeRef = useRef<string | null>(null);
  const skipTotalRef = useRef(0);
  const skipResetTimerRef = useRef<NodeJS.Timeout>(null);
  const isPlaying = useIFramePlayer((state) => state.isPlaying);
  const uiShown = useIFramePlayer((state) => state.uiShown);
  const adInProgress = useIFramePlayer((state) => state.adInProgress);
  const {
    toggleFullscreen,
    toggleTheatreMode,
    container,
    overlay,
    miniPlayer,
  } = usePlayer();
  const { open, setOpen } = useSidebar();

  // The handlers read the player when called, so the listeners below aren't
  // replaced as it reports its time.
  const togglePlayPause = () => {
    const { isPlaying, play, pause } = useIFramePlayer.getState();
    if (isPlaying) pause();
    else play();
    dispatchPlayerOverlayAction(usePlayer.getState().overlay, {
      type: isPlaying ? 'pause' : 'play',
    });
  };

  const handleSkip = (seconds: number) => {
    const player = useIFramePlayer.getState();
    const { duration, seek } = player;
    const baseTime = playbackTime(player);
    const newTime =
      duration > 0
        ? Math.min(Math.max(0, baseTime + seconds), duration)
        : Math.max(0, baseTime + seconds);
    const nextSkipTotal =
      Math.sign(skipTotalRef.current) === Math.sign(seconds)
        ? skipTotalRef.current + seconds
        : seconds;

    skipTotalRef.current = nextSkipTotal;
    seek(newTime);
    dispatchPlayerOverlayAction(usePlayer.getState().overlay, {
      type: 'skip',
      seconds: nextSkipTotal,
    });

    if (skipResetTimerRef.current) clearTimeout(skipResetTimerRef.current);
    skipResetTimerRef.current = setTimeout(() => {
      skipTotalRef.current = 0;
    }, 750);
  };

  const handleToggleMute = () => {
    const { isMuted, volume, toggleMute } = useIFramePlayer.getState();
    toggleMute();
    dispatchPlayerOverlayAction(usePlayer.getState().overlay, {
      type: isMuted || volume === 0 ? 'unmute' : 'mute',
    });
  };

  const handleVolumeStep = (delta: number) => {
    const { isMuted, volume, toggleMute, changeVolume } =
      useIFramePlayer.getState();
    // `changeVolume` takes an absolute level, not a delta.
    const base = isMuted ? 0 : volume;
    const next = Math.round(Math.min(1, Math.max(0, base + delta)) * 100);
    if (isMuted && next > 0) toggleMute();
    changeVolume(next / 100);
    dispatchPlayerOverlayAction(usePlayer.getState().overlay, {
      type: 'volume',
      percent: next,
    });
  };

  const handleSeekTo = (time: number) => {
    skipTotalRef.current = 0;
    useIFramePlayer.getState().seek(time);
    playerControls.show();
  };

  useEffect(
    () => () => {
      if (skipResetTimerRef.current) clearTimeout(skipResetTimerRef.current);
      playerControls.cancelHide();
    },
    [],
  );

  useEffect(() => {
    if (isPlaying && uiShown) playerControls.scheduleHide();
    else playerControls.cancelHide();
  }, [isPlaying, uiShown]);

  // A click on an ad lands in the episode's player, which then gets the keys.
  useEffect(() => {
    if (adInProgress) return;
    const surface = surfaceRef.current;
    const root = surface?.getRootNode() as ShadowRoot | undefined;
    if (root?.activeElement?.tagName === 'IFRAME') {
      surface?.focus({ preventScroll: true });
    }
  }, [adInProgress]);

  useEffect(() => {
    const handleTab = (e: KeyboardEvent) => {
      if (e.key === 'Tab') tabbedRef.current = true;
    };
    const handlePointerDown = () => {
      tabbedRef.current = false;
    };

    window.addEventListener('keydown', handleTab, true);
    window.addEventListener('pointerdown', handlePointerDown, true);
    return () => {
      window.removeEventListener('keydown', handleTab, true);
      window.removeEventListener('pointerdown', handlePointerDown, true);
    };
  }, []);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // The player lives in a shadow root, so `e.target` is its host; the
      // composed path has the element that actually has focus.
      const target = e.composedPath()[0] as HTMLElement;
      if (target.isContentEditable || target.closest?.(TYPING)) return;
      // A clicked control keeps focus, but the keys stay the video's.
      if (
        tabbedRef.current &&
        container?.contains(target) &&
        usesKey(target, e.key)
      ) {
        return;
      }

      if (e.ctrlKey || e.metaKey || e.altKey) return;
      // The mini player shares the page with browsing: the keys that scroll
      // or dismiss things there stay the page's, as do the digits.
      if (miniPlayer && PAGE_KEYS.test(e.key)) return;

      const { duration } = useIFramePlayer.getState();

      if (/^\d$/.test(e.key)) {
        if (duration <= 0) return;
        e.preventDefault();
        handleSeekTo((Number(e.key) / 10) * duration);
        return;
      }

      switch (e.key.toLowerCase()) {
        case 'f':
          if (miniPlayer) break;
          e.preventDefault();
          toggleFullscreen();
          break;
        case ' ':
        case 'k':
          e.preventDefault();
          togglePlayPause();
          break;
        case 'm':
          e.preventDefault();
          handleToggleMute();
          break;
        case 's':
          if (miniPlayer) break;
          e.preventDefault();
          setOpen(!open);
          break;
        case 't':
          if (miniPlayer) break;
          e.preventDefault();
          toggleTheatreMode();
          break;
        case 'arrowleft':
          e.preventDefault();
          handleSkip(-5);
          break;
        case 'arrowright':
          e.preventDefault();
          handleSkip(5);
          break;
        case 'j':
          e.preventDefault();
          handleSkip(-10);
          break;
        case 'l':
          e.preventDefault();
          handleSkip(10);
          break;
        case 'home':
          e.preventDefault();
          handleSeekTo(0);
          break;
        case 'end':
          if (duration <= 0) break;
          e.preventDefault();
          handleSeekTo(Math.max(0, duration - 1));
          break;
        case 'arrowup':
          e.preventDefault();
          handleVolumeStep(0.1);
          break;
        case 'arrowdown':
          e.preventDefault();
          handleVolumeStep(-0.1);
          break;
        case 'n':
          if (!e.shiftKey) break;
          e.preventDefault();
          upNext.cancel();
          void playNext();
          break;
        case 'escape':
          e.preventDefault();
          // The countdown to the next episode stops first.
          if (useUpNext.getState().status !== 'idle') upNext.cancel();
          else closePlayer();
          break;
      }
    };

    // In the player, before its sliders and tabs, which keep the arrows they
    // handle from getting any further.
    const handlePlayerKeyDown = (e: KeyboardEvent) => {
      handleKeyDown(e);
      if (e.defaultPrevented) e.stopPropagation();
    };

    container?.addEventListener('keydown', handlePlayerKeyDown, true);
    document.addEventListener('keydown', handleKeyDown);

    return () => {
      container?.removeEventListener('keydown', handlePlayerKeyDown, true);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [
    open,
    container,
    miniPlayer,
    setOpen,
    toggleFullscreen,
    toggleTheatreMode,
  ]);

  // Hold on the video for 2x playback.
  useEffect(() => {
    const el = overlay;
    if (!el) return;

    let holdTimer: NodeJS.Timeout | null = null;
    let restoreSpeed: number | null = null;

    const cancelHold = () => {
      if (!holdTimer) return;
      clearTimeout(holdTimer);
      holdTimer = null;
    };

    const handleHoldStart = (event: MouseEvent | TouchEvent) => {
      speedupRef.current = false;
      if (event instanceof MouseEvent && event.button !== 0) return;
      // Holding a control (e.g. dragging the seek bar) must not speed up.
      if ((event.target as Element).closest?.('[data-player-controls]')) return;

      cancelHold();
      holdTimer = setTimeout(() => {
        holdTimer = null;
        const { currentSpeed, changeSpeed } = useIFramePlayer.getState();
        restoreSpeed = currentSpeed;
        speedupRef.current = true;
        changeSpeed(2);
        dispatchPlayerOverlayAction(el, {
          type: 'speedup',
          active: true,
          speed: 2,
        });
      }, 1000);
    };

    const handleHoldEnd = () => {
      cancelHold();
      if (restoreSpeed === null) return;
      useIFramePlayer.getState().changeSpeed(restoreSpeed);
      restoreSpeed = null;
      dispatchPlayerOverlayAction(el, {
        type: 'speedup',
        active: false,
        speed: 2,
      });
    };

    const handleContextMenu = (event: Event) => {
      // Touch long-presses open the context menu otherwise.
      if (holdTimer || restoreSpeed !== null) event.preventDefault();
    };

    const handlePointerDown = (event: PointerEvent) => {
      pointerTypeRef.current = event.pointerType;
    };

    const handleTouchStart = (event: TouchEvent) => {
      pointerTypeRef.current = 'touch';
      handleHoldStart(event);
    };

    el.addEventListener('pointerdown', handlePointerDown);
    el.addEventListener('mousedown', handleHoldStart);
    el.addEventListener('touchstart', handleTouchStart);
    el.addEventListener('mouseup', handleHoldEnd);
    el.addEventListener('touchend', handleHoldEnd);
    el.addEventListener('mouseleave', handleHoldEnd);
    el.addEventListener('contextmenu', handleContextMenu);

    return () => {
      handleHoldEnd();
      el.removeEventListener('pointerdown', handlePointerDown);
      el.removeEventListener('mousedown', handleHoldStart);
      el.removeEventListener('touchstart', handleTouchStart);
      el.removeEventListener('mouseup', handleHoldEnd);
      el.removeEventListener('touchend', handleHoldEnd);
      el.removeEventListener('mouseleave', handleHoldEnd);
      el.removeEventListener('contextmenu', handleContextMenu);
    };
  }, [overlay]);

  return (
    <div
      ref={surfaceRef}
      className="flex flex-1 focus:ring-0 focus:outline-hidden"
      onClick={() => {
        if (speedupRef.current) return;
        if (pointerTypeRef.current !== 'mouse' && !uiShown) {
          playerControls.show();
          return;
        }
        togglePlayPause();
      }}
      onDoubleClick={() => {
        if (pointerTypeRef.current !== 'mouse' || miniPlayer) return;
        toggleFullscreen();
      }}
      tabIndex={0}
    />
  );
};

export default Gestures;
