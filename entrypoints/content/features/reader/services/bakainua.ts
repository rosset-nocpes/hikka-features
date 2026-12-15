import { BAKA_IN_UA_URL } from '@/constants/links';

import type {
  Chapter,
  ReaderContent,
  TitleInfo,
  Volume,
} from '../reader.types';

import { ReaderContentMode } from '../reader.enums';
import BaseScraper, { textOf } from './_scraper';

const normalizeTitle = (title: string) =>
  title
    .normalize('NFKC')
    .toLocaleLowerCase('uk-UA')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();

const titleScore = (candidates: string[], titles: string[]) => {
  const candidateVariants = candidates.flatMap((candidate) => [
    candidate,
    ...candidate.split(/\s+(?:[-–—―:|/])\s+|,\s+/),
  ]);
  let bestScore = 0;

  for (const candidate of candidateVariants) {
    const candidateWords = new Set(normalizeTitle(candidate).split(' '));
    if (!normalizeTitle(candidate)) continue;

    for (const title of titles) {
      const titleWords = new Set(normalizeTitle(title).split(' '));
      const sharedWords = [...candidateWords].filter((word) =>
        titleWords.has(word),
      ).length;
      const totalWords = new Set([...candidateWords, ...titleWords]).size;

      bestScore = Math.max(bestScore, sharedWords / totalWords);
    }
  }

  return bestScore;
};

const MIN_TITLE_SCORE = 0.5;

interface BakaFiction {
  slug: string;
  title: string;
  alternative_title?: string | null;
  english_title?: string | null;
  hikka_slug?: string | null;
  reference: string;
}

const fictionSlug = (url: string) => {
  try {
    const { hostname, pathname } = new URL(url);
    if (hostname.replace(/^www\./, '') !== new URL(BAKA_IN_UA_URL).hostname) {
      return undefined;
    }
    return pathname.match(/^\/fictions\/([^/]+)\/?$/)?.[1];
  } catch {
    return undefined;
  }
};

class BIUScraper extends BaseScraper {
  private catalog?: Promise<BakaFiction[]>;

  constructor() {
    super('BIUScraper', BAKA_IN_UA_URL);
  }

  private fictions() {
    this.catalog ??= this.request('api/v1/fictions')
      .then((body) => JSON.parse(body) as BakaFiction[])
      .catch((error) => {
        this.catalog = undefined;
        throw error;
      });
    return this.catalog;
  }

  async search(data: TitleInfo) {
    const fictions = await this.fictions();

    const linked =
      data.slug && fictions.find((fiction) => fiction.hikka_slug === data.slug);
    if (linked) return this.resolveUrl(linked.reference);

    for (const { url } of data.external ?? []) {
      const slug = fictionSlug(url);
      const fiction = slug && fictions.find((f) => f.slug === slug);
      if (fiction) return this.resolveUrl(fiction.reference);
    }

    const titles = [
      ...new Set(
        [data.title_ua, data.title_en, data.title_original]
          .map((t) => t?.trim())
          .filter((t): t is string => Boolean(t)),
      ),
    ];
    let bestMatch: { fiction: BakaFiction; score: number } | undefined;

    for (const fiction of fictions) {
      const names = [
        fiction.title,
        fiction.alternative_title,
        fiction.english_title,
      ].filter((name): name is string => Boolean(name?.trim()));
      const score = titleScore(names, titles);

      if (score > (bestMatch?.score ?? 0)) bestMatch = { fiction, score };
    }

    if (bestMatch && bestMatch.score >= MIN_TITLE_SCORE) {
      return this.resolveUrl(bestMatch.fiction.reference);
    }

    throw new Error('No results found');
  }

  async getChapterList(url: string): Promise<ReaderContent> {
    const page = await this.load(url);
    const accordions = [...page.querySelectorAll('.accordion')];

    const hasVolumes = accordions.some((accordion) =>
      [...accordion.querySelectorAll('.accordion-header h3')].some((header) =>
        header.textContent?.includes('Том'),
      ),
    );

    const volumes: Volume[] = [];
    const chapters: Chapter[] = [];

    for (const accordion of accordions) {
      const headerText = textOf(accordion, '.accordion-header h3');
      const volumeMatch = headerText.match(/^Том\s+(\d+(?:\.\d+)?)/i);
      const volumeNumber = volumeMatch ? Number(volumeMatch[1]) : 0;

      const pagers = [
        ...accordion.querySelectorAll('[data-chapter-group-pager-url-value]'),
      ];
      const pager = pagers[0];
      const sectionUrl =
        accordion
          .querySelector('[data-chapter-section-url]')
          ?.getAttribute('data-chapter-section-url') ||
        pager?.getAttribute('data-chapter-group-pager-url-value');
      const isFullyLoaded =
        !!pager &&
        pagers.reduce(
          (count, element) =>
            count + element.querySelectorAll('li.group').length,
          0,
        ) >= Number(pager.getAttribute('data-chapter-group-pager-total-value'));

      const accChapters =
        sectionUrl && !isFullyLoaded
          ? await this.fetchSectionChapters(sectionUrl, volumeNumber)
          : this.parseChaptersFromElements(accordion, volumeNumber);

      accChapters.sort((a, b) => a.chapter - b.chapter);

      if (hasVolumes) {
        volumes.push({ number: volumeNumber, chapters: accChapters });
      } else {
        chapters.push(...accChapters);
      }
    }

    return hasVolumes
      ? {
          displayMode: ReaderContentMode.Volumes,
          volumes: volumes.sort((a, b) => a.number - b.number),
        }
      : {
          displayMode: ReaderContentMode.Chapters,
          chapters: chapters.sort((a, b) => a.chapter - b.chapter),
        };
  }

  async getChapter(url: string) {
    const page = await this.load(url);
    return page.querySelector('#user-content')?.innerHTML ?? null;
  }

  private parseChaptersFromElements(
    root: ParentNode,
    volumeNumber: number,
  ): Chapter[] {
    return [...root.querySelectorAll('li.group')].flatMap((row) => {
      const link = row.querySelector('a[href*="/chapters/"]');
      const href = link?.getAttribute('href');

      if (!link || !href) return [];

      const chNum = Number(
        row.querySelector('span')?.textContent?.trim() ?? '',
      );
      const translator = [
        ...row.querySelectorAll('a[href^="/scanlators"]'),
      ].map((element) => element.textContent?.trim() ?? '');

      const translatorKey = translator.map((t) => t.toLowerCase()).join('_');
      const id = volumeNumber
        ? `vol${volumeNumber}-ch${chNum}-${translatorKey}`
        : `ch${chNum}-${translatorKey}`;

      return {
        id,
        volume: volumeNumber,
        chapter: chNum,
        title:
          link
            .querySelectorAll('span')[1]
            ?.textContent?.trim()
            .match(/^Розділ\s+\S+\s+—\s+(.*)$/s)?.[1] || '',
        translator: translator.join(', '),
        date_upload:
          row
            .querySelector('p')
            ?.textContent?.match(/\d{2}\.\d{2}\.\d{4}/)?.[0] || '',
        url: this.resolveUrl(href),
      };
    });
  }

  private async fetchSectionChapters(
    sectionPath: string,
    volumeNumber: number,
  ): Promise<Chapter[]> {
    const sectionUrl = new URL(sectionPath, this.baseUrl);
    sectionUrl.searchParams.set('limit', 'all');

    const section = await this.load(sectionUrl.toString());
    return this.parseChaptersFromElements(section, volumeNumber);
  }
}

export const biuScraper = new BIUScraper();
