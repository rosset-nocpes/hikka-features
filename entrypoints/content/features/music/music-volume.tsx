/** The music's volume: its own controls, and scrolling over the player. */
import {
  MediaButton,
  VolumeIcon,
  VolumeSlider,
} from '@/components/media/controls';
import {
  BarVolume,
  createScrollVolume,
  percentOf,
  useVolumeShown,
  VolumeStatus,
} from '@/components/media/scroll-volume';

import { useMusic } from './use-music';

const levelOf = ({ muted, volume }: { muted: boolean; volume: number }) =>
  muted ? 0 : volume;

const useLevel = () => useMusic(levelOf);

export const musicVolume = createScrollVolume({
  getLevel: () => levelOf(useMusic.getState()),
  setLevel: (level) => useMusic.getState().setVolume(level),
});

export const MusicVolumeStatus = () => (
  <VolumeStatus volume={musicVolume} level={useLevel()} />
);

export const MusicBarVolume = () => (
  <BarVolume volume={musicVolume} level={useLevel()} />
);

/** The full player's volume: a mute button and a slider, the level over it. */
export const VolumeControl = () => {
  const level = useLevel();
  const setVolume = useMusic((state) => state.setVolume);
  const toggleMute = useMusic((state) => state.toggleMute);
  const shown = useVolumeShown(musicVolume);
  const silent = level === 0;
  return (
    <>
      <MediaButton
        label={silent ? 'Увімкнути звук' : 'Вимкнути звук'}
        className="text-muted-foreground -ml-1.5"
        onClick={toggleMute}
      >
        <VolumeIcon silent={silent} volume={level} />
      </MediaButton>
      <div className="group/volume relative min-w-0 flex-1">
        <span
          aria-hidden
          className={cn(
            'pointer-events-none absolute -top-1.5 -translate-x-1/2 text-xs leading-4 font-semibold tabular-nums opacity-0 transition-opacity duration-150 ease-out group-hover/volume:opacity-100 group-has-focus-visible/volume:opacity-100 group-has-data-dragging/volume:opacity-100',
            shown && 'opacity-100',
          )}
          style={{ left: `clamp(1rem, ${level * 100}%, 100% - 1rem)` }}
        >
          {percentOf(level)}
        </span>
        {/* In the text's colour: the accent is the track's progress. */}
        <div className="[--primary:var(--foreground)]">
          <VolumeSlider
            volume={level}
            onChange={setVolume}
            grows
            held={shown}
          />
        </div>
      </div>
    </>
  );
};
