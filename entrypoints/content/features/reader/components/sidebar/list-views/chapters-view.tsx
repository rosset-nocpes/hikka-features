import { useVirtualizer } from '@tanstack/react-virtual';
import { useLayoutEffect, useMemo } from 'react';
import { useShallow } from 'zustand/react/shallow';

import MissingDivider from '@/components/missing-divider';
import {
  SidebarGroup,
  SidebarMenu,
  SidebarMenuItem,
} from '@/components/ui/sidebar';
import { useScrollParent } from '@/hooks/use-scroll-parent';
import { hikkaTracker } from '@/utils/hikka-tracker';

import type { Chapter } from '../../../reader.types';

import { missingBelow, sortChapters, volumeLabel } from '../../../chapters';
import useReadData from '../../../hooks/use-read-data';
import { useReader } from '../../../hooks/use-reader';
import { ReaderContentMode, ReaderOrderBy } from '../../../reader.enums';
import ChapterRow, { numberColumn } from './chapter-row';

type Row =
  | { id: string; chapter: Chapter }
  | { id: string; missing: number }
  | { id: string; volume: number };

/** Estimated heights, before the virtualizer measures each row. */
const ROW_HEIGHTS = { chapter: 48, missing: 24, volume: 28 };
const kindOf = (row: Row) =>
  'chapter' in row ? 'chapter' : 'missing' in row ? 'missing' : 'volume';

/** Names the volume of the chapters below it. */
const VolumeHeading = ({ volume }: { volume: number }) => (
  <div className="text-muted-foreground flex h-7 items-end px-2 pb-1 text-xs font-medium">
    {volumeLabel(volume)}
  </div>
);

const ChaptersView = () => {
  const { data } = useReadData();
  const { settings, currentChapter } = useReader(
    useShallow((state) => ({
      settings: state.settings,
      currentChapter: state.currentChapter,
    })),
  );
  const { sortBy, translators } = settings;
  const chapters =
    data?.displayMode === ReaderContentMode.Chapters
      ? data.chapters
      : undefined;

  // A gap's divider sits between a chapter and its lower neighbour; a
  // volume's heading goes above its first chapter in the list, in place of a
  // "Том N" on every row.
  const rows = useMemo(() => {
    const sorted = sortChapters(chapters ?? [], sortBy, translators);
    const missingCounts = missingBelow(sorted, sortBy);
    const descending = sortBy.order !== ReaderOrderBy.Ascending;
    const hasVolumes = sorted.some((chapter) => chapter.volume);

    return sorted.flatMap((chapter, index): Row[] => {
      const rows: Row[] = [];
      const volume = chapter.volume ?? 0;
      const previous = sorted[index - 1];
      if (hasVolumes && (!previous || (previous.volume ?? 0) !== volume)) {
        rows.push({ id: `volume-${chapter.id}`, volume });
      }

      const row = { id: chapter.id, chapter };
      const missing = missingCounts[index]!;
      const divider = missing > 0 && { id: `missing-${chapter.id}`, missing };
      if (divider && !descending) rows.push(divider);
      rows.push(row);
      if (divider && descending) rows.push(divider);
      return rows;
    });
  }, [chapters, sortBy, translators]);
  const numberWidth = useMemo(() => numberColumn(chapters ?? []), [chapters]);

  const { listRef, scrollElement, scrollMargin } = useScrollParent();
  const rowVirtualizer = useVirtualizer({
    count: rows.length,
    estimateSize: (index) => ROW_HEIGHTS[kindOf(rows[index]!)],
    getItemKey: (index) => rows[index]!.id,
    gap: 4,
    overscan: 8,
    scrollMargin,
    getScrollElement: () => scrollElement,
  });

  // Keeps the open chapter in view.
  const currentIndex = rows.findIndex((row) => row.id === currentChapter?.id);
  useLayoutEffect(() => {
    if (currentIndex === -1 || !scrollElement) return;
    rowVirtualizer.scrollToIndex(currentIndex, { align: 'center' });
  }, [currentIndex, rowVirtualizer, scrollElement]);

  if (!chapters) return;
  const progress = hikkaTracker.progress;

  return (
    <SidebarGroup>
      <SidebarMenu
        ref={listRef}
        className="relative"
        style={{ height: rowVirtualizer.getTotalSize() }}
      >
        {rowVirtualizer.getVirtualItems().map((virtualItem) => {
          const row = rows[virtualItem.index]!;

          return (
            <SidebarMenuItem
              key={virtualItem.key}
              ref={rowVirtualizer.measureElement}
              data-index={virtualItem.index}
              className="absolute inset-x-0 top-0"
              style={{
                transform: `translateY(${virtualItem.start - scrollMargin}px)`,
              }}
            >
              {'missing' in row ? (
                <MissingDivider count={row.missing} noun="chapter" />
              ) : 'volume' in row ? (
                <VolumeHeading volume={row.volume} />
              ) : (
                <ChapterRow
                  chapter={row.chapter}
                  read={row.chapter.chapter <= progress}
                  numberWidth={numberWidth}
                />
              )}
            </SidebarMenuItem>
          );
        })}
      </SidebarMenu>
    </SidebarGroup>
  );
};

export default ChaptersView;
