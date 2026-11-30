import type { FunctionReturnType } from 'convex/server';

import { create } from 'zustand';

import { HIKKA_CDN_URL } from '@/constants/hikka';
import { useLiveQuery } from '@/hooks/use-live-query';
import { useSettings } from '@/hooks/use-settings';
import { account } from '@/utils/account';
import { convexApi } from '@/utils/convex-api';
import { liveConvex } from '@/utils/live-convex';

import { type MusicTrack, performerOf, type Song } from './animethemes';

/** A favourite song, as the backend lists a user's. */
export type FavoriteSong = FunctionReturnType<
  typeof convexApi.musicFavorites.list
>[number];

/** Which song of which anime, the same for a track and a favourite. */
export const songId = (song: {
  slug?: string;
  animeSlug?: string;
  type?: string;
  ostType?: string;
  index: number;
}) =>
  `${song.slug ?? song.animeSlug}:${song.type ?? song.ostType}:${song.index}`;

/** A favourite as a song: the music player plays it if it has audio. */
export const favoriteSong = (song: FavoriteSong): Song => ({
  // The same key as the anime page's track, so either shows as playing.
  key: `${song.animeSlug}:${song.ostType}:${song.index}:${song.title}`,
  slug: song.animeSlug,
  animeTitle: song.animeTitle,
  poster: song.poster,
  type: song.ostType,
  index: song.index,
  title: song.title,
  author: song.author,
  audio: song.audio,
  release: song.release,
});

/** Hearts clicked whose change hasn't reached the list yet, by `songId`. */
const usePending = create<Record<string, boolean>>(() => ({}));

// Replaced, not merged: zustand's merge would keep a cleared song's entry.
const setPending = (id: string, liked: boolean | undefined) =>
  usePending.setState((pending) => {
    const { [id]: _previous, ...others } = pending;
    return liked === undefined ? others : { ...others, [id]: liked };
  }, true);

/** The extension account's Hikka id, while signed in. */
const useAccountHikkaId = () =>
  useSettings((state) =>
    state.convexSession ? state.userData?.hikkaId : undefined,
  );

/**
 * A user's favourite songs, followed live: anyone's (for their profile) or,
 * without `hikkaId`, the extension account's. Undefined until loaded, and
 * for the account while signed out.
 */
export function useFavoriteSongs(hikkaId?: string) {
  const own = useAccountHikkaId();
  const id = hikkaId ?? own;
  return useLiveQuery(
    convexApi.musicFavorites.list,
    id ? { hikkaId: id } : 'skip',
  );
}

/**
 * Whether the account likes each song, with clicks shown before they land,
 * and whether that's known: signed in, the list may still be loading, or
 * failed to (its subscription retries).
 */
export function useLikedSongs() {
  // The same check the list waits on, so `loading` always ends with it.
  const signedIn = !!useAccountHikkaId();
  const songs = useFavoriteSongs()?.data;
  const pending = usePending();
  const liked = new Set(songs?.map(songId));
  return {
    signedIn,
    loading: signedIn && !songs,
    // Signed out meanwhile, a click still in flight no longer shows.
    isLiked: (song: Song) =>
      signedIn && (pending[songId(song)] ?? liked.has(songId(song))),
  };
}

/** The latest change of each song, by `songId`: only it clears the pending one. */
const latestChange = new Map<string, number>();
let lastChange = 0;

/** What the backend keeps of `song`. */
const favoriteInput = (song: Song, release?: Song['release']) => ({
  animeSlug: song.slug,
  ostType: song.type,
  index: song.index,
  title: song.title,
  author: performerOf(song, release ?? song.release) ?? undefined,
  animeTitle: song.animeTitle,
  // The backend keeps only Hikka's own posters.
  poster: song.poster?.startsWith(HIKKA_CDN_URL) ? song.poster : undefined,
  audio: song.audio,
});

/**
 * Likes `song` or stops liking it, with its `release` for its performer's
 * full name. Signed out, this signs in first: the favourites belong to the
 * extension account, as Hikka's do to its own. The heart only fills once
 * signed in, so a login closed unfinished leaves it as it was.
 */
export async function setSongLiked(
  song: Song,
  liked: boolean,
  release?: Song['release'],
) {
  if (!account.signedIn) {
    try {
      await account.login();
    } catch (error) {
      // Closing the login tab is a choice, not a failure.
      if (!(error instanceof Error && error.message === 'cancelled')) {
        console.error(error);
      }
      return;
    }
    if (!account.signedIn) return;
  }

  const id = songId(song);
  const change = ++lastChange;
  latestChange.set(id, change);
  setPending(id, liked);
  try {
    if (liked) {
      await liveConvex.mutation(convexApi.musicFavorites.add, {
        song: favoriteInput(song, release),
      });
    } else {
      await liveConvex.mutation(convexApi.musicFavorites.remove, {
        animeSlug: song.slug,
        ostType: song.type,
        index: song.index,
      });
    }
  } catch (error) {
    console.error(error);
  } finally {
    // The live list has the change by now, or it failed and shows the old
    // one. A click made meanwhile keeps showing until its own lands.
    if (latestChange.get(id) === change) {
      latestChange.delete(id);
      setPending(id, undefined);
    }
  }
}

/** Favourites this tab has given audio already, by `songId`. */
const filled = new Set<string>();

/**
 * Gives the account's favourites saved without audio the audio `tracks`
 * have for them: AnimeThemes may add a theme after it was liked.
 */
export function fillFavoriteAudio(
  favorites: FavoriteSong[],
  tracks: MusicTrack[],
) {
  if (!account.signedIn) return;
  const playable = new Map(tracks.map((track) => [songId(track), track]));
  for (const favorite of favorites) {
    const id = songId(favorite);
    const track = playable.get(id);
    // A heart clicked meanwhile decides on its own.
    if (favorite.audio || !track || filled.has(id)) continue;
    if (usePending.getState()[id] !== undefined) continue;
    filled.add(id);
    liveConvex
      .mutation(convexApi.musicFavorites.setAudio, {
        animeSlug: favorite.animeSlug,
        ostType: favorite.ostType,
        index: favorite.index,
        audio: track.audio,
      })
      .catch((error: unknown) => console.error(error));
  }
}
