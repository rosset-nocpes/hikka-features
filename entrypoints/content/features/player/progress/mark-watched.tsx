import MaterialSymbolsCheckRounded from '~icons/material-symbols/check-rounded';
import MaterialSymbolsUndoRounded from '~icons/material-symbols/undo-rounded';

import { fetchHikka, type HikkaContent } from '@/hooks/use-hikka';
import { NOTIFICATION_DURATION, notify } from '@/utils/notify';
import { plural } from '@/utils/plural';

import { queryClient } from '../../../core/query-client';
import { MARK_ASK_MS, MARK_RETRY_DELAYS_MS } from '../player.constants';
import { planMark, type WatchArgs } from './rules';
import {
  announceRead,
  deleteEntry,
  fetchEntry,
  HikkaApiError,
  saveEntry,
  type WatchEntry,
} from './watch-list';

export interface WatchedEpisode {
  slug: string;
  episode: number;
}

const EPISODES = { one: 'епізод', few: 'епізоди', many: 'епізодів' };

/** Questions already put to the user, which aren't repeated on every episode. */
const asked = new Set<string>();

/** Changes go one by one, each reading the entry the last one left. */
let queue: Promise<unknown> = Promise.resolve();
const enqueue = (change: () => Promise<void>) => {
  const result = queue.then(change);
  queue = result.catch(() => undefined);
  return result;
};

/** The entry's own fields, without the anime the API answers with. */
const argsOf = (entry: WatchEntry): WatchArgs => ({
  status: entry.status,
  episodes: entry.episodes,
  score: entry.score,
  rewatches: entry.rewatches,
  note: entry.note,
  start_date: entry.start_date,
  end_date: entry.end_date,
});

/** Puts back the progress from `before`, unless it changed again since. */
const undo = async (slug: string, episode: number, before?: WatchEntry) => {
  const entry = await fetchEntry(slug);
  if (entry?.episodes !== episode) return;
  if (!before) return deleteEntry(slug);
  await saveEntry(slug, {
    ...argsOf(entry),
    status: before.status,
    episodes: before.episodes,
    end_date: before.end_date,
  });
};

const notifySaved = (
  { slug, episode }: WatchedEpisode,
  { status }: WatchArgs,
  title: string,
  before?: WatchEntry,
) =>
  notify.success(
    status === 'completed' && before?.status !== 'completed'
      ? 'Аніме переглянуто'
      : `Епізод ${episode} переглянуто`,
    {
      id: `watched:${slug}`,
      description: title,
      // Brief, though it has an action: it covers the mini player's controls.
      duration: NOTIFICATION_DURATION,
      actions: [
        {
          label: 'Скасувати',
          icon: <MaterialSymbolsUndoRounded />,
          onClick: () =>
            enqueue(() => undo(slug, episode, before)).catch(
              (error: unknown) => {
                console.error(error);
                notify.error('Не вдалося скасувати', { description: title });
              },
            ),
        },
      ],
    },
  );

const ask = (
  watched: WatchedEpisode,
  title: string,
  before: WatchEntry | null,
) => {
  const { slug, episode } = watched;
  const id = `${before ? 'skipped' : 'untracked'}:${slug}`;
  if (asked.has(id)) return;
  asked.add(id);

  notify({
    id,
    title: before
      ? `Оновити прогрес до епізоду ${episode}?`
      : 'Додати аніме до списку?',
    description: before
      ? `«${title}»: зараз у списку ${before.episodes}`
      : `«${title}», переглянуто ${episode} ${plural(episode, EPISODES)}`,
    duration: MARK_ASK_MS,
    actions: [
      {
        label: before ? 'Оновити' : 'Додати',
        icon: <MaterialSymbolsCheckRounded />,
        primary: true,
        onClick: () => markWatched(watched, true),
      },
    ],
  });
};

const animeOf = (slug: string) =>
  queryClient.fetchQuery({
    queryKey: ['hikka', 'anime', slug],
    queryFn: () => fetchHikka<HikkaContent>(`anime/${slug}`),
    staleTime: Infinity,
  });

/** One try at it, from the entry as it is now: it may have changed anywhere. */
const mark = async (watched: WatchedEpisode, confirmed: boolean) => {
  const { slug, episode } = watched;
  const entry = await fetchEntry(slug);
  const anime = entry?.anime ?? (await animeOf(slug));
  const plan = planMark(entry, anime, episode);
  if (plan.action === 'skip') {
    announceRead(slug, entry);
    return;
  }

  const title = hikkaTitle(anime) ?? slug;
  if (plan.action === 'ask' && !confirmed) {
    ask(watched, title, entry);
    return;
  }
  await saveEntry(slug, plan.args);
  notifySaved(watched, plan.args, title, entry ?? undefined);
};

/** A dropped connection, or a server that is down, busy or silent. */
const isTemporary = (error: unknown) =>
  !(error instanceof HikkaApiError) || error.isTemporary;

const markWithRetries = async (watched: WatchedEpisode, confirmed: boolean) => {
  for (const delay of MARK_RETRY_DELAYS_MS) {
    try {
      return await mark(watched, confirmed);
    } catch (error) {
      if (!isTemporary(error)) throw error;
      await new Promise((resolve) => setTimeout(resolve, delay));
    }
  }
  return mark(watched, confirmed);
};

/**
 * Marks an episode watched in the user's list on hikka.io, whatever page is
 * open and whatever plays by then. `confirmed` once they agreed to a change
 * that is asked about first. Guests have no list, so nothing happens.
 */
export const markWatched = (watched: WatchedEpisode, confirmed = false) =>
  enqueue(() => markWithRetries(watched, confirmed)).catch((error: unknown) => {
    if (error instanceof HikkaApiError && error.isGuest) return;
    console.error(error);
    notify.error(`Не вдалося позначити епізод ${watched.episode}`, {
      id: `unmarked:${watched.slug}`,
      description: 'Перевірте з’єднання та спробуйте ще раз.',
      actions: [
        {
          label: 'Повторити',
          primary: true,
          // Not awaited: the notification closes once this settles, and would
          // take along the one another failure puts in its place.
          onClick: () => void markWatched(watched, confirmed),
        },
      ],
    });
  });
