import { Fragment, useMemo, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import MaterialSymbolsChevronRightRounded from '~icons/material-symbols/chevron-right-rounded';

import MissingDivider from '@/components/missing-divider';
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible';
import {
  SidebarGroup,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from '@/components/ui/sidebar';
import { hikkaTracker } from '@/utils/hikka-tracker';

import type { Chapter } from '../../../reader.types';

import {
  allChapters,
  chapterCount,
  missingBelow,
  sortVolumes,
  volumeLabel,
} from '../../../chapters';
import useReadData from '../../../hooks/use-read-data';
import { useReader } from '../../../hooks/use-reader';
import { ReaderContentMode, ReaderOrderBy } from '../../../reader.enums';
import ChapterRow, { numberColumn } from './chapter-row';

const VolumesView = () => {
  const { currentChapter, settings } = useReader(
    useShallow((state) => ({
      currentChapter: state.currentChapter,
      settings: state.settings,
    })),
  );
  const { sortBy, translators } = settings;
  const { data } = useReadData();
  const volumes =
    data?.displayMode === ReaderContentMode.Volumes ? data.volumes : undefined;

  // The open chapter's volume opens with it; others stay as the user left them.
  const [openVolumes, setOpenVolumes] = useState<Record<number, boolean>>({});
  const currentVolume = currentChapter?.volume ?? 0;
  const [openedVolume, setOpenedVolume] = useState<number>();
  if (openedVolume !== currentVolume) {
    setOpenedVolume(currentVolume);
    setOpenVolumes((open) => ({ ...open, [currentVolume]: true }));
  }

  const sortedVolumes = useMemo(
    () => sortVolumes(volumes ?? [], sortBy, translators),
    [volumes, sortBy, translators],
  );

  const descending = sortBy.order !== ReaderOrderBy.Ascending;

  // Counted across volume boundaries, since some sources restart chapter
  // numbers per volume and others don't.
  const missingById = useMemo(() => {
    const chapters = sortedVolumes.flatMap((volume) => volume.chapters);
    const missingCounts = missingBelow(chapters, sortBy);
    return new Map(
      chapters.map((chapter, index) => [chapter.id, missingCounts[index]!]),
    );
  }, [sortedVolumes, sortBy]);

  // Progress counts chapters in reading order, whatever the list shows.
  const readingOrder = useMemo(
    () =>
      new Map(allChapters(data).map((chapter, index) => [chapter.id, index])),
    [data],
  );

  const numberWidth = useMemo(() => numberColumn(allChapters(data)), [data]);

  if (!volumes) return;
  const progress = hikkaTracker.progress;

  return (
    <SidebarGroup data-sticky-headings>
      <SidebarMenu>
        {sortedVolumes.map((volume) => {
          const isRead = (chapter: Chapter) =>
            (readingOrder.get(chapter.id) ?? 0) < progress;
          const read = volume.chapters.filter(isRead).length;
          const total = volume.chapters.length;

          return (
            <Collapsible
              key={volume.number}
              open={openVolumes[volume.number] ?? false}
              render={<SidebarMenuItem />}
              onOpenChange={(open) =>
                setOpenVolumes((volumes) => ({
                  ...volumes,
                  [volume.number]: open,
                }))
              }
              className="group/collapsible"
            >
              {/* Stays at the top while its chapters scroll by, so a long
                  volume folds from anywhere in it. */}
              <CollapsibleTrigger
                render={
                  <SidebarMenuButton
                    className={cn(
                      '[container-type:scroll-state] sticky top-0 z-10 h-9 overflow-visible bg-(--chapter-list-bg,var(--sidebar-background)) font-medium',
                      read === total && 'text-muted-foreground',
                    )}
                  >
                    <span
                      aria-hidden
                      className="pointer-events-none absolute inset-x-0 top-full h-6 bg-linear-to-b from-(--chapter-list-bg,var(--sidebar-background)) to-transparent opacity-0 transition-opacity [@container_scroll-state(stuck:top)]:opacity-100"
                    />
                    <MaterialSymbolsChevronRightRounded className="text-muted-foreground transition-transform duration-200 group-data-open/collapsible:rotate-90" />
                    <span className="min-w-0 flex-1 truncate">
                      {volumeLabel(volume.number)}
                    </span>
                    <span className="text-muted-foreground shrink-0 text-xs font-normal tabular-nums">
                      {read > 0 && read < total
                        ? `${read} з ${total}`
                        : chapterCount(total)}
                    </span>
                  </SidebarMenuButton>
                }
              />
              <CollapsibleContent className="h-(--collapsible-panel-height) overflow-hidden transition-[height] duration-150 ease-out data-ending-style:h-0 data-starting-style:h-0">
                <ul className="flex flex-col gap-1 pt-1 pb-3">
                  {volume.chapters.map((chapter) => {
                    const missing = missingById.get(chapter.id) ?? 0;
                    const divider = missing > 0 && (
                      <li>
                        <MissingDivider count={missing} noun="chapter" />
                      </li>
                    );

                    return (
                      <Fragment key={chapter.id}>
                        {!descending && divider}
                        <li>
                          <ChapterRow
                            chapter={chapter}
                            read={isRead(chapter)}
                            numberWidth={numberWidth}
                          />
                        </li>
                        {descending && divider}
                      </Fragment>
                    );
                  })}
                </ul>
              </CollapsibleContent>
            </Collapsible>
          );
        })}
      </SidebarMenu>
    </SidebarGroup>
  );
};

export default VolumesView;
