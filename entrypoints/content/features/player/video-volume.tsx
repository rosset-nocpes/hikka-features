/** The video's volume, as scrolling over the player's bar changes it. */
import {
  BarVolume,
  createScrollVolume,
  VolumeStatus,
} from '@/components/media/scroll-volume';
import { useIFramePlayer } from '@/hooks/use-iframe-player';

/** How long the episode's player gets to report a level it was sent. */
const SETTLE_MS = 500;

const levelOf = ({ isMuted, volume }: { isMuted: boolean; volume: number }) =>
  isMuted ? 0 : volume;

/**
 * The level last sent: the next step of a scroll goes on from it, since the
 * player's reports come a few steps late.
 */
let sent = { level: 0, at: -Infinity };

export const videoVolume = createScrollVolume({
  getLevel: () =>
    performance.now() - sent.at < SETTLE_MS
      ? sent.level
      : levelOf(useIFramePlayer.getState()),
  setLevel: (level) => {
    sent = { level, at: performance.now() };
    const { isMuted, toggleMute, changeVolume } = useIFramePlayer.getState();
    if (isMuted && level > 0) toggleMute();
    changeVolume(level);
  },
});

/** Shows the level in the bar, and says it to screen readers. */
export const VideoVolume = () => {
  const level = useIFramePlayer(levelOf);
  return (
    <>
      <BarVolume volume={videoVolume} level={level} />
      <VolumeStatus volume={videoVolume} level={level} />
    </>
  );
};
