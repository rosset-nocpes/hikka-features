import type { FC } from 'react';

import { MediaProgress } from '@/components/media/progress';

import { useMusic } from './use-music';

interface Props {
  timesBelow?: boolean;
  className?: string;
}

/** The track's progress. On its own, so the time doesn't render the whole view. */
const MusicProgress: FC<Props> = (props) => (
  <MediaProgress
    {...props}
    currentTime={useMusic((state) => state.currentTime)}
    duration={useMusic((state) => state.duration)}
    bufferedTime={useMusic((state) => state.bufferedTime)}
    loading={useMusic((state) => state.loading)}
    seek={useMusic((state) => state.seek)}
  />
);

export default MusicProgress;
