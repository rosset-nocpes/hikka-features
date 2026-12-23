import { queryOptions, useQuery } from '@tanstack/react-query';

import type { HikkaContent } from '@/hooks/use-hikka';

import { HIKKA_API_URL } from '@/constants/hikka';
import { WATCH_PROGRESS_EVENT, WATCH_SAVED_EVENT } from '@/utils/hikka-router';
import { hikkaViewerQuery } from '@/utils/hikka-viewer';
import { pageFetch } from '@/utils/page-network';

import type { WatchArgs } from './rules';

import { queryClient } from '../../../core/query-client';
import { WATCH_LIST_TIMEOUT_MS } from '../player.constants';

/**
 * The user's anime list on hikka.io, by the API the site itself uses and as
 * whoever is signed in there, so it works for any anime from any page.
 */

export interface WatchEntry extends WatchArgs {
  anime: HikkaContent;
}

export class HikkaApiError extends Error {
  constructor(
    readonly status: number,
    /** Hikka's own, as `auth:missing_token`. */
    readonly code?: string,
  ) {
    super(`Hikka request failed: ${status} ${code ?? ''}`);
  }

  /** Nobody is signed in to hikka.io, or their session ended. */
  get isGuest() {
    return !!this.code?.startsWith('auth:');
  }

  /** Not Hikka's answer to the request itself, so another try may pass. */
  get isTemporary() {
    return this.status === 429 || this.status >= 500;
  }
}

const send = async (slug: string, method: string, args?: WatchArgs) => {
  const response = await pageFetch(
    `${HIKKA_API_URL}/watch/${encodeURIComponent(slug)}`,
    {
      method,
      cache: 'no-store',
      credentials: 'include',
      // A change still goes out when the user leaves the page.
      keepalive: method !== 'GET',
      ...(args && {
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(args),
      }),
    },
  );
  // An entry that can't be read throws too, rather than look like none.
  if (response.ok) return (await response.json()) as unknown;
  const body = (await response.json().catch(() => undefined)) as
    | { code?: string }
    | undefined;
  throw new HikkaApiError(response.status, body?.code);
};

/** `send`, given up on after a while; an `AbortSignal` can't reach Firefox's page. */
const request = async (slug: string, method: string, args?: WatchArgs) => {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () => reject(new Error(`Hikka did not answer: ${method}`)),
      WATCH_LIST_TIMEOUT_MS,
    );
  });
  try {
    return await Promise.race([send(slug, method, args), timeout]);
  } finally {
    clearTimeout(timer);
  }
};

/**
 * `slug`'s entry as it is now, or null when it isn't in the list. Anything
 * else throws: saving replaces the whole entry, so one that couldn't be read
 * must never pass for a missing one.
 */
export const fetchEntry = async (slug: string) => {
  try {
    return (await request(slug, 'GET')) as WatchEntry;
  } catch (error) {
    if (error instanceof HikkaApiError && error.code === 'watch:not_found') {
      return null;
    }
    throw error;
  }
};

const progressKey = (slug?: string) => ['watch-progress', slug];

/** Episodes of `slug` the user watched; hikka.io's own changes update it. */
const progressQuery = (slug?: string) =>
  queryOptions({
    queryKey: progressKey(slug),
    queryFn: async () => {
      // Guests have no list to ask for.
      if ((await queryClient.ensureQueryData(hikkaViewerQuery)) === null) {
        return 0;
      }
      return (await fetchEntry(slug!))?.episodes ?? 0;
    },
    enabled: !!slug,
  });

// By key, as progress is also set before anything asks for it. Kept for the
// page's life: the player goes on where nothing on the page shows progress.
queryClient.setQueryDefaults(progressKey().slice(0, 1), {
  retry: false,
  staleTime: Infinity,
  gcTime: Infinity,
});

const setProgress = (slug: string, episodes: number) =>
  queryClient.setQueryData<number>(progressKey(slug), episodes);

/** Episodes of `slug` the user watched, 0 until known. */
export const progressOf = (slug?: string) =>
  queryClient.getQueryData<number>(progressKey(slug)) ?? 0;

export const useWatchProgress = (slug?: string) =>
  useQuery(progressQuery(slug));

/** Shows a change to `slug`'s entry in the player and on hikka.io's page. */
const announce = (slug: string, episodes: number) => {
  setProgress(slug, episodes);
  document.dispatchEvent(
    new CustomEvent(WATCH_SAVED_EVENT, { detail: JSON.stringify({ slug }) }),
  );
};

/** The same for an entry read again, if it changed elsewhere meanwhile. */
export const announceRead = (slug: string, entry: WatchEntry | null) => {
  const episodes = entry?.episodes ?? 0;
  if (progressOf(slug) !== episodes) announce(slug, episodes);
};

export const saveEntry = async (slug: string, args: WatchArgs) => {
  await request(slug, 'PUT', args);
  announce(slug, args.episodes);
};

export const deleteEntry = async (slug: string) => {
  await request(slug, 'DELETE');
  announce(slug, 0);
};

// The user's progress as hikka.io's page loads or changes it.
document.addEventListener(WATCH_PROGRESS_EVENT, (event) => {
  const { detail } = event as CustomEvent<unknown>;
  if (typeof detail !== 'string') return;
  const { slug, episodes } = JSON.parse(detail) as {
    slug: string;
    episodes: number;
  };
  setProgress(slug, episodes);
});
