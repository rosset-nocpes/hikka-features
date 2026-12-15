import { countMissing } from '@/components/missing-divider';
import { plural } from '@/utils/plural';

import type {
  Chapter,
  ReaderContent,
  ReaderSettings,
  TranslatorFilter,
  Volume,
} from './reader.types';

import { ReaderContentMode, ReaderOrderBy, ReaderSortBy } from './reader.enums';

type SortBy = ReaderSettings['sortBy'];

/** Chapters list their translators as "A, B". */
const translatorsOfChapter = (chapter: Chapter) =>
  chapter.translator
    .split(',')
    .map((value) => value.trim())
    .filter(Boolean);

/** Sources spell the same team differently: "Павучі переклади", "Павучі Переклади". */
export const translatorKey = (translator: string) =>
  translator.toLocaleLowerCase('uk');

export const NO_TRANSLATOR_FILTER: TranslatorFilter = {
  include: [],
  exclude: [],
};

export const isFiltered = ({ include, exclude }: TranslatorFilter) =>
  include.length > 0 || exclude.length > 0;

/** Whether `filter` keeps a chapter in the list and in reading order. */
export const byTranslators =
  ({ include, exclude }: TranslatorFilter) =>
  (chapter: Chapter) => {
    const keys = translatorsOfChapter(chapter).map(translatorKey);
    if (keys.some((key) => exclude.includes(key))) return false;
    return !include.length || keys.some((key) => include.includes(key));
  };

/** Upload dates read "dd.mm.yyyy". */
export const uploadTime = (chapter: Chapter) =>
  new Date(chapter.date_upload.split('.').reverse().join('-')).getTime();

const sortTime = (chapter: Chapter) => uploadTime(chapter) || 0;

const direction = ({ order }: SortBy) =>
  order === ReaderOrderBy.Ascending ? 1 : -1;

export const allChapters = (data: ReaderContent | undefined) =>
  !data
    ? []
    : data.displayMode === ReaderContentMode.Chapters
      ? data.chapters
      : data.volumes.flatMap((volume) => volume.chapters);

/**
 * Every translator of the content, alphabetically, with how many chapters
 * they worked on. Spellings differing only in case count as one, named as
 * most of their chapters name them.
 */
export const translatorsOf = (data: ReaderContent | undefined) => {
  const byKey = new Map<string, Map<string, number>>();
  for (const name of allChapters(data).flatMap(translatorsOfChapter)) {
    const spellings =
      byKey.get(translatorKey(name)) ?? new Map<string, number>();
    spellings.set(name, (spellings.get(name) ?? 0) + 1);
    byKey.set(translatorKey(name), spellings);
  }

  return [...byKey.values()]
    .map((spellings) => {
      const [name] = [...spellings].reduce((best, spelling) =>
        spelling[1] > best[1] ? spelling : best,
      );
      const count = [...spellings.values()].reduce((sum, n) => sum + n, 0);
      return { key: translatorKey(name), name, count };
    })
    .sort((a, b) => a.name.localeCompare(b.name, 'uk'));
};

const CHAPTER_FORMS = { one: 'розділ', few: 'розділи', many: 'розділів' };

/** "1 розділ", "3 розділи", "5 розділів". */
export const chapterCount = (count: number) =>
  `${count} ${plural(count, CHAPTER_FORMS)}`;

/** How lists name a volume; 0 holds chapters the source put in none. */
export const volumeLabel = (volume: number) =>
  volume ? `Том ${volume}` : 'Без тому';

/** The chapters `filter` keeps, sorted as the list shows them. */
export const sortChapters = (
  chapters: Chapter[],
  sortBy: SortBy,
  filter: TranslatorFilter,
) =>
  chapters
    .filter(byTranslators(filter))
    .sort(
      (a, b) =>
        (sortBy.field === ReaderSortBy.DateUpload
          ? sortTime(a) - sortTime(b)
          : a.chapter - b.chapter) * direction(sortBy),
    );

/** Volumes with their chapters sorted, without the ones left empty. */
export const sortVolumes = (
  volumes: Volume[],
  sortBy: SortBy,
  filter: TranslatorFilter,
) =>
  volumes
    .map((volume) => ({
      ...volume,
      chapters: sortChapters(volume.chapters, sortBy, filter),
    }))
    .filter((volume) => volume.chapters.length > 0)
    .sort(
      (a, b) =>
        (sortBy.field === ReaderSortBy.DateUpload
          ? sortTime(a.chapters[0]!) - sortTime(b.chapters[0]!)
          : a.number - b.number) * direction(sortBy),
    );

/**
 * How many chapter numbers each chapter of a sorted list skips down to its
 * lower neighbour: the one before it ascending, after it descending. Gaps
 * only mean something when sorted by number.
 */
export const missingBelow = (sorted: Chapter[], sortBy: SortBy) => {
  const descending = sortBy.order !== ReaderOrderBy.Ascending;
  return sorted.map((chapter, index) =>
    sortBy.field === ReaderSortBy.Chapter
      ? countMissing(
          chapter.chapter,
          sorted[descending ? index + 1 : index - 1]?.chapter,
        )
      : 0,
  );
};

/**
 * The nearest chapter `filter` keeps, `offset` away from `current` in reading
 * order, which is the sources' order (volume by volume) whatever the list is
 * sorted by. Works from a chapter the filter leaves out too.
 */
export const adjacentChapter = (
  data: ReaderContent | undefined,
  filter: TranslatorFilter,
  current: Chapter | undefined,
  offset: 1 | -1,
) => {
  const chapters = allChapters(data);
  const keep = byTranslators(filter);
  const index = chapters.findIndex((chapter) => chapter.id === current?.id);
  if (index === -1) return undefined;

  for (let i = index + offset; i >= 0 && i < chapters.length; i += offset) {
    if (keep(chapters[i]!)) return chapters[i];
  }
  return undefined;
};
