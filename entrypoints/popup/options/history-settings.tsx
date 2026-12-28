import { useState } from 'react';
import MaterialSymbolsDeleteRounded from '~icons/material-symbols/delete-rounded';

import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import { sendToBackground } from '@/utils/messaging';

import ActionRow from '../_base/action-row';
import SettingsGroup from '../_base/settings-group';

const CLEAR_LABELS = {
  idle: 'Видалити',
  confirming: 'Точно?',
  clearing: <Spinner />,
  done: 'Видалено',
  failed: 'Ще раз',
};

/**
 * What is kept for the recap, and a button to delete it: on its second
 * click, saying so only once it's really gone.
 */
const HistorySettings = () => {
  const [state, setState] = useState<keyof typeof CLEAR_LABELS>('idle');

  const clear = async () => {
    setState('clearing');
    try {
      await sendToBackground('clear-history');
      setState('done');
    } catch (error) {
      console.error(error);
      setState('failed');
    }
  };

  return (
    <SettingsGroup
      title="Підсумки року"
      footer="Розширення запам’ятовує, що, коли, скільки й з ким ви в ньому дивитеся, читаєте й слухаєте. Друзі цього не бачать."
    >
      <ActionRow
        icon={<MaterialSymbolsDeleteRounded />}
        label="Видалити історію"
        description={
          state === 'failed' ? (
            <span
              role="alert"
              className="text-destructive text-xs leading-snug"
            >
              Не вдалося видалити
            </span>
          ) : (
            'Усе зібране для підсумків, назавжди'
          )
        }
      >
        <Button
          variant={state === 'confirming' ? 'destructive' : 'ghost'}
          size="sm"
          aria-label={
            state === 'confirming'
              ? 'Видалити історію: точно?'
              : 'Видалити історію'
          }
          className={cn(
            'min-w-24 shrink-0',
            state !== 'confirming' && 'text-muted-foreground',
          )}
          disabled={state === 'clearing'}
          onBlur={() =>
            setState((current) => (current === 'confirming' ? 'idle' : current))
          }
          onClick={() =>
            state === 'confirming' ? void clear() : setState('confirming')
          }
        >
          {CLEAR_LABELS[state]}
        </Button>
        <span role="status" className="sr-only">
          {state === 'done' ? 'Історію видалено' : ''}
        </span>
      </ActionRow>
    </SettingsGroup>
  );
};

export default HistorySettings;
