/**
 * ASS subtitles drawn by libass (JASSUB, libass in WebAssembly) on a canvas
 * over the provider's video, as players draw them: typesetting (`\t`,
 * `\clip`, `\move`, karaoke, drawings) and all. It follows the video's own
 * frames. The same renderer as the ukrsubs editor's preview.
 *
 * Runs in the player's frame. The page can't run the extension's script as
 * its worker, so the worker is a blob of the page's origin with the same
 * code; libass's glue and WebAssembly load from the extension (web
 * accessible to the players' pages).
 */
import JASSUB from 'jassub';

import { fontFamilies, type FontFamily } from './ass-script';

export type Libass = JASSUB;

/** The family of JASSUB's bundled font (Liberation Sans), drawn when a line's can't be found. */
const DEFAULT_FONT = 'liberation sans';

/** The extension's address of a bundled file (assets' paths aren't typed). */
const extensionUrl = (path: string) =>
  browser.runtime.getURL(path as Parameters<typeof browser.runtime.getURL>[0]);

let workerUrl: Promise<string> | undefined;

/** The worker's code as a blob of the page's origin, made once per frame. */
const getWorkerUrl = () =>
  (workerUrl ??= fetch(extensionUrl('/jassub-worker.js'))
    .then((response) => {
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return response.text();
    })
    .then((code) =>
      URL.createObjectURL(new Blob([code], { type: 'text/javascript' })),
    )
    .catch((error: unknown) => {
      workerUrl = undefined;
      throw error;
    }));

/** The scripts' subsets of a family's files, of those Fontsource has. */
const SUBSETS = ['cyrillic', 'cyrillic-ext', 'latin', 'latin-ext'];

interface FontsourceFont {
  weights: number[];
  styles: string[];
  variants: Record<
    string,
    Record<string, Record<string, { url: { woff2?: string } }>>
  >;
}

const fontsourceFaces = new Map<string, Promise<Uint8Array[]>>();

/**
 * A family's files from Fontsource (Google Fonts and more, as static fonts:
 * libass sees only a variable font's default face, so Google's own files
 * would draw "Roboto Medium" as Roboto), in the weights the script names,
 * upright and italic. For the fonts a release names but doesn't ship:
 * many are there, or stand-ins for them are (`FONT_ALIASES`, which
 * `prepareAss` swaps in).
 */
const fontsourceFont = ({ name, weights }: FontFamily) => {
  const id = name.trim().toLowerCase().replace(/\s+/g, '-');
  let faces = fontsourceFaces.get(id);
  if (!faces) {
    faces = (async () => {
      const response = await fetch(
        `https://api.fontsource.org/v1/fonts/${encodeURIComponent(id)}`,
      );
      if (!response.ok) return [];
      const font = (await response.json()) as FontsourceFont;
      // The nearest weight it has to each the script names.
      const nearest = (weight: number) =>
        font.weights.reduce((best, each) =>
          Math.abs(each - weight) < Math.abs(best - weight) ? each : best,
        );
      const urls = [...new Set(weights.map(nearest))].flatMap((weight) =>
        font.styles.flatMap((style) =>
          SUBSETS.flatMap((subset) => {
            const url = font.variants[weight]?.[style]?.[subset]?.url.woff2;
            return url ? [url] : [];
          }),
        ),
      );
      return Promise.all(
        urls.map(async (url) => {
          const file = await fetch(url);
          if (!file.ok) throw new Error(`HTTP ${file.status}`);
          return new Uint8Array(await file.arrayBuffer());
        }),
      );
    })().catch(() => []);
    fontsourceFaces.set(id, faces);
  }
  return faces;
};

/** Starts libass on `video` with `content`, an ASS script (see `prepareAss`). */
export const createLibass = async (
  video: HTMLVideoElement,
  content: string,
) => {
  const instance = new JASSUB({
    video,
    subContent: content,
    workerUrl: await getWorkerUrl(),
    // Copied into the build by `wxt.config.ts`.
    wasmUrl: extensionUrl('/libass/jassub-worker.wasm'),
    modernWasmUrl: extensionUrl('/libass/jassub-worker-modern.wasm'),
    wasmWorkerUrl: extensionUrl('/libass/jassub-worker.js'),
    modernWasmWorkerUrl: extensionUrl('/libass/jassub-worker-modern.js'),
    // In with the rest: JASSUB otherwise loads it only once a frame lacks
    // a font, and that frame stays empty.
    fonts: [extensionUrl('/libass/default.woff2')],
    defaultFont: DEFAULT_FONT,
    // Asks `_getLocalFont` for a font it lacks, which looks on Fontsource.
    queryFonts: 'local',
  });

  // JASSUB asks by family alone; the script says which weights. A font
  // arrives after the frame that asked for it is drawn, and while paused
  // nothing draws again: draw once more when the worker has it.
  const families = fontFamilies(content);
  instance._getLocalFont = async (name) => {
    const family = families.get(name.toLowerCase());
    if (name === DEFAULT_FONT || !family) return undefined;
    const [face, ...more] = await fontsourceFont(family);
    if (!face) return undefined;
    setTimeout(async () => {
      try {
        if (more.length) await instance.renderer.addFonts(more);
        if (!instance._destroyed && instance._lastDemandTime) {
          await instance._demandRender(true);
        }
      } catch {
        // Destroyed meanwhile.
      }
    }, 0);
    return face as Uint8Array<ArrayBuffer>;
  };

  try {
    await instance.ready;
  } catch (error) {
    void instance.destroy();
    throw error;
  }
  return instance;
};
