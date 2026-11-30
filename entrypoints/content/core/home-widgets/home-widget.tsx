import type { ReactNode } from 'react';

import { useSettings } from '@/hooks/use-settings';

import { BaseFeature } from '../base-feature';
import { HikkaPages } from '../core.enums';
import { HomePlacement } from './home-placement';
import { LayoutDialog } from './layout-dialog';
import { mountedWidgets, OWN, type OwnWidget, ownWidgets } from './widget';

/**
 * Follows the homepage as hikka.io re-renders it, resizes between layouts
 * and opens its layout dialog, keeping a widget and its row where the user
 * put them.
 */
class Layout {
  private readonly home: HomePlacement;
  private readonly dialog: LayoutDialog;
  private readonly observer = new MutationObserver(() => {
    // The site's drag measures its rows before the next frame, so its
    // reorders are answered at once, while the old layout is still there.
    if (this.dialog.siteDragging()) this.dialog.update();
    this.schedule();
  });
  private readonly contentObserver: MutationObserver;
  private readonly unsubscribe: () => void;
  private frame = 0;

  constructor(
    id: string,
    widget: OwnWidget,
    host: HTMLElement,
    content: HTMLElement,
  ) {
    host.setAttribute(OWN, id);
    // A widget that renders no element, e.g. with nothing to show, takes no
    // place on the page; its row stays in the layout dialog.
    this.home = new HomePlacement(
      id,
      widget,
      host,
      () => content.childElementCount > 0,
    );
    this.dialog = new LayoutDialog(id, widget);

    this.observer.observe(document.body, { childList: true, subtree: true });
    this.contentObserver = new MutationObserver(() => this.update());
    this.contentObserver.observe(content, { childList: true });
    window.addEventListener('resize', this.schedule);
    this.unsubscribe = useSettings.subscribe((state, previous) => {
      const key = widget.settings;
      if (state.features[key] !== previous.features[key]) this.update();
    });
    this.update();
  }

  /** Once a frame at most: the page changes a lot while it loads. */
  private schedule = () => {
    this.frame ||= requestAnimationFrame(() => {
      this.frame = 0;
      this.update();
    });
  };

  private update() {
    this.home.update();
    this.dialog.update();
  }

  stop() {
    cancelAnimationFrame(this.frame);
    this.observer.disconnect();
    this.contentObserver.disconnect();
    window.removeEventListener('resize', this.schedule);
    this.unsubscribe();
    this.home.stop();
    this.dialog.stop();
  }
}

/**
 * A homepage widget of the extension's among hikka.io's own, which the user
 * moves, hides and brings back in the site's layout dialog, and phones show
 * as a tab. Subclasses give it an `id`, say what it is (`widget`) and what it
 * shows (`renderWidget`, e.g. in a `WidgetCard`); rendering nothing hides
 * it. Its placement is kept in its feature's settings, a `WidgetPlacement`
 * whose defaults say where it starts.
 *
 * The `id` names it everywhere: its element's tag and the neighbour other
 * widgets' placements save. Renaming it loses where it sits next to them.
 */
export abstract class HomeWidgetFeature extends BaseFeature {
  readonly pages = [HikkaPages.Home];
  protected abstract readonly widget: OwnWidget;
  private layout?: Layout;

  protected abstract renderWidget(): ReactNode;

  async init() {
    ownWidgets.set(this.id, this.widget);
    this.ui = await this.createUi({
      position: 'inline',
      // Any of the widget columns; the layout moves it where it belongs.
      anchor: () =>
        document.querySelector('main#feed, aside#feed-left, aside#feed-right'),
      append: 'last',
      onMount: (_container, wrapper, host) => {
        mountedWidgets.add(this.id);
        this.layout = new Layout(this.id, this.widget, host, wrapper);
      },
      onRemove: () => {
        mountedWidgets.delete(this.id);
        this.layout?.stop();
        this.layout = undefined;
      },
      render: () => this.renderWidget(),
    });
  }
}
