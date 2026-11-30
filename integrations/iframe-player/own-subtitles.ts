import type { SubtitleLook } from './protocol';
import type { SubtitleSource } from './subtitle-sources';

import { prepareAss } from './ass-script';
import { createLibass, type Libass } from './libass';
import {
  type Caption,
  decodeSubtitles,
  isAssScript,
  parseSubtitles,
  type TimedCaption,
} from './subtitle-format';

type PostEvent = (event: string, data?: unknown, answer?: unknown) => void;

const DEFAULT_LOOK: SubtitleLook = {
  renderer: 'libass',
  scale: 1,
  background: 'outline',
};

/**
 * The provider's subtitles, loaded by the bridge instead of its player.
 * ASS goes to libass, which draws it over the video as players do (see
 * `libass.ts`); other files, or ASS when the user asked for the simple
 * renderer or libass fails, go line by line to the page, whose overlay
 * draws them in the user's style. A hidden track of the video's own times
 * those, so they change with the frame rather than with `timeupdate`'s
 * quarter seconds.
 */
export class OwnSubtitles {
  private track?: TextTrack;
  private captions: TimedCaption[] = [];
  private libass?: Libass;
  private look = DEFAULT_LOOK;
  /** The file on screen, if any. */
  private shown?: { source: SubtitleSource; text: string };
  private readonly loaded = new Map<SubtitleSource, Promise<string>>();
  /** Counts changes, so a slow load doesn't win over a later choice. */
  private change = 0;

  constructor(
    private readonly video: HTMLVideoElement,
    private readonly sources: SubtitleSource[],
    private readonly postEvent: PostEvent,
  ) {}

  get labels() {
    return this.sources.map(({ label }) => label);
  }

  /** The track named `value` (at `index` among same names), or none for "". */
  async select(value: string, index: number) {
    const change = ++this.change;
    const source = !value
      ? undefined
      : this.sources[index]?.label === value
        ? this.sources[index]
        : this.sources.find(({ label }) => label === value);

    let text: string | undefined;
    if (source) {
      try {
        text = await this.load(source);
      } catch {
        this.loaded.delete(source);
      }
    }
    if (change !== this.change) return;
    // A file that failed says it's off, so the menu doesn't claim it.
    await this.show(
      source && text !== undefined ? { source, text } : undefined,
      change,
    );
  }

  /** How the user wants them drawn; the file on screen follows. */
  async setLook(look: SubtitleLook) {
    if (JSON.stringify(look) === JSON.stringify(this.look)) return;
    const previous = this.look;
    this.look = look;
    const { shown, libass } = this;
    if (!shown) return;
    // The overlay draws the rest in the look itself.
    const drawsWith = ({ renderer }: SubtitleLook) =>
      renderer === 'libass' && isAssScript(shown.text);
    if (!drawsWith(previous) && !drawsWith(look)) return;
    // libass takes the restyled script in place, without starting again.
    if (
      libass &&
      look.renderer === 'libass' &&
      previous.renderer === 'libass'
    ) {
      try {
        await libass.ready;
        await libass.renderer.setTrack(prepareAss(shown.text, look));
        if (libass._lastDemandTime) await libass._demandRender(true);
        return;
      } catch {
        // Starts over below.
      }
    }
    await this.show(shown, ++this.change);
  }

  destroy() {
    this.change++;
    this.stopLibass();
    if (!this.track) return;
    this.track.oncuechange = null;
    this.clearCues();
    this.track.mode = 'disabled';
  }

  private load(source: SubtitleSource) {
    let loading = this.loaded.get(source);
    if (!loading) {
      loading = fetchFirst(source.urls).then((bytes) => {
        const text = decodeSubtitles(bytes);
        if (!parseSubtitles(text).length) {
          throw new Error('No subtitles in the file');
        }
        return text;
      });
      this.loaded.set(source, loading);
    }
    return loading;
  }

  private async show(
    shown: { source: SubtitleSource; text: string } | undefined,
    change: number,
  ) {
    this.shown = shown;
    this.stopLibass();
    this.setCues([]);
    this.postEvent('subtitle', shown?.source.label ?? '');
    if (!shown) return;

    if (this.look.renderer === 'libass' && isAssScript(shown.text)) {
      try {
        const libass = await createLibass(
          this.video,
          prepareAss(shown.text, this.look),
        );
        if (change !== this.change) {
          void libass.destroy();
          return;
        }
        this.libass = libass;
        return;
      } catch (error) {
        // No WebAssembly, or the page wouldn't run the worker: the overlay.
        console.warn('[hikka-features] libass failed', error);
        if (change !== this.change) return;
      }
    }
    this.setCues(parseSubtitles(shown.text));
  }

  private stopLibass() {
    void this.libass?.destroy();
    this.libass = undefined;
  }

  private setCues(captions: TimedCaption[]) {
    this.captions = captions;
    if (captions.length || this.track) {
      const track = this.getTrack();
      this.clearCues();
      captions.forEach((caption, index) => {
        const cue = new VTTCue(caption.start, caption.end, '');
        cue.id = String(index);
        track.addCue(cue);
      });
    }
    this.postActive();
  }

  private getTrack() {
    if (!this.track) {
      // Metadata: the players and hls.js leave such tracks alone, and the
      // browser draws nothing of it.
      this.track = this.video.addTextTrack('metadata', 'hikka-features');
      this.track.oncuechange = () => this.postActive();
    }
    this.track.mode = 'hidden';
    return this.track;
  }

  private clearCues() {
    const { track } = this;
    if (!track?.cues) return;
    for (const cue of Array.from(track.cues)) track.removeCue(cue);
  }

  /** The lines on screen now, in the file's order. */
  private postActive() {
    const active = Array.from(this.track?.activeCues ?? [], (cue) =>
      Number(cue.id),
    )
      .filter((index) => Number.isInteger(index) && this.captions[index])
      .sort((left, right) => left - right)
      .map((index): Caption => {
        const { spans, align, pos, size } = this.captions[index]!;
        return pos ? { spans, align, pos, size } : { spans, align };
      });
    this.postEvent('captions', active);
  }
}

const fetchFirst = async (urls: string[]) => {
  let failure: unknown;
  for (const url of urls) {
    try {
      const response = await fetch(url, { credentials: 'omit' });
      if (response.ok) return await response.arrayBuffer();
      failure = new Error(`HTTP ${response.status}`);
    } catch (error) {
      failure = error;
    }
  }
  throw failure;
};
