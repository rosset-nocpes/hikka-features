import type { FC } from 'react';

import { useShallow } from 'zustand/react/shallow';

import { SidebarMenuButton } from '@/components/ui/sidebar';

import type { Chapter } from '../../../reader.types';

import { uploadTime } from '../../../chapters';
import { useReader } from '../../../hooks/use-reader';

const dateFormatter = new Intl.DateTimeFormat('uk-UA', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});

/** "31 трав. 2023 р.", as the player dates episodes; the source's own text if unreadable. */
const formatUploadDate = (chapter: Chapter) => {
  const time = uploadTime(chapter);
  return Number.isNaN(time)
    ? chapter.date_upload
    : dateFormatter.format(new Date(time));
};

/** Room for the list's longest chapter number, so titles line up. */
export const numberColumn = (chapters: Chapter[]) =>
  chapters.some((chapter) => chapter.title)
    ? `${Math.max(...chapters.map(({ chapter }) => String(chapter).length))}ch`
    : undefined;

interface Props {
  chapter: Chapter;
  /** Covered by the user's progress on hikka.io. */
  read: boolean;
  /**
   * Width of the number column, when the list has titles to show beside the
   * numbers; without it the row names the chapter by number.
   */
  numberWidth?: string;
}

/** A chapter of the reader's list: its number or title, date and translators. */
const ChapterRow: FC<Props> = ({ chapter, read, numberWidth }) => {
  const { currentChapter, setChapter } = useReader(
    useShallow((state) => ({
      currentChapter: state.currentChapter,
      setChapter: state.setChapter,
    })),
  );
  const isCurrent = chapter.id === currentChapter?.id;
  const details = [
    chapter.date_upload && formatUploadDate(chapter),
    chapter.translator,
  ].filter(Boolean);

  return (
    <SidebarMenuButton
      onClick={() => setChapter(chapter)}
      isActive={isCurrent}
      size="lg"
      className={cn(read && !isCurrent && 'text-muted-foreground')}
    >
      {numberWidth && (
        <span
          className="text-muted-foreground shrink-0 text-right text-xs tabular-nums"
          style={{ width: numberWidth }}
        >
          {chapter.chapter}
        </span>
      )}
      <div className="grid min-w-0 flex-1 gap-0.5 text-left leading-tight">
        <span className="truncate">
          {(numberWidth && chapter.title) || `Розділ ${chapter.chapter}`}
        </span>
        {details.length > 0 && (
          <span className="text-muted-foreground truncate text-xs font-normal">
            {details.join(' · ')}
          </span>
        )}
      </div>
    </SidebarMenuButton>
  );
};

export default ChapterRow;
