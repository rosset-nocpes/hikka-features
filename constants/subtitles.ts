import type {
  SubtitleBackground,
  SubtitleColor,
  SubtitleRenderer,
  SubtitleSize,
} from '@/hooks/use-settings';

/** The subtitles' looks, as the player's menu and the popup offer them. */
export const SUBTITLE_SIZES = [
  { value: 'small', label: 'Малий', scale: 0.8 },
  { value: 'medium', label: 'Звичайний', scale: 1 },
  { value: 'large', label: 'Великий', scale: 1.25 },
  { value: 'huge', label: 'Величезний', scale: 1.5 },
] as const satisfies readonly {
  value: SubtitleSize;
  label: string;
  scale: number;
}[];

export const SUBTITLE_COLORS = [
  { value: 'white', label: 'Білий', color: '#ffffff' },
  { value: 'yellow', label: 'Жовтий', color: '#ffe14d' },
  { value: 'cyan', label: 'Блакитний', color: '#8ee8ff' },
] as const satisfies readonly {
  value: SubtitleColor;
  label: string;
  color: string;
}[];

export const SUBTITLE_BACKGROUNDS = [
  { value: 'outline', label: 'Контур' },
  { value: 'shadow', label: 'Тінь' },
  { value: 'box', label: 'Плашка' },
] as const satisfies readonly { value: SubtitleBackground; label: string }[];

/**
 * How ASS subtitles are drawn: by libass, as players draw them, the looks
 * above on their dialogue only; or by the overlay, like other files.
 */
export const SUBTITLE_RENDERERS = [
  { value: 'libass', label: 'Точний' },
  { value: 'simple', label: 'Спрощений' },
] as const satisfies readonly { value: SubtitleRenderer; label: string }[];
