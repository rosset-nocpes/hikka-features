import { useMemo } from 'react';
import { useShallow } from 'zustand/react/shallow';
import MaterialSymbolsArrowDownwardRounded from '~icons/material-symbols/arrow-downward-rounded';

import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';

import {
  allChapters,
  byTranslators,
  chapterCount,
  isFiltered,
  translatorsOf,
} from '../../chapters';
import useReadData from '../../hooks/use-read-data';
import { useReader } from '../../hooks/use-reader';
import { ReaderOrderBy, ReaderSortBy } from '../../reader.enums';
import { TranslatorChips, TranslatorFilterMenu } from './translator-filter';

const FIELDS = {
  [ReaderSortBy.Chapter]: {
    label: 'За номером',
    short: 'Номер',
    orders: {
      [ReaderOrderBy.Ascending]: 'Від першого',
      [ReaderOrderBy.Descending]: 'Від останнього',
    },
  },
  [ReaderSortBy.DateUpload]: {
    label: 'За датою',
    short: 'Дата',
    orders: {
      [ReaderOrderBy.Ascending]: 'Від старіших',
      [ReaderOrderBy.Descending]: 'Від новіших',
    },
  },
};

/**
 * Above the chapter list: how many chapters it shows, how they're sorted,
 * and whose translations, with the filtered translators spelled out.
 */
const ListToolbar = () => {
  const { data } = useReadData();
  const { container, settings, setSettings } = useReader(
    useShallow((state) => ({
      container: state.container,
      settings: state.settings,
      setSettings: state.setSettings,
    })),
  );
  const { sortBy } = settings;

  const translators = useMemo(() => translatorsOf(data), [data]);
  const chapters = allChapters(data);
  const shown = isFiltered(settings.translators)
    ? chapters.filter(byTranslators(settings.translators)).length
    : chapters.length;

  const field = FIELDS[sortBy.field];
  const order = field.orders[sortBy.order];

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center gap-1 pl-2">
        <span className="text-muted-foreground min-w-0 flex-1 truncate text-sm tabular-nums">
          {chapterCount(shown)}
        </span>

        <DropdownMenu modal={false}>
          <DropdownMenuTrigger
            render={
              <Button
                size="sm"
                variant="ghost"
                className="text-muted-foreground hover:text-foreground data-popup-open:text-foreground gap-1.5"
                aria-label={`Сортування: ${field.label.toLowerCase()}, ${order.toLowerCase()}`}
              >
                <MaterialSymbolsArrowDownwardRounded
                  className={cn(
                    'transition-transform duration-150',
                    sortBy.order === ReaderOrderBy.Ascending && 'rotate-180',
                  )}
                />
                {field.short}
              </Button>
            }
          />
          <DropdownMenuContent
            className="min-w-52"
            align="end"
            side="bottom"
            container={container}
          >
            <DropdownMenuGroup>
              <DropdownMenuLabel>Сортування</DropdownMenuLabel>
              <DropdownMenuRadioGroup
                value={sortBy.field}
                onValueChange={(value) =>
                  setSettings({ sortBy: { ...sortBy, field: value } })
                }
              >
                {Object.entries(FIELDS).map(([value, { label }]) => (
                  <DropdownMenuRadioItem key={value} value={value}>
                    {label}
                  </DropdownMenuRadioItem>
                ))}
              </DropdownMenuRadioGroup>
            </DropdownMenuGroup>
            <DropdownMenuSeparator />
            <DropdownMenuGroup>
              <DropdownMenuLabel>Порядок</DropdownMenuLabel>
              <DropdownMenuRadioGroup
                value={sortBy.order}
                onValueChange={(value) =>
                  setSettings({ sortBy: { ...sortBy, order: value } })
                }
              >
                {Object.entries(field.orders).map(([value, label]) => (
                  <DropdownMenuRadioItem key={value} value={value}>
                    {label}
                  </DropdownMenuRadioItem>
                ))}
              </DropdownMenuRadioGroup>
            </DropdownMenuGroup>
          </DropdownMenuContent>
        </DropdownMenu>

        {translators.length > 1 && (
          <TranslatorFilterMenu
            translators={translators}
            total={chapters.length}
          />
        )}
      </div>

      <TranslatorChips translators={translators} />
    </div>
  );
};

export default ListToolbar;
