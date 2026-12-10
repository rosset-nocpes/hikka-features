import { useShallow } from 'zustand/react/shallow';
import MaterialSymbolsCheckSmallRounded from '~icons/material-symbols/check-small-rounded';
import MaterialSymbolsCloseSmallRounded from '~icons/material-symbols/close-small-rounded';
import MaterialSymbolsFilterListRounded from '~icons/material-symbols/filter-list-rounded';
import MaterialSymbolsRestartAltRounded from '~icons/material-symbols/restart-alt-rounded';
import MaterialSymbolsVisibilityOffOutlineRounded from '~icons/material-symbols/visibility-off-outline-rounded';

import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Hint } from '@/components/ui/tooltip';

import type { TranslatorFilter } from '../../reader.types';

import { isFiltered, NO_TRANSLATOR_FILTER } from '../../chapters';
import { useReader } from '../../hooks/use-reader';

/** A translator as the filter lists it. */
export interface TranslatorOption {
  key: string;
  name: string;
  count: number;
}

type FilterState = 'include' | 'exclude' | undefined;

const STATE_LABELS = {
  include: 'лише ця команда',
  exclude: 'приховано',
  none: 'без фільтра',
};

const stateOf = (filter: TranslatorFilter, key: string): FilterState =>
  filter.include.includes(key)
    ? 'include'
    : filter.exclude.includes(key)
      ? 'exclude'
      : undefined;

/** `filter` without `key` either way. */
const without = (filter: TranslatorFilter, key: string) => ({
  include: filter.include.filter((other) => other !== key),
  exclude: filter.exclude.filter((other) => other !== key),
});

/** Mihon's cycle for a tri-state filter: off, then only these, then hidden. */
const cycle = (filter: TranslatorFilter, key: string): TranslatorFilter => {
  const rest = without(filter, key);
  switch (stateOf(filter, key)) {
    case undefined:
      return { ...rest, include: [...rest.include, key] };
    case 'include':
      return { ...rest, exclude: [...rest.exclude, key] };
    default:
      return rest;
  }
};

const useTranslatorFilter = () =>
  useReader(
    useShallow((state) => ({
      container: state.container,
      filter: state.settings.translators,
      setTranslators: state.setTranslators,
    })),
  );

/** A checkbox that also crosses out, as Mihon's tri-state filters do. */
const TriStateBox = ({ state }: { state: FilterState }) => (
  <span
    aria-hidden
    className={cn(
      'flex size-4 shrink-0 items-center justify-center rounded-lg border transition-colors',
      state === 'include' &&
        'border-primary bg-primary text-primary-foreground',
      state === 'exclude' && 'border-destructive bg-destructive text-white',
      !state && 'border-muted-foreground/50',
    )}
  >
    {state === 'include' && (
      <MaterialSymbolsCheckSmallRounded className="size-4" />
    )}
    {state === 'exclude' && (
      <MaterialSymbolsCloseSmallRounded className="size-4" />
    )}
  </span>
);

/**
 * The filter button and its menu: a click on a translator shows only theirs,
 * another hides theirs, a third clears it. The menu stays open for more.
 */
export const TranslatorFilterMenu = ({
  translators,
  total,
}: {
  translators: TranslatorOption[];
  /** Every chapter of the title, which a cleared filter shows. */
  total: number;
}) => {
  const { container, filter, setTranslators } = useTranslatorFilter();
  const filtered = isFiltered(filter);

  return (
    <DropdownMenu modal={false}>
      <Hint label="Перекладачі">
        <DropdownMenuTrigger
          render={
            <Button
              size="icon-sm"
              variant="ghost"
              className={cn(
                'text-muted-foreground hover:text-foreground data-popup-open:text-foreground relative',
                filtered && 'text-foreground',
              )}
              aria-label={filtered ? 'Перекладачі (фільтр)' : 'Перекладачі'}
            >
              <MaterialSymbolsFilterListRounded />
              {filtered && (
                <span className="bg-primary absolute top-1.5 right-1.5 size-1.5 rounded-full" />
              )}
            </Button>
          }
        />
      </Hint>
      <DropdownMenuContent
        className="w-68"
        align="end"
        side="bottom"
        container={container}
      >
        <DropdownMenuGroup>
          <DropdownMenuLabel className="flex flex-col gap-0.5">
            Перекладачі
          </DropdownMenuLabel>
          <ScrollArea
            className="max-h-80 *:data-[slot=scroll-area-viewport]:overscroll-contain"
            scrollFade
          >
            {translators.map(({ key, name, count }) => {
              const state = stateOf(filter, key);
              return (
                <DropdownMenuItem
                  key={key}
                  closeOnClick={false}
                  aria-label={`${name}: ${STATE_LABELS[state ?? 'none']}`}
                  onClick={() => setTranslators(cycle(filter, key))}
                >
                  <TriStateBox state={state} />
                  <span
                    className={cn(
                      'truncate',
                      state === 'exclude' &&
                        'text-muted-foreground line-through',
                    )}
                  >
                    {name}
                  </span>
                  <span className="text-muted-foreground ml-auto pl-2 text-xs tabular-nums">
                    {count}
                  </span>
                </DropdownMenuItem>
              );
            })}
          </ScrollArea>
        </DropdownMenuGroup>
        {filtered && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              onClick={() => setTranslators(NO_TRANSLATOR_FILTER)}
            >
              <MaterialSymbolsRestartAltRounded />
              Показати всіх
              <span className="text-muted-foreground ml-auto pl-2 text-xs tabular-nums">
                {total}
              </span>
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
};

/** One chip per filtered translator; a click on one drops it from the filter. */
export const TranslatorChips = ({
  translators,
}: {
  translators: TranslatorOption[];
}) => {
  const { filter, setTranslators } = useTranslatorFilter();
  if (!isFiltered(filter)) return null;

  const nameOf = (key: string) =>
    translators.find((translator) => translator.key === key)?.name ?? key;
  const chips = [
    ...filter.include.map((key) => ({ key, state: 'include' as const })),
    ...filter.exclude.map((key) => ({ key, state: 'exclude' as const })),
  ];

  return (
    <div className="flex flex-wrap gap-1.5">
      {chips.map(({ key, state }) => (
        <Button
          key={key}
          size="sm"
          variant="secondary"
          className="h-7 max-w-full gap-1 rounded-full pr-1.5 pl-2 text-xs"
          aria-label={`Прибрати з фільтра: ${nameOf(key)}, ${STATE_LABELS[state]}`}
          onClick={() => setTranslators(without(filter, key))}
        >
          {state === 'include' ? (
            <MaterialSymbolsCheckSmallRounded className="text-primary size-4 shrink-0" />
          ) : (
            <MaterialSymbolsVisibilityOffOutlineRounded className="text-muted-foreground size-3.5 shrink-0" />
          )}
          <span
            className={cn(
              'truncate',
              state === 'exclude' && 'text-muted-foreground line-through',
            )}
          >
            {nameOf(key)}
          </span>
          <MaterialSymbolsCloseSmallRounded className="size-4 shrink-0" />
        </Button>
      ))}
    </div>
  );
};
