/**
 * Network calls as hikka.io makes them. Firefox sends a content script's
 * requests as the extension's (no `Origin` over HTTP, `Origin: null` over
 * WebSockets), which some servers refuse: AnimeThemes' API fails them, and
 * the backend only accepts hikka.io and the extension itself. So content
 * scripts there go through the page's own `fetch` and `WebSocket`; Chrome
 * already sends them as the page. Elsewhere (the background, the popup) these
 * are the plain globals.
 */

/** Firefox's own globals in a content script. */
interface FirefoxContentScope {
  content?: Window & typeof globalThis;
  cloneInto?: <T>(value: T, target: object) => T;
}

const firefoxPage = () => {
  const { content, cloneInto } = globalThis as FirefoxContentScope;
  return content?.fetch && cloneInto ? { content, cloneInto } : undefined;
};

/**
 * `fetch` as the page. The response is copied into the content script's own
 * `Response`: the page's objects are only partly readable from here, so a
 * caller's `response.json()` would hand back an Xray-wrapped value.
 */
export const pageFetch: typeof fetch = async (input, init) => {
  const page = firefoxPage();
  if (!page || input instanceof Request) return fetch(input, init);
  const response = await page.content.fetch(
    String(input),
    init && page.cloneInto(init, page.content),
  );
  return new Response(await response.text(), {
    status: response.status,
    statusText: response.statusText,
    headers: {
      'Content-Type': response.headers.get('Content-Type') ?? 'text/plain',
    },
  });
};

/** The page's `WebSocket` in a Firefox content script, else undefined. */
export const pageWebSocket = (): typeof WebSocket | undefined =>
  firefoxPage()?.content.WebSocket;
