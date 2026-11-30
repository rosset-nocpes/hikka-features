/**
 * Subtitle files as the overlay draws them: WebVTT, SRT and ASS read into
 * timed lines that keep what reads differently (italics, bold, lines at the
 * top, signs placed on screen) and drop the rest of the styling, which the
 * user's own takes the place of.
 *
 * Kept free of imports: `tests/subtitle-format.test.mjs` runs it as is.
 */

export interface CaptionSpan {
  text: string;
  italic?: boolean;
  bold?: boolean;
}

/** One line on screen, as the overlay draws it. */
export interface Caption {
  spans: CaptionSpan[];
  /**
   * Where it sits, as on a numpad (ASS's `\an`): 1–3 along the bottom,
   * 4–6 in the middle, 7–9 at the top; left, centre, right.
   */
  align: number;
  /** Placed there, in fractions of the frame, `align` saying which point of it. */
  pos?: { x: number; y: number };
  /**
   * A placed line's own text size, as a fraction of the frame's height:
   * signs are typeset to fit the picture, where dialogue takes the user's.
   */
  size?: number;
}

export interface TimedCaption extends Caption {
  /** Seconds. */
  start: number;
  end: number;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object';

/** Whether `value` is a list of captions, as the bridge posts them. */
export const isCaptionList = (value: unknown): value is Caption[] =>
  Array.isArray(value) &&
  value.every(
    (caption) =>
      isRecord(caption) &&
      Number.isInteger(caption.align) &&
      Array.isArray(caption.spans) &&
      caption.spans.every(
        (span) => isRecord(span) && typeof span.text === 'string',
      ) &&
      (caption.pos === undefined ||
        (isRecord(caption.pos) &&
          typeof caption.pos.x === 'number' &&
          typeof caption.pos.y === 'number')) &&
      (caption.size === undefined || typeof caption.size === 'number'),
  );

/** The file's text, by its byte order mark, else UTF-8. */
export const decodeSubtitles = (bytes: ArrayBuffer) => {
  const view = new Uint8Array(bytes);
  const encoding =
    view[0] === 0xff && view[1] === 0xfe
      ? 'utf-16le'
      : view[0] === 0xfe && view[1] === 0xff
        ? 'utf-16be'
        : 'utf-8';
  return new TextDecoder(encoding).decode(view);
};

/** Whether `text` is an ASS (or SSA) script. */
export const isAssScript = (text: string) =>
  /^\s*\[(Script Info|V4\+? Styles|Events)\]/im.test(text);

/** Reads a file of any of the three formats; none it can't tell. */
export const parseSubtitles = (text: string): TimedCaption[] => {
  const body = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  return isAssScript(body) ? parseAss(body) : parseCues(body);
};

// --- WebVTT and SRT ---

const CUE_TIME =
  /^\s*((?:\d+:)?\d{1,2}:\d{2}[.,]\d{1,3})\s*-->\s*((?:\d+:)?\d{1,2}:\d{2}[.,]\d{1,3})(.*)$/;

const cueSeconds = (value: string) => {
  const parts = value.replace(',', '.').split(':').map(Number);
  return parts.reduce((total, part) => total * 60 + part, 0);
};

const ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  lrm: '‎',
  rlm: '‏',
};

const decodeEntities = (text: string) =>
  text.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (match, name: string) => {
    if (name[0] !== '#') return ENTITIES[name.toLowerCase()] ?? match;
    const code =
      name[1] === 'x' || name[1] === 'X'
        ? Number.parseInt(name.slice(2), 16)
        : Number.parseInt(name.slice(1), 10);
    return Number.isFinite(code) ? String.fromCodePoint(code) : match;
  });

/** VTT's and SRT's tags: `<i>` and `<b>` kept, others (`<c>`, `<v>`, `<font>`) dropped. */
const markupSpans = (text: string): CaptionSpan[] => {
  const spans: CaptionSpan[] = [];
  let italic = 0;
  let bold = 0;
  for (const part of text.split(/(<\/?[^>]*>)/)) {
    const tag = part.match(/^<(\/?)([a-z]+)/i);
    if (tag) {
      const step = tag[1] ? -1 : 1;
      const name = tag[2]!.toLowerCase();
      if (name === 'i') italic = Math.max(0, italic + step);
      if (name === 'b') bold = Math.max(0, bold + step);
      continue;
    }
    if (part.startsWith('<')) continue;
    pushSpan(spans, decodeEntities(part), italic > 0, bold > 0);
  }
  return spans;
};

/** VTT's `line` and `align` settings, as a numpad place. */
const cueAlign = (settings: string) => {
  const line = settings.match(/\bline:(-?[\d.]+)(%?)/);
  let row = 0; // bottom
  if (line) {
    const value = Number(line[1]);
    if (line[2] ? value < 40 : value >= 0 && value < 4) row = 2;
    else if (line[2] && value < 60) row = 1;
  }
  const align = settings.match(/\balign:(start|left|end|right)/)?.[1];
  const column = align === 'start' || align === 'left' ? 0 : align ? 2 : 1;
  return row * 3 + column + 1;
};

const parseCues = (body: string): TimedCaption[] => {
  const captions: TimedCaption[] = [];
  for (const block of body.split(/\n{2,}/)) {
    const lines = block.split('\n');
    const timing = lines.findIndex((line) => CUE_TIME.test(line));
    if (timing < 0) continue;
    const [, from, to, settings = ''] = lines[timing]!.match(CUE_TIME)!;
    let text = lines.slice(timing + 1).join('\n');
    // SRT files often carry ASS's placement.
    let align = cueAlign(settings);
    const an = text.match(/\{\\an([1-9])\}/);
    if (an) align = Number(an[1]);
    text = text.replace(/\{\\[^}]*\}/g, '');
    const spans = trimSpans(markupSpans(text));
    if (!spans.length) continue;
    captions.push({
      start: cueSeconds(from!),
      end: cueSeconds(to!),
      spans,
      align,
    });
  }
  return captions.sort((left, right) => left.start - right.start);
};

// --- ASS / SSA ---

interface AssStyle {
  italic: boolean;
  bold: boolean;
  align: number;
  /** `Fontsize`, in script pixels. */
  size: number;
}

const DEFAULT_STYLE: AssStyle = {
  italic: false,
  bold: false,
  align: 2,
  size: 18,
};

/**
 * An ASS size is about a line's height, ascenders to descenders; a CSS one
 * is the em, a little less.
 */
const ASS_EM = 0.85;

/** SSA's `Alignment` (and `\a`): 1–3 bottom, +4 top, +8 middle. */
const legacyAlign = (value: number) =>
  value >= 9 ? value - 5 : value >= 5 ? value + 2 : value;

const assSeconds = (value: string) => {
  const match = value.trim().match(/^(\d+):(\d{1,2}):(\d{1,2}(?:\.\d+)?)$/);
  if (!match) return Number.NaN;
  return Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3]);
};

/** Splits a `Format:`-shaped line, the last field taking the rest. */
const fields = (line: string, count: number) => {
  const parts = line.split(',');
  return [...parts.slice(0, count - 1), parts.slice(count - 1).join(',')];
};

const parseAss = (body: string): TimedCaption[] => {
  const styles = new Map<string, AssStyle>();
  let section = '';
  let legacy = false;
  let format: string[] = [];
  let width = 384;
  let height = 288;
  const captions: TimedCaption[] = [];
  const seen = new Set<string>();

  for (const raw of body.split('\n')) {
    const line = raw.trim();
    const header = line.match(/^\[(.+)\]$/);
    if (header) {
      section = header[1]!.toLowerCase();
      legacy = section === 'v4 styles';
      format = [];
      continue;
    }
    const colon = line.indexOf(':');
    if (colon < 0) continue;
    const key = line.slice(0, colon).trim().toLowerCase();
    const value = line.slice(colon + 1).trim();

    if (section === 'script info') {
      if (key === 'playresx') width = Number(value) || width;
      if (key === 'playresy') height = Number(value) || height;
      continue;
    }
    if (key === 'format') {
      format = value.split(',').map((name) => name.trim().toLowerCase());
      continue;
    }
    if (!format.length) continue;

    if (section.endsWith('styles') && key === 'style') {
      const style = fields(value, format.length);
      const get = (name: string) => style[format.indexOf(name)]?.trim() ?? '';
      const align = Number(get('alignment')) || 2;
      styles.set(get('name').toLowerCase(), {
        italic: get('italic') !== '' && get('italic') !== '0',
        bold: get('bold') !== '' && get('bold') !== '0',
        align: legacy ? legacyAlign(align) : align,
        size: Number(get('fontsize')) || DEFAULT_STYLE.size,
      });
      continue;
    }
    if (section !== 'events' || key !== 'dialogue') continue;

    const event = fields(value, format.length);
    const get = (name: string) => event[format.indexOf(name)] ?? '';
    const start = assSeconds(get('start'));
    const end = assSeconds(get('end'));
    if (!(end > start)) continue;
    const style =
      styles.get(get('style').trim().replace(/^\*/, '').toLowerCase()) ??
      styles.get('default') ??
      DEFAULT_STYLE;
    const caption = assText(get('text'), style, styles);
    if (!caption) continue;
    const { size, ...shown } = caption;
    const placed = caption.pos && {
      pos: { x: caption.pos.x / width, y: caption.pos.y / height },
      size: (size / height) * ASS_EM,
    };
    // Placed off the picture: drawn there, it wouldn't be seen.
    if (placed && !onFrame(placed.pos)) continue;
    // Typesetting stacks copies of a line for its outline or glow.
    const id = `${start}|${end}|${caption.align}|${placed?.pos.x},${placed?.pos.y}|${JSON.stringify(caption.spans)}`;
    if (seen.has(id)) continue;
    seen.add(id);
    captions.push({ start, end, ...shown, ...placed });
  }

  return captions.sort((left, right) => left.start - right.start);
};

const onFrame = ({ x, y }: { x: number; y: number }) =>
  x >= 0 && x <= 1 && y >= 0 && y <= 1;

/** One event's text and override tags; none if it is only drawing. */
const assText = (
  text: string,
  style: AssStyle,
  styles: Map<string, AssStyle>,
): (Omit<Caption, 'size'> & { size: number }) | undefined => {
  const spans: CaptionSpan[] = [];
  let { italic, bold, align, size } = style;
  let pos: { x: number; y: number } | undefined;
  let drawing = false;

  for (const part of text.split(/(\{[^}]*\})/)) {
    if (part.startsWith('{') && part.endsWith('}')) {
      for (const tag of part.slice(1, -1).split('\\').slice(1)) {
        const name = tag.match(/^(an|a|pos|move|p|i|b|r|fs)(.*)$/)?.[1];
        const arg = tag.slice(name?.length ?? 0).trim();
        // `\blur`, `\be`, `\iclip`, `\pbo` and the like aren't these.
        const flag = /^\d*$/.test(arg);
        if (name === 'i' && flag) italic = arg ? arg !== '0' : style.italic;
        else if (name === 'b' && flag) {
          // 1, or a weight: 700 is bold, 400 is not.
          bold = arg ? arg === '1' || Number(arg) >= 600 : style.bold;
        } else if (name === 'an' && /^[1-9]$/.test(arg)) align = Number(arg);
        else if (name === 'a' && /^\d+$/.test(arg)) {
          align = legacyAlign(Number(arg));
        } else if (name === 'pos' || name === 'move') {
          const [x, y] = arg.replace(/[()]/g, '').split(',').map(Number);
          if (Number.isFinite(x) && Number.isFinite(y))
            pos ??= { x: x!, y: y! };
        } else if (name === 'p' && flag) drawing = Number(arg) > 0;
        // Not `\fsp`, `\fscx`, `\fscy`.
        else if (name === 'fs' && /^\d+(\.\d+)?$/.test(arg)) size = Number(arg);
        else if (name === 'r') {
          const reset = styles.get(arg.toLowerCase()) ?? style;
          italic = reset.italic;
          bold = reset.bold;
          size = reset.size;
        }
      }
      continue;
    }
    if (drawing) continue;
    pushSpan(
      spans,
      part.replace(/\\N/g, '\n').replace(/\\n/g, ' ').replace(/\\h/g, ' '),
      italic,
      bold,
    );
  }

  const trimmed = trimSpans(spans);
  return trimmed.length ? { spans: trimmed, align, pos, size } : undefined;
};

// --- Spans ---

/** Adds `text`, joined to the last span when it looks the same. */
const pushSpan = (
  spans: CaptionSpan[],
  text: string,
  italic: boolean,
  bold: boolean,
) => {
  if (!text) return;
  const last = spans.at(-1);
  if (last && !!last.italic === italic && !!last.bold === bold) {
    last.text += text;
    return;
  }
  spans.push({
    text,
    ...(italic && { italic: true }),
    ...(bold && { bold: true }),
  });
};

/** Without blank lines or spaces at either end; none if nothing shows. */
const trimSpans = (spans: CaptionSpan[]) => {
  const result = spans.map((span) => ({ ...span }));
  while (result.length && !result[0]!.text.trimStart()) result.shift();
  while (result.length && !result.at(-1)!.text.trimEnd()) result.pop();
  if (!result.length) return [];
  result[0]!.text = result[0]!.text.trimStart();
  result.at(-1)!.text = result.at(-1)!.text.trimEnd();
  return result;
};
