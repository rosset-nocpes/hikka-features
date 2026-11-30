import type { IconName } from './icons';

import { putAfter, putBefore, putFirst, putLast } from '../placement';
import { readPlacement, type WidgetSettingsKey } from './site-widgets';

/**
 * Marks what the extension adds among the site's widgets (rows, tabs), by
 * the widget's id, so none of it counts as the site's.
 */
export const OWN = 'data-hikka-features';

/**
 * A widget of its own among the site's: the user moves, hides and brings it
 * back in the site's layout dialog, and phones show it as a tab.
 */
export interface OwnWidget {
  /** Its name in the layout dialog and on its tab. */
  title: string;
  /** Its tab's icon. */
  icon: IconName;
  /**
   * Where its placement is kept: a feature's settings shaped as
   * `WidgetPlacement`, whose defaults are where it starts.
   */
  settings: WidgetSettingsKey;
}

/** The extension's own widgets by id, as their features start. */
export const ownWidgets = new Map<string, OwnWidget>();

/** Those of them on the page now, i.e. whose rows are on their way. */
export const mountedWidgets = new Set<string>();

/**
 * The element of widget `self`'s neighbour `slug` that `find` finds. One of
 * the extension's widgets counts only above (`after`), and only while it is
 * there (not before it renders, while hidden or empty for a guest);
 * otherwise its own saved neighbour on the same side stands in, and so on.
 * Below, the chain always goes on to a site widget: two of ours saved as
 * each other's neighbours (A before B, B after A) would otherwise hold on to
 * each other wherever they happen to be, with nothing of the site's to keep
 * them put. A chain that comes back to `self` ends there, and one of ours
 * saved right after `self` doesn't count above it: two saved after each
 * other would swap places for good.
 *
 * `onMissing` hears of the extension's widgets passed over that are on the
 * page and shown but not there (yet).
 */
export function findNeighbour(
  self: string,
  slug: string | null,
  side: 'after' | 'before',
  find: (slug: string) => Element | null | undefined,
  onMissing?: (slug: string) => void,
) {
  const visited = new Set([self]);
  while (slug && !visited.has(slug)) {
    visited.add(slug);
    const widget = ownWidgets.get(slug);
    const element = find(slug);
    if (!widget) return element ?? undefined;
    const placement = readPlacement(widget.settings);
    if (element && side === 'after' && placement.after !== self) {
      return element;
    }
    if (!element && !placement.hidden && mountedWidgets.has(slug)) {
      onMissing?.(slug);
    }
    slug = placement[side];
  }
  return undefined;
}

const isOwn = (element: Element | null): element is Element =>
  !!element?.hasAttribute(OWN);

/**
 * Whether `other`, one of ours, is saved right on `side` of `element` (and
 * not the other way round as well, or each would go first for good).
 */
function savedNextTo(
  other: Element,
  side: 'after' | 'before',
  element: Element,
) {
  const otherId = other.getAttribute(OWN) ?? '';
  const id = element.getAttribute(OWN) ?? '';
  const placementOf = (key: string) => {
    const widget = ownWidgets.get(key);
    return widget && readPlacement(widget.settings);
  };
  return (
    placementOf(otherId)?.[side] === id && placementOf(id)?.[side] !== otherId
  );
}

/**
 * Right after `anchor` (first in `parent` without one), behind the
 * extension's elements already there, up to one saved to come right after
 * this one. One already in that run stays put, so two of them that want the
 * same spot don't keep swapping, each move restyling the whole page.
 */
export function joinAfter(
  parent: Element,
  anchor: Element | null | undefined,
  element: Element,
) {
  let last = anchor;
  for (
    let node = anchor ? anchor.nextElementSibling : parent.firstElementChild;
    isOwn(node) && !savedNextTo(node, 'after', element);
    node = node.nextElementSibling
  ) {
    if (node === element) return;
    last = node;
  }
  if (last) putAfter(last, element);
  else putFirst(parent, element);
}

/** Right before `anchor` (last in `parent` without one), as `joinAfter`. */
export function joinBefore(
  parent: Element,
  anchor: Element | null | undefined,
  element: Element,
) {
  let first = anchor;
  for (
    let node = anchor ? anchor.previousElementSibling : parent.lastElementChild;
    isOwn(node) && !savedNextTo(node, 'before', element);
    node = node.previousElementSibling
  ) {
    if (node === element) return;
    first = node;
  }
  if (first) putBefore(first, element);
  else putLast(parent, element);
}
