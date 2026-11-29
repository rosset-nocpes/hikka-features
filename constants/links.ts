/** Sites and APIs outside hikka.io that the extension links to or reads. */

// The extension's own
export const GITHUB_REPO_URL =
  'https://github.com/rosset-nocpes/hikka-features';
export const TELEGRAM_CHANNEL_URL = 'https://t.me/hikka_features';

// APIs
export const ANILIST_GRAPHQL_URL = 'https://graphql.anilist.co';
/**
 * AnimeThemes' API. Its REST one has been down (503) since at least
 * 2026-11-18, while this one answers any origin.
 */
export const ANIMETHEMES_GRAPHQL_URL = 'https://rs.animethemes.moe/graphql';
/** tenrai's mirror of MAL's API. */
export const TENRAI_API_URL = 'https://api.tenrai.org/v1';

// Catalogues a title is linked to
export const MAL_URL = 'https://myanimelist.net';
export const ANILIST_URL = 'https://anilist.co';
export const ANIDB_URL = 'https://anidb.net';
export const ANN_URL = 'https://www.animenewsnetwork.com';
export const WIKIPEDIA_URL = 'https://en.wikipedia.org';
export const MANGAUPDATES_URL = 'https://www.mangaupdates.com';
/** Favicons of sites without an icon of the extension's. */
export const FAVICON_URL = 'https://www.google.com/s2/favicons';

// Readers' sources
export const MANGA_IN_UA_URL = 'https://manga.in.ua';
export const BAKA_IN_UA_URL = 'https://baka.in.ua';

// Other
/** hikka.io's editing rules, as a page and as Markdown. */
export const EDIT_RULES_URL =
  'https://github.com/hikka-io/rules/blob/main/RULES.md';
export const EDIT_RULES_SOURCE_URL =
  'https://raw.githubusercontent.com/hikka-io/rules/main/RULES.md';
/** The catalogue of Ukrainian fandub teams. */
export const CPR_CATALOG_URL = 'https://drbryanman.github.io/CPRcatalog/#/';
