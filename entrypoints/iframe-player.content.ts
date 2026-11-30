import type { IFramePlayerBridgeClass } from '@/integrations/iframe-player/bridge';

import { isHikkaUrl } from '@/constants/hikka';
import { IFRAME_PLAYER_MATCHES } from '@/integrations/iframe-player/matches';
import { findIFramePlayerBridge } from '@/integrations/iframe-player/registry';
import { sendToBackground } from '@/utils/messaging';

const PLAYER_DETECTION_TIMEOUT_MS = 15_000;

export default defineContentScript({
  matches: IFRAME_PLAYER_MATCHES,
  allFrames: true,
  runAt: 'document_start',
  async main(ctx) {
    if (window.parent === window) return;

    if (!embeddedByHikka() && !(await isHikkaContentLoaded())) return;
    if (!(await isPlayerIFrame(ctx))) return;

    const player = await findPlayer(ctx);
    if (!player) return;

    const { Bridge, video } = player;

    const style = document.createElement('style');
    style.textContent = Bridge.styles;
    (document.head ?? document.documentElement).appendChild(style);
    ctx.onInvalidated(() => style.remove());

    const bridge = new Bridge(video);
    bridge.start();
    ctx.onInvalidated(() => bridge.destroy());
  },
});

interface DetectedPlayer {
  Bridge: IFramePlayerBridgeClass;
  video: HTMLVideoElement;
}

const detectPlayer = (): DetectedPlayer | null => {
  for (const video of document.querySelectorAll<HTMLVideoElement>('video')) {
    const Bridge = findIFramePlayerBridge(video);
    if (Bridge) return { Bridge, video };
  }

  return null;
};

const findPlayer = async (ctx: {
  onInvalidated: (callback: () => void) => void;
}) => {
  const existingPlayer = detectPlayer();
  if (existingPlayer) return existingPlayer;

  return new Promise<DetectedPlayer | null>((resolve) => {
    const observer = new MutationObserver(() => {
      const player = detectPlayer();
      if (player) finish(player);
    });

    const timeout = window.setTimeout(
      () => finish(null),
      PLAYER_DETECTION_TIMEOUT_MS,
    );

    const finish = (player: DetectedPlayer | null) => {
      window.clearTimeout(timeout);
      observer.disconnect();
      resolve(player);
    };

    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['class'],
      childList: true,
      subtree: true,
    });
    ctx.onInvalidated(() => finish(null));
  });
};

const isPlayerIFrame = (ctx: {
  onInvalidated: (callback: () => void) => void;
}) =>
  new Promise<boolean>((resolve) => {
    const channel = new MessageChannel();
    const timeout = window.setTimeout(
      () => finish(false),
      PLAYER_DETECTION_TIMEOUT_MS,
    );

    const finish = (isPlayer: boolean) => {
      window.clearTimeout(timeout);
      channel.port1.close();
      resolve(isPlayer);
    };

    channel.port1.onmessage = ({ data }) => finish(data === true);
    ctx.onInvalidated(() => finish(false));
    window.parent.postMessage('hikka-features-player-check', '*', [
      channel.port2,
    ]);
  });

const embeddedByHikka = () =>
  isHikkaUrl(location.ancestorOrigins?.[0] ?? '') ||
  isHikkaUrl(document.referrer);

const isHikkaContentLoaded = async () =>
  (await sendToBackground('hikka-content-status').catch(() => false)) === true;
