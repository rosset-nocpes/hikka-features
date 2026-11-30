import type { WidgetPlacement } from '@/hooks/use-settings';

type Features = ReturnType<typeof useSettings.getState>['features'];

const isWidgetPlacement = (settings: object): settings is WidgetPlacement =>
  'side' in settings && 'after' in settings && 'before' in settings;

/**
 * Where the user put the extension's own homepage widgets: they show again,
 * in the same places.
 */
const widgetPlacements = (features: Features, defaults: Features) =>
  Object.fromEntries(
    Object.entries(defaults)
      .filter(([, settings]) => isWidgetPlacement(settings))
      .map(([name, settings]) => {
        const { side, after, before } = features[
          name as keyof Features
        ] as WidgetPlacement;
        return [name, { ...settings, side, after, before }];
      }),
  ) as Partial<Features>;

/**
 * Sets every feature back to its defaults, except developer options and what
 * the user has made rather than switched: favourite teams, the team priority
 * (which the account keeps as well) and where the extension's homepage
 * widgets were put.
 */
export const resetPreferences = () => {
  const { features } = useSettings.getState();
  const defaults = useSettings.getInitialState().features;
  const { favoriteTeams, teamPriority, teamPriorityTranslation } =
    features.player;
  useSettings.setState({
    features: {
      ...defaults,
      ...widgetPlacements(features, defaults),
      player: {
        ...defaults.player,
        favoriteTeams,
        teamPriority,
        teamPriorityTranslation,
      },
      devOptions: features.devOptions,
    },
  });
};

/**
 * Resets every feature's settings, except developer options. The team
 * priority syncs as if for the first time, which keeps the account's order
 * rather than pushing the empty default over it.
 */
export const resetSettings = () => {
  const { features } = useSettings.getState();
  useSettings.setState({
    teamPrioritySyncedAt: 0,
    features: {
      ...useSettings.getInitialState().features,
      devOptions: features.devOptions,
    },
  });
};
