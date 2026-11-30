import type { ReactNode } from 'react';

import { HFLogo } from '@/components/feature-card';
import BlockHeader from '@/components/hikka/block-header';

interface Props {
  title: ReactNode;
  /** A hikka.io path the title leads to. */
  to?: string;
  children: ReactNode;
}

/**
 * hikka.io's homepage widget, for one of the extension's: the
 * header above a card, which goes edge to edge on phones in the centre
 * column.
 */
const WidgetCard = ({ title, to, children }: Props) => (
  <section className="flex min-w-0 flex-col gap-3">
    <BlockHeader title={title} to={to} icon={<HFLogo />} />
    <div className="surface border-border relative isolate flex min-w-0 flex-col overflow-clip rounded-lg border [:host([data-bleed])_&]:max-md:-mx-4 [:host([data-bleed])_&]:max-md:rounded-none [:host([data-bleed])_&]:max-md:border-x-0">
      {children}
    </div>
  </section>
);

export default WidgetCard;
