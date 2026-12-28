import { isHikkaUrl } from '@/constants/hikka';
import { BAKA_IN_UA_URL, MANGA_IN_UA_URL } from '@/constants/links';
import {
  type ExtensionCompatibilityState,
  watchCompatibility,
} from '@/utils/compatibility';
import { convex } from '@/utils/convex-client';
import { accountSession } from '@/utils/convex-session';
import {
  type BackgroundHandlers,
  type BackgroundMessage,
  isBackgroundMessage,
  type RemoteFetchResponse,
} from '@/utils/messaging';

const COMPATIBILITY_ALARM = 'extension-compatibility';

/** How long one attempt may take, body included: a reader site that hangs fails. */
const REMOTE_FETCH_TIMEOUT_MS = 10_000;
/** Pauses before retrying a GET that failed on the network, as ky did. */
const REMOTE_FETCH_RETRY_DELAYS_MS = [300, 600];

/** Origins the reader reads from, with the methods it uses there. */
const REMOTE_FETCH_ORIGINS = new Map<
  string,
  Set<BackgroundMessage<'remote-fetch'>['method']>
>([
  [MANGA_IN_UA_URL, new Set(['GET', 'POST'])],
  [BAKA_IN_UA_URL, new Set(['GET'])],
]);

export default defineBackground(() => {
  const hikkaContentTabs = new Set<number>();

  const syncAccount = () => void accountSession.sync();

  const handlers: BackgroundHandlers = {
    'hikka-content-loaded': (_, sender) => {
      if (sender.tab?.id !== undefined) hikkaContentTabs.add(sender.tab.id);
    },
    'hikka-content-unloaded': (_, sender) => {
      if (sender.tab?.id !== undefined) hikkaContentTabs.delete(sender.tab.id);
    },
    'hikka-content-status': (_, sender) =>
      sender.tab?.id !== undefined && hikkaContentTabs.has(sender.tab.id),
    'convex-auth': (request) => accountSession.run(request),
    // Live connections are kept by hikka.io tabs and the popup.
    'convex-token': ({ forceRefresh }, sender) =>
      fromHikkaPage(sender) || fromExtensionPage(sender)
        ? accountSession.lendToken(forceRefresh)
        : null,
    'record-sitting': ({ sitting }) => accountSession.recordSitting(sitting),
    'clear-history': () => accountSession.clearHistory(),
    login: (_, sender) => accountSession.login(sender.tab?.id),
    logout: () => accountSession.logout(),
    'hikka-viewer': ({ viewerId }, sender) => {
      if (fromHikkaPage(sender)) return accountSession.followHikka(viewerId);
    },
    'remote-fetch': (request, sender) => {
      if (!fromHikkaPage(sender))
        throw new Error('Remote fetch is not allowed');
      return remoteFetch(request);
    },
    'iframe-player-command': (command, sender) => {
      const tabId = sender.tab?.id;
      if (tabId === undefined) throw new Error('Not sent from a tab');
      void browser.tabs.sendMessage(tabId, command);
      return true;
    },
  };

  browser.runtime.onMessage.addListener((message: unknown, sender) => {
    if (!isBackgroundMessage(message, handlers)) return undefined;
    const handle = handlers[message.type] as (
      message: BackgroundMessage,
      sender: Browser.runtime.MessageSender,
    ) => unknown;
    return (async () => await handle(message, sender))();
  });

  void ensureCompatibilityAlarm();
  pollCompatibility();
  // Tabs store a recheck too, after a call failed.
  watchCompatibility((state) => void showCompatibility(state));
  browser.runtime.onStartup.addListener(syncAccount);
  // Updates and reloads skip onStartup.
  browser.runtime.onInstalled.addListener(syncAccount);
  browser.alarms.onAlarm.addListener((alarm) => {
    if (alarm.name !== COMPATIBILITY_ALARM) return;
    pollCompatibility();
    // Also retries a failed upload, which release notifications depend on.
    accountSession.syncTeamPriority().catch(console.error);
    accountSession.sendHistory().catch(console.error);
  });
  browser.tabs.onRemoved.addListener((tabId) => {
    hikkaContentTabs.delete(tabId);
    accountSession.onLoginTab(tabId, 'closed');
  });
  browser.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
    if (changeInfo.status === 'loading') hikkaContentTabs.delete(tabId);
    if (changeInfo.url) {
      accountSession.onLoginTab(tabId, { url: changeInfo.url });
    } else if (changeInfo.status === 'complete' && tab.url === undefined) {
      // Without host access the done page's URL is hidden too.
      accountSession.onLoginTab(tabId, 'loaded');
    }
  });
});

/** Stored so API calls stop once the backend drops this version. */
function pollCompatibility() {
  convex.refreshCompatibility().catch(console.error);
}

/**
 * Badges the toolbar icon while the backend no longer serves this build,
 * and asks the browser to fetch the update it would install on its own.
 */
async function showCompatibility(state?: ExtensionCompatibilityState) {
  const unsupported = state?.status === 'unsupported';
  // Firefox builds are still on Manifest V2.
  const action = browser.action ?? browser.browserAction;
  await action.setBadgeText({ text: unsupported ? '!' : '' });
  if (!unsupported) return;
  await action.setBadgeBackgroundColor({ color: '#dc2626' });
  // Chrome only; it installs the update once the extension is idle.
  await browser.runtime.requestUpdateCheck?.().catch(console.error);
}

async function ensureCompatibilityAlarm() {
  if (!(await browser.alarms.get(COMPATIBILITY_ALARM))) {
    await browser.alarms.create(COMPATIBILITY_ALARM, {
      delayInMinutes: 1,
      periodInMinutes: 60,
    });
  }
}

/** The popup or another page of this extension, not a content script. */
function fromExtensionPage(sender: Browser.runtime.MessageSender) {
  return (
    sender.id === browser.runtime.id &&
    !!sender.url?.startsWith(browser.runtime.getURL('/'))
  );
}

/** Whether the message comes from hikka.io's page, not one of its frames. */
function fromHikkaPage(sender: Browser.runtime.MessageSender) {
  if (sender.frameId !== 0 || !sender.url) return false;
  return isHikkaUrl(sender.url);
}

async function remoteFetch(
  request: BackgroundMessage<'remote-fetch'>,
): Promise<RemoteFetchResponse> {
  const url = new URL(request.url);
  const allowedMethods = REMOTE_FETCH_ORIGINS.get(url.origin);

  if (
    !allowedMethods?.has(request.method) ||
    (request.body?.length ?? 0) > 32_768
  ) {
    throw new Error('Remote fetch is not allowed');
  }

  const headers = new Headers();
  if (url.origin === MANGA_IN_UA_URL) {
    headers.set('X-Requested-With', 'XMLHttpRequest');
  }
  if (request.method === 'POST') {
    headers.set(
      'Content-Type',
      'application/x-www-form-urlencoded;charset=UTF-8',
    );
  }

  const attempt = async (): Promise<RemoteFetchResponse> => {
    const signal = AbortSignal.timeout(REMOTE_FETCH_TIMEOUT_MS);
    const response = await fetch(url, {
      method: request.method,
      headers,
      body: request.method === 'POST' ? request.body : undefined,
      credentials: 'omit',
      signal,
    });
    return {
      ok: response.ok,
      status: response.status,
      statusText: response.statusText,
      body: await response.text(),
    };
  };

  for (const delay of request.method === 'GET'
    ? REMOTE_FETCH_RETRY_DELAYS_MS
    : []) {
    try {
      return await attempt();
    } catch (error) {
      // Only a dropped connection; a timeout already took long enough.
      if (!(error instanceof TypeError)) throw error;
      await new Promise((resolve) => setTimeout(resolve, delay));
    }
  }
  return attempt();
}
