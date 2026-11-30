/**
 * JASSUB's libass worker, bundled whole: the player's frame starts it from
 * a blob of its own origin, since a page can't run an extension's script
 * as a worker (see `integrations/iframe-player/libass.ts`).
 */
import 'jassub/dist/worker/worker.js';

export default defineUnlistedScript(() => {});
