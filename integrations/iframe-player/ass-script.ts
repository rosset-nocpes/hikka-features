/**
 * An ASS script made ready for libass in the player: fonts players find on
 * Windows swapped for free ones drawn to the same metrics (which the page
 * can load), and the user's look put on the dialogue's styles. Signs and
 * other typesetting keep the release's.
 *
 * Kept free of imports: `tests/ass-script.test.mjs` runs it as is.
 */

export interface DialogueLook {
  /** Times the release's size. */
  scale: number;
  /** `#rrggbb`, or none for the release's. */
  color?: string;
  /** The release's outline, a soft shadow, or a dark plate. */
  background: 'outline' | 'shadow' | 'box';
}

/** Windows fonts and their metric-compatible stand-ins on Fontsource. */
export const FONT_ALIASES: Record<string, string> = {
  arial: 'Arimo',
  helvetica: 'Arimo',
  'times new roman': 'Tinos',
  times: 'Tinos',
  'courier new': 'Cousine',
  calibri: 'Carlito',
  cambria: 'Caladea',
  georgia: 'Gelasio',
};

const alias = (font: string) => {
  const name = font.trim();
  // `@` marks vertical text; keep it.
  const vertical = name.startsWith('@') ? '@' : '';
  return (
    vertical +
    (FONT_ALIASES[name.slice(vertical.length).toLowerCase()] ??
      name.slice(vertical.length))
  );
};

/** Styles songs, signs and credits use, whatever their lines look like. */
const TYPESETTING =
  /sign|title|kara|song|credit|logo|insert|note|(^|[^a-z])(op|ed)([^a-z]|$)/i;

/** A line placed or drawn by its tags, rather than set as dialogue. */
const PLACED = /\{[^}]*\\(pos|move|p[1-9]|org|clip|iclip)/;

/**
 * Styles carrying the dialogue: most of their lines unplaced, and enough of
 * them to be talk rather than a sign set in a style of its own.
 */
const dialogueStyles = (events: { style: string; text: string }[]) => {
  const counts = new Map<string, { all: number; plain: number }>();
  for (const { style, text } of events) {
    const count = counts.get(style) ?? { all: 0, plain: 0 };
    count.all++;
    if (!PLACED.test(text)) count.plain++;
    counts.set(style, count);
  }
  const enough = Math.max(3, events.length * 0.05);
  return new Set(
    [...counts]
      .filter(
        ([style, { all, plain }]) =>
          !TYPESETTING.test(style) && plain >= enough && plain >= all * 0.7,
      )
      .map(([style]) => style),
  );
};

/** `#rrggbb` as ASS's `&HAABBGGRR`, opaque. */
const assColor = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((at) => hex.slice(at, at + 2));
  return `&H00${b}${g}${r}`.toUpperCase();
};

const round = (value: number) => String(Math.round(value * 100) / 100);

/** One style line with the dialogue look put on it. */
const restyle = (fields: string[], format: string[], look: DialogueLook) => {
  const at = (name: string) => format.indexOf(name);
  const get = (name: string) => Number(fields[at(name)]) || 0;
  const set = (name: string, value: string) => {
    if (at(name) >= 0) fields[at(name)] = value;
  };

  const size = get('fontsize') * look.scale;
  set('fontsize', round(size));
  set('outline', round(get('outline') * look.scale));
  set('shadow', round(get('shadow') * look.scale));
  if (look.color) set('primarycolour', assColor(look.color));
  if (look.background === 'shadow') {
    set('borderstyle', '1');
    set('outline', '0');
    set('shadow', round(Math.max(size * 0.05, get('shadow'))));
    set('backcolour', '&H40000000');
  } else if (look.background === 'box') {
    // An opaque box, drawn in the outline's colour, the outline its padding.
    set('borderstyle', '3');
    set('outline', round(size * 0.12));
    set('shadow', '0');
    set('outlinecolour', '&H40000000');
    set('backcolour', '&H40000000');
  }
  return fields;
};

/** Splits a `Format:`-shaped line's value, the last field taking the rest. */
const split = (value: string, count: number) => {
  const parts = value.split(',');
  return [...parts.slice(0, count - 1), parts.slice(count - 1).join(',')];
};

const WEIGHTS: Record<string, number> = {
  thin: 100,
  extralight: 200,
  light: 300,
  regular: 400,
  medium: 500,
  semibold: 600,
  bold: 700,
  extrabold: 800,
  black: 900,
};

const WEIGHT_SUFFIX = new RegExp(
  `\\s+(${Object.keys(WEIGHTS).join('|')})$`,
  'i',
);

export interface FontFamily {
  /** As written. */
  name: string;
  /** Weights the script names it in ("Roboto Medium"), and regular. */
  weights: number[];
}

/**
 * The font families a (prepared) script names, by lowercase name: libass
 * asks for a font by its lowercase family alone, without the weight.
 */
export const fontFamilies = (script: string) => {
  const families = new Map<string, FontFamily>();
  const add = (raw: string) => {
    const full = raw.trim().replace(/^@/, '');
    if (!full) return;
    const weight = full.match(WEIGHT_SUFFIX)?.[1]?.toLowerCase();
    const name = full.replace(WEIGHT_SUFFIX, '');
    const family = families.get(name.toLowerCase()) ?? { name, weights: [400] };
    const value = weight ? WEIGHTS[weight]! : 400;
    if (!family.weights.includes(value)) family.weights.push(value);
    family.weights.sort((left, right) => left - right);
    families.set(name.toLowerCase(), family);
  };
  let format: string[] = [];
  let styles = false;
  for (const line of script.split(/\r?\n/)) {
    const header = line.trim().match(/^\[(.+)\]$/);
    if (header) {
      styles = header[1]!.toLowerCase().endsWith('styles');
      continue;
    }
    const match = line.match(/^\s*(Format|Style|Dialogue)\s*:\s*(.*)$/i);
    if (!match) continue;
    const key = match[1]!.toLowerCase();
    if (key === 'dialogue') {
      for (const [, font] of match[2]!.matchAll(/\\fn([^\\}]*)/g)) add(font!);
    } else if (styles && key === 'format') {
      format = match[2]!.split(',').map((name) => name.trim().toLowerCase());
    } else if (styles && key === 'style' && format.includes('fontname')) {
      add(split(match[2]!, format.length)[format.indexOf('fontname')] ?? '');
    }
  }
  return families;
};

/** The script as libass gets it in the player. */
export const prepareAss = (script: string, look: DialogueLook) => {
  const lines = script.replace(/^\uFEFF/, '').split(/\r?\n/);

  // First the events, to know which styles are dialogue.
  const events: { style: string; text: string }[] = [];
  let section = '';
  let format: string[] = [];
  for (const line of lines) {
    const header = line.trim().match(/^\[(.+)\]$/);
    if (header) {
      section = header[1]!.toLowerCase();
      format = [];
      continue;
    }
    const match = line.match(/^\s*(Format|Dialogue)\s*:\s*(.*)$/i);
    if (section !== 'events' || !match) continue;
    if (match[1]!.toLowerCase() === 'format') {
      format = match[2]!.split(',').map((name) => name.trim().toLowerCase());
    } else if (format.length) {
      const fields = split(match[2]!, format.length);
      events.push({
        style: (fields[format.indexOf('style')] ?? '')
          .trim()
          .replace(/^\*/, '')
          .toLowerCase(),
        text: fields[format.length - 1] ?? '',
      });
    }
  }
  const dialogue = dialogueStyles(events);
  const restyled =
    look.scale !== 1 || !!look.color || look.background !== 'outline';

  section = '';
  format = [];
  return lines
    .map((line) => {
      const header = line.trim().match(/^\[(.+)\]$/);
      if (header) {
        section = header[1]!.toLowerCase();
        format = [];
        return line;
      }
      const match = line.match(/^(\s*)(Format|Style|Dialogue)(\s*:\s*)(.*)$/i);
      if (!match) return line;
      const [, indent, key, colon, value] = match;
      if (key!.toLowerCase() === 'format') {
        format = value!.split(',').map((name) => name.trim().toLowerCase());
        return line;
      }
      if (key!.toLowerCase() === 'dialogue') {
        return line.replace(
          /\\fn([^\\}]*)/g,
          (_, font: string) => `\\fn${alias(font)}`,
        );
      }
      if (!section.endsWith('styles') || !format.length) return line;

      let fields = split(value!, format.length);
      const font = format.indexOf('fontname');
      if (font >= 0) fields[font] = alias(fields[font]!);
      const name = fields[format.indexOf('name')]?.trim().toLowerCase();
      if (restyled && name !== undefined && dialogue.has(name)) {
        fields = restyle(fields, format, look);
      }
      return `${indent}${key}${colon}${fields.join(',')}`;
    })
    .join('\n');
};
