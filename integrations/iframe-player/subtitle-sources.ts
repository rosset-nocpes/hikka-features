/**
 * The subtitle files a provider's player page names, which the bridge loads
 * itself (see `subtitle-format.ts`) so the overlay can draw them its way.
 * Runs in the player's frame.
 */

export interface SubtitleSource {
  label: string;
  /** Where to fetch it from, tried in turn. */
  urls: string[];
}

interface ListedSubtitles {
  label: string;
  url: string;
}

/** As the players read their `subtitle` option: "[label]url,[label]url", or one url. */
export const parseSubtitleList = (value: string): ListedSubtitles[] => {
  const sources = [
    ...value.matchAll(/\[([^\]]+)\]\s*(https?:\/\/[^,[\s]+)/g),
  ].map(([, label, url]) => ({ label: label!.trim(), url: url! }));
  if (sources.length) return sources;
  return /^https?:\/\/\S+$/.test(value.trim())
    ? [{ label: 'Субтитри', url: value.trim() }]
    : [];
};

const inlineScripts = () =>
  Array.from(
    document.querySelectorAll<HTMLScriptElement>('script:not([src])'),
    (script) => script.textContent ?? '',
  );

const base64Bytes = (value: string) =>
  Uint8Array.from(atob(value), (char) => char.charCodeAt(0));

const unique = (sources: ListedSubtitles[]) =>
  sources.filter(
    (source, index) =>
      sources.findIndex(({ url }) => url === source.url) === index,
  );

// --- Moon ---

/**
 * Moon's setup script, under two XOR layers: an outer blob whose byte 0
 * seeds a rolling XOR with the 32-byte key after it, and strings inside it
 * XOR-ed with a short key given in plain text (`var k="…"`). The skip worker
 * reads the video the same way (features-backend `skip-worker/moon.ts`).
 */
const unwrapMoonScript = (blob: Uint8Array) => {
  const key = blob.subarray(1, 33);
  const code = new Uint8Array(Math.max(0, blob.length - 33));
  let previous = blob[0] ?? 0;
  for (let index = 0; index < code.length; index++) {
    const byte = blob[index + 33]!;
    const keyByte = key[index % 32]!;
    code[index] = byte ^ keyByte ^ previous;
    previous = (byte + keyByte) & 255;
  }
  return new TextDecoder().decode(code);
};

const unmaskMoonString = (base64: string, key: string) =>
  new TextDecoder().decode(
    base64Bytes(base64).map(
      (byte, index) => byte ^ key.charCodeAt(index % key.length),
    ),
  );

/** The `rawSubtitle` Moon's setup script hands its player, if it can be read. */
const moonScriptSubtitles = () => {
  for (const script of inlineScripts()) {
    for (const [, blob] of script.matchAll(
      /atob\("([A-Za-z0-9+/=]{100,})"\)/g,
    )) {
      let code: string;
      try {
        code = unwrapMoonScript(base64Bytes(blob!));
      } catch {
        continue;
      }
      const raw = code.match(/\brawSubtitle\s*=\s*(\w+\()?"([^"]*)"/);
      if (!raw) continue;
      if (!raw[1]) return parseSubtitleList(raw[2]!);
      const key = code.match(/\bvar k\s*=\s*"([^"]+)"/)?.[1];
      try {
        return key ? parseSubtitleList(unmaskMoonString(raw[2]!, key)) : [];
      } catch {
        return [];
      }
    }
  }
  return undefined;
};

const isMoonHost = (hostname: string) =>
  /(^|\.)moonanime\.(net|art)$/.test(hostname);

/**
 * Moon's subtitle host sends no CORS headers (its own player can't load
 * them either), but the player's host serves the same paths: fetched from
 * there, they're the frame's own.
 */
const sameOriginMoonUrl = (url: string) => {
  try {
    const parsed = new URL(url);
    if (!isMoonHost(parsed.hostname) || !isMoonHost(location.hostname)) {
      return url;
    }
    return `${location.origin}${parsed.pathname}${parsed.search}`;
  } catch {
    return url;
  }
};

/**
 * Moon's subtitles: from its setup script, else the `<track>`s it made of
 * them (only those it hasn't yet to convert).
 */
export const moonSubtitles = (video: HTMLVideoElement): SubtitleSource[] => {
  const sources =
    moonScriptSubtitles() ??
    Array.from(video.querySelectorAll('track'))
      .filter((track) => /^https?:/.test(track.src))
      .map((track) => ({ label: track.label || 'Субтитри', url: track.src }));
  return unique(sources).map(({ label, url }) => ({
    label,
    urls: [...new Set([sameOriginMoonUrl(url), url])],
  }));
};

// --- PlayerJS (Ashdi, Tortuga) ---

/**
 * Tortuga masks its options' values (those ending in "=="): base64, byte 0
 * seeds an XOR that steps by 7 per byte (its `deobfuscateFields`).
 */
const unmaskTortuga = (value: string) => {
  const bytes = base64Bytes(value.slice(0, -2));
  const seed = bytes[0] ?? 0;
  return new TextDecoder().decode(
    bytes
      .subarray(1)
      .map((byte, index) => byte ^ ((seed + 7 * index + 13) % 256)),
  );
};

/** The `subtitle` option of the page's PlayerJS setup. */
export const playerJsSubtitles = (): SubtitleSource[] => {
  for (const script of inlineScripts()) {
    const match = script.match(/\bsubtitle["']?\s*:\s*(["'])(.*?)\1/);
    if (!match?.[2]) continue;
    let value = match[2];
    if (value.endsWith('==') && !value.includes('http')) {
      try {
        value = unmaskTortuga(value);
      } catch {
        continue;
      }
    }
    return unique(parseSubtitleList(value)).map(({ label, url }) => ({
      label,
      urls: [url],
    }));
  }
  return [];
};
