import {
  HYDRATED_ATTRIBUTE,
  HYDRATION_TIMEOUT_MS,
  NAVIGATE_EVENT,
  NAVIGATED_EVENT,
  ownPageRoute,
  PAGE_READY_ATTRIBUTE,
  ROUTER_READY_ATTRIBUTE,
  WATCH_PROGRESS_EVENT,
  WATCH_SAVED_EVENT,
} from '@/utils/hikka-router';

/** The parts of hikka.io's TanStack router this script uses. */
interface Router {
  navigate: (options: Record<string, unknown>) => Promise<void>;
  subscribe: (event: 'onResolved', listener: () => void) => () => void;
  options: { context?: { queryClient?: SiteQueryClient } };
}

/** A request the site keeps; its key names it and what it is for. */
interface SiteQuery {
  queryKey: readonly unknown[];
  state: { data?: unknown; dataUpdatedAt?: number };
}

/** The parts of the site's TanStack Query client this script uses. */
interface SiteQueryClient {
  getQueryCache: () => {
    getAll: () => SiteQuery[];
    subscribe: (listener: (event: { query: SiteQuery }) => void) => () => void;
  };
  invalidateQueries: (filters: {
    predicate: (query: SiteQuery) => boolean;
    refetchType?: 'none';
  }) => Promise<void>;
}

/** The site's requests that show the user's list entries beside others. */
const WATCH_EMBED_QUERIES = new Set([
  'searchAnime',
  'animeSchedule',
  'animeRecommendations',
  'characterAnime',
  'personAnime',
  'contentFranchise',
  'favouriteList',
  'getCollection',
  'getCollections',
  'userWatchStats',
  'userHistory',
]);

const siteQueryOf = ({ queryKey }: SiteQuery) => {
  const key = queryKey[0] as
    | { _id?: string; path?: { slug?: string } }
    | undefined;
  return { id: key?._id ?? '', slug: key?.path?.slug };
};

/** The site sends a "+1" or a rating half a second after the last click. */
const EDIT_SENT_MS = 700;

/**
 * The user's last "+1" or rating of `slug` on the page. The site keeps it
 * after sending it, showing it over the entry and saving its episode count
 * again with the next click, which would undo what the extension saved
 * since. Returns what lets go of it, unless the user has clicked again.
 */
function heldEdits(slug: string) {
  const key = reactRootKey();
  const root = key && rootFiber(key);
  const drops: (() => void)[] = [];
  for (const fiber of root ? fibersOf(root) : []) {
    let hook: Hook | null | undefined = fiber.memoizedState;
    for (; hook && typeof hook === 'object'; hook = hook.next) {
      const edit = hook.memoizedState;
      const dispatch = hook.queue?.dispatch;
      if (
        dispatch &&
        edit &&
        typeof edit === 'object' &&
        (edit as { slug?: unknown }).slug === slug &&
        // A title's page and the home page's tracker.
        ('extraArgs' in edit || 'args' in edit)
      ) {
        drops.push(() =>
          dispatch((current) => (current === edit ? null : current)),
        );
      }
    }
  }
  return () => drops.forEach((drop) => drop());
}

/**
 * Keeps the user's anime list the same on the site and in the extension:
 * tells the content script their progress as the site learns it, and has the
 * site load again what an entry the extension changed shows in.
 */
function syncWatchList(client: SiteQueryClient) {
  // The cache reports far more than loads. By when it loaded, not by what:
  // the extension may have changed the entry since the same answer came.
  const reported = new Map<string, number>();
  const report = (query: SiteQuery) => {
    const { id, slug } = siteQueryOf(query);
    const { data, dataUpdatedAt = 0 } = query.state;
    // An anime outside the list is null.
    if (id !== 'watchGet' || !slug || data === undefined) return;
    const episodes = (data as { episodes?: number } | null)?.episodes ?? 0;
    if (reported.get(slug) === dataUpdatedAt) return;
    reported.set(slug, dataUpdatedAt);
    document.dispatchEvent(
      new CustomEvent(WATCH_PROGRESS_EVENT, {
        detail: JSON.stringify({ slug, episodes }),
      }),
    );
  };
  const cache = client.getQueryCache();
  cache.getAll().forEach(report);
  cache.subscribe(({ query }) => report(query));

  document.addEventListener(WATCH_SAVED_EVENT, (event) => {
    const { detail } = event as CustomEvent<unknown>;
    if (typeof detail !== 'string') return;
    const saved = JSON.parse(detail) as { slug: string };
    const dropEdits = heldEdits(saved.slug);
    const reloaded = client.invalidateQueries({
      predicate: (query) => {
        const { id, slug } = siteQueryOf(query);
        return (
          id === 'userWatchList' || (id === 'watchGet' && slug === saved.slug)
        );
      },
    });
    const sent = new Promise((resolve) => setTimeout(resolve, EDIT_SENT_MS));
    void Promise.allSettled([reloaded, sent]).then(dropEdits);
    // Long lists, as the site does: only once they are next opened.
    void client.invalidateQueries({
      predicate: (query) => WATCH_EMBED_QUERIES.has(siteQueryOf(query).id),
      refetchType: 'none',
    });
  });
}

/** How long to wait for the site to start its router. */
const ROUTER_TIMEOUT_MS = 5_000;

const findRouter = async () => {
  for (let waited = 0; waited < ROUTER_TIMEOUT_MS; waited += 100) {
    const router = (window as { __TSR_ROUTER__?: Router }).__TSR_ROUTER__;
    if (router) return router;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  return undefined;
};

/** How often to look whether the site has hydrated. */
const HYDRATION_POLL_MS = 25;
/** How long after the page has loaded React may take to show up at all. */
const REACT_ROOT_GRACE_MS = 2_000;

/** A `useState` of a component's, among its other hooks. */
interface Hook {
  memoizedState?: unknown;
  queue?: { dispatch?: (update: (value: unknown) => unknown) => void } | null;
  next?: Hook | null;
}

/** A component or element React keeps, in its own words. */
interface Fiber {
  child?: Fiber | null;
  sibling?: Fiber | null;
  memoizedState?:
    | (Hook & { isDehydrated?: boolean; dehydrated?: unknown })
    | null;
}

const reactRootKey = () =>
  Object.keys(document).find((name) => name.startsWith('__reactContainer$'));

const rootFiber = (key: string) =>
  (document as unknown as Record<string, { stateNode?: { current?: Fiber } }>)[
    key
  ]?.stateNode?.current;

function* fibersOf(root: Fiber) {
  const stack = [root];
  while (stack.length) {
    const fiber = stack.pop()!;
    yield fiber;
    if (fiber.sibling) stack.push(fiber.sibling);
    if (fiber.child) stack.push(fiber.child);
  }
}

/**
 * Whether React has hydrated the site's server HTML: the root, and every
 * Suspense boundary (route content streams in behind them). Read from
 * React's internals, which only this world sees; undefined once they don't
 * look as expected, so the caller stops waiting.
 */
function hydrationPending(loadedFor: number): boolean | undefined {
  const key = reactRootKey();
  // React mounts from a module script; well after the page has loaded, it isn't coming.
  if (!key) return loadedFor < REACT_ROOT_GRACE_MS ? true : undefined;
  const current = rootFiber(key);
  const isDehydrated = current?.memoizedState?.isDehydrated;
  if (!current || typeof isDehydrated !== 'boolean') return undefined;
  if (isDehydrated) return true;
  for (const fiber of fibersOf(current)) {
    // A dehydrated Suspense boundary keeps its server HTML's comment node here.
    if (fiber.memoizedState?.dehydrated instanceof Node) return true;
  }
  return false;
}

/** Marks `<html>` once the site has hydrated, or after a while regardless. */
function markHydrated(root: HTMLElement) {
  const started = Date.now();
  let loadedAt: number | undefined;
  const check = () => {
    const now = Date.now();
    if (document.readyState === 'complete') loadedAt ??= now;
    if (
      hydrationPending(loadedAt === undefined ? 0 : now - loadedAt) === true &&
      now - started < HYDRATION_TIMEOUT_MS
    ) {
      setTimeout(check, HYDRATION_POLL_MS);
      return;
    }
    root.setAttribute(HYDRATED_ATTRIBUTE, '');
  };
  check();
}

/**
 * Runs in hikka.io's own JavaScript world, injected by the content script.
 * hikka.io answers paths it doesn't know, like the extension's pages, with a
 * bare 404 page. Its router can show another route under any URL (route
 * masking), so each of them shows one of the site's (`ownPageRoute`), with
 * the site's navbar and footer, which the content script then fills in.
 */
export default defineUnlistedScript(async () => {
  const root = document.documentElement;
  markHydrated(root);
  const router = await findRouter();
  if (!router) {
    root.setAttribute(PAGE_READY_ATTRIBUTE, '');
    return;
  }

  const navigate = (href: string, replace: boolean) => {
    const url = new URL(href, location.origin);
    const path = url.pathname + url.search;
    const route = ownPageRoute(url.pathname);
    return route
      ? router.navigate({
          to: route,
          replace,
          // Every team page is the same route underneath, and a title's
          // recommendations are its authors' route; the router skips a
          // navigation that changes only the mask, so the state differs.
          state: { hikkaFeaturesPage: path },
          // Reloads ask the server for the masked path, which this answers again.
          mask: { to: path, unmaskOnReload: false },
        })
      : router.navigate({ href: path + url.hash, replace });
  };

  document.addEventListener(NAVIGATE_EVENT, (event) => {
    const { detail } = event as CustomEvent<unknown>;
    if (typeof detail !== 'string') return;
    const { href, replace } = JSON.parse(detail) as {
      href: string;
      replace?: boolean;
    };
    void navigate(href, !!replace).catch(() => location.assign(href));
  });
  router.subscribe('onResolved', () =>
    document.dispatchEvent(new Event(NAVIGATED_EVENT)),
  );
  root.setAttribute(ROUTER_READY_ATTRIBUTE, '');

  const siteQueries = router.options.context?.queryClient;
  if (siteQueries) syncWatchList(siteQueries);

  // A page of the extension's opened directly: the server sent its 404 page.
  if (ownPageRoute(location.pathname) && !document.querySelector('main')) {
    await navigate(location.pathname + location.search, true).catch(
      () => undefined,
    );
  }
  root.setAttribute(PAGE_READY_ATTRIBUTE, '');
});
