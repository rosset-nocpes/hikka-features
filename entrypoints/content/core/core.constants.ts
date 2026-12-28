import {
  isRecommendationsPagePath,
  isTeamPagePath,
} from '@/utils/hikka-router';

import { HikkaPages } from './core.enums';

/** `/edit/new`, `/edit/<id>` and `/edit/<id>/update`. */
export const EDIT_FORM_PATH = /^\/edit\/(?:new|(\d+)(\/update)?)\/?$/;

/** A new edit's page for content of `contentType`. */
const isNewEdit = (path: string, contentType: string) =>
  path.startsWith('/edit/new') &&
  new URLSearchParams(location.search).get('content_type') === contentType;

export const HIKKA_PAGE_CHECKERS: Record<
  HikkaPages,
  (path: string) => boolean
> = {
  [HikkaPages.All]: () => true,
  [HikkaPages.Home]: (p) => p === '/',
  [HikkaPages.AllContent]: (p) => /^\/(anime|manga|novel)\//.test(p),
  [HikkaPages.AnimeContent]: (p) => p.startsWith('/anime/'),
  [HikkaPages.AnimeMainPage]: (p) => /^\/anime\/[\w-]+$/.test(p),
  [HikkaPages.MangaContent]: (p) => p.startsWith('/manga/'),
  [HikkaPages.MangaMainPage]: (p) => /^\/manga\/[\w-]+$/.test(p),
  [HikkaPages.NovelContent]: (p) => p.startsWith('/novel/'),
  [HikkaPages.NovelMainPage]: (p) => /^\/novel\/[\w-]+$/.test(p),
  [HikkaPages.CharacterPage]: (p) => /^\/characters\/[\w-]+$/.test(p),
  [HikkaPages.PersonPage]: (p) => /^\/people\/[\w-]+$/.test(p),
  [HikkaPages.UserPage]: (p) => /^\/u\/[^/]+$/.test(p),
  [HikkaPages.UserFavoritesPage]: (p) => /^\/u\/[^/]+\/favorites$/.test(p),
  [HikkaPages.TeamPages]: isTeamPagePath,
  [HikkaPages.RecommendationsPage]: isRecommendationsPagePath,
  [HikkaPages.EditContent]: (p) => p.startsWith('/edit/'),
  [HikkaPages.EditPage]: (p) => /^\/edit\/\d+$/.test(p),
  [HikkaPages.EditCreateCharacter]: (p) => isNewEdit(p, 'character'),
  [HikkaPages.EditCreatePerson]: (p) => isNewEdit(p, 'person'),
  [HikkaPages.EditForm]: (p) => EDIT_FORM_PATH.test(p),
};

// Activity reports (activity-reporter.ts)

/** The server forgets activity three minutes after the last report. */
export const REPORT_INTERVAL_MS = 60_000;

/** Lets a burst of changes, like switching episodes, settle into one report. */
export const REPORT_DELAY_MS = 1_500;

// Sittings, kept for the year's recap (sitting-recorder.ts)

/** How often what plays or is read is looked at. */
export const SITTING_TICK_MS = 5_000;

/**
 * Looks further apart than this had the device asleep between them, which
 * doesn't count. Hidden tabs look once a minute.
 */
export const MAX_SITTING_TICK_MS = 90_000;

/** How often a sitting still going on is saved, should the browser crash. */
export const SITTING_SAVE_MS = 5 * 60_000;

/** Paused for longer, it goes on as another sitting, at its own hour. */
export const SITTING_GAP_MS = 30 * 60_000;

/** Anything shorter was opened by mistake or skipped through. */
export const MIN_SITTING_SECONDS = 30;
