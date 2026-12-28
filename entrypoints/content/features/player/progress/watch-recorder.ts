import { useIFramePlayer } from '@/hooks/use-iframe-player';

import { SittingRecorder } from '../../../core/sitting-recorder';
import { usePlayer } from '../context/player-context';
import { useWatchTogether } from '../watch-together/use-watch-together';
import { isWatched } from './rules';

/** Keeps what the open player plays for the year's recap. */
export const watchRecorder = new SittingRecorder((seconds) => {
  const { slug, team, provider, currentEpisode } = usePlayer.getState();
  if (!slug || !team || !provider || !currentEpisode) return undefined;

  const { isPlaying, isBuffering, adInProgress, currentTime, duration } =
    useIFramePlayer.getState();
  const { room } = useWatchTogether.getState();
  return {
    subject: {
      type: 'anime',
      slug,
      episode: currentEpisode.episode,
      ...(!team.unnamed && { team: { key: team.key, title: team.title } }),
      translationType: team.translationType,
      provider,
    },
    active: isPlaying && !isBuffering && !adInProgress,
    finished: isWatched({ time: currentTime, duration, played: seconds }),
    companions: room?.members.flatMap(({ id, self }) => (self ? [] : [id])),
  };
});
