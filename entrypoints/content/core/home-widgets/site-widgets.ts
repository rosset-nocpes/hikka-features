import { useSettings, type WidgetPlacement } from '@/hooks/use-settings';

export type { WidgetPlacement };

export type Side = WidgetPlacement['side'];

/**
 * hikka.io's homepage widgets by the slug its layout uses: the id of the
 * element each renders, and its name in the layout dialog.
 */
export const SITE_WIDGETS = {
  profile: { id: 'sidebar-profile', title: 'Профіль' },
  list: { id: 'sidebar-list-stats', title: 'Список' },
  ongoings: { id: 'ongoings', title: 'Онґоїнґи' },
  tracker: { id: 'tracker', title: 'Дивлюсь/читаю' },
  history: { id: 'history', title: 'Активність' },
  schedule: { id: 'calendar', title: 'Календар' },
  feed: { id: 'feed-widget', title: 'Стрічка' },
  collections: { id: 'collections', title: 'Колекції' },
  articles: { id: 'articles', title: 'Статті' },
} satisfies Record<string, { id: string; title: string }>;

type SiteWidgetSlug = keyof typeof SITE_WIDGETS;

const isSiteWidget = (slug: string): slug is SiteWidgetSlug =>
  Object.hasOwn(SITE_WIDGETS, slug);

/** Laid out, i.e. not inside something with `display: none`. */
export const isShown = (element: Element | null | undefined) =>
  !!element && element.getClientRects().length > 0;

export const shown = (selector: string) =>
  Array.from(document.querySelectorAll(selector)).find(isShown);

/**
 * The shown copy of a widget, the site's or the extension's (by its id, its
 * host's tag): the page renders sidebars twice for widths.
 */
export const shownWidget = (slug: string | null) => {
  if (!slug) return undefined;
  return isSiteWidget(slug)
    ? shown(`[id="${SITE_WIDGETS[slug].id}"]`)
    : Array.from(document.getElementsByTagName(slug)).find(isShown);
};

export const slugByTitle = (title: string | null | undefined) =>
  Object.entries(SITE_WIDGETS).find(
    ([, widget]) => widget.title === title?.trim(),
  )?.[0];

/** Where the site moves a widget whose column the layout doesn't have. */
const SIDE_FALLBACK: Record<Side, Side[]> = {
  left: ['right', 'center'],
  center: ['right', 'left'],
  right: ['center', 'left'],
};

export const resolveSide = (side: Side, sides: Side[]) =>
  sides.includes(side)
    ? side
    : (SIDE_FALLBACK[side].find((fallback) => sides.includes(fallback)) ??
      sides[0]);

type Features = ReturnType<typeof useSettings.getState>['features'];

/** The settings of features that keep a widget's placement. */
export type WidgetSettingsKey = {
  [K in keyof Features]: Features[K] extends WidgetPlacement ? K : never;
}[keyof Features];

/** The placements, by any of those settings (none until a widget adds its). */
const placements = () =>
  useSettings.getState().features as unknown as Record<
    WidgetSettingsKey,
    WidgetPlacement
  >;

export const readPlacement = (key: WidgetSettingsKey): WidgetPlacement =>
  placements()[key];

export const savePlacement = (
  key: WidgetSettingsKey,
  patch: Partial<WidgetPlacement>,
) =>
  (
    useSettings.getState().updateFeatureSettings as (
      name: WidgetSettingsKey,
      settings: Partial<WidgetPlacement>,
    ) => void
  )(key, patch);

export const defaultPlacement = (key: WidgetSettingsKey): WidgetPlacement =>
  (
    useSettings.getInitialState().features as unknown as Record<
      WidgetSettingsKey,
      WidgetPlacement
    >
  )[key];
