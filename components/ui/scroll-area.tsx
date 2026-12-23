'use client';

import { ScrollArea as ScrollAreaPrimitive } from '@base-ui/react/scroll-area';
import { forwardRef } from 'react';

const ScrollArea = forwardRef<
  HTMLDivElement,
  ScrollAreaPrimitive.Root.Props & {
    scrollFade?: boolean;
    scrollbarGutter?: boolean;
  }
>(
  (
    {
      className,
      children,
      scrollFade = false,
      scrollbarGutter = false,
      ...props
    },
    ref,
  ) => {
    return (
      <ScrollAreaPrimitive.Root
        data-slot="scroll-area"
        className={cn('relative', className)}
        {...props}
      >
        <ScrollAreaPrimitive.Viewport
          ref={ref}
          data-slot="scroll-area-viewport"
          className={cn(
            'size-full max-h-[inherit] rounded-[inherit] transition-[color,box-shadow] outline-none',
            scrollFade &&
              'mask-t-from-[calc(100%-min(var(--fade-size-top,var(--fade-size,1.5rem)),var(--scroll-area-overflow-y-start)*var(--fade-ramp,1)))] mask-r-from-[calc(100%-min(var(--fade-size,1.5rem),var(--scroll-area-overflow-x-end)*var(--fade-ramp,1)))] mask-b-from-[calc(100%-min(var(--fade-size,1.5rem),var(--scroll-area-overflow-y-end)*var(--fade-ramp,1)))] mask-l-from-[calc(100%-min(var(--fade-size,1.5rem),var(--scroll-area-overflow-x-start)*var(--fade-ramp,1)))]',
            scrollbarGutter &&
              'data-has-overflow-x:pb-2.5 data-has-overflow-y:pe-2.5',
          )}
        >
          {children}
        </ScrollAreaPrimitive.Viewport>
        <ScrollBar />
        <ScrollAreaPrimitive.Corner />
      </ScrollAreaPrimitive.Root>
    );
  },
);

function ScrollBar({
  className,
  orientation = 'vertical',
  ...props
}: ScrollAreaPrimitive.Scrollbar.Props) {
  return (
    <ScrollAreaPrimitive.Scrollbar
      data-slot="scroll-area-scrollbar"
      data-orientation={orientation}
      orientation={orientation}
      className={cn(
        'flex touch-none p-px opacity-0 transition-colors select-none data-horizontal:h-2.5 data-horizontal:flex-col data-horizontal:border-t data-horizontal:border-t-transparent data-hovering:opacity-100 data-hovering:delay-0 data-hovering:duration-100 data-scrolling:opacity-100 data-scrolling:delay-0 data-scrolling:duration-100 data-vertical:h-full data-vertical:w-2.5 data-vertical:border-l data-vertical:border-l-transparent',
        className,
      )}
      {...props}
    >
      <ScrollAreaPrimitive.Thumb
        data-slot="scroll-area-thumb"
        className="bg-border relative flex-1 rounded-full"
      />
    </ScrollAreaPrimitive.Scrollbar>
  );
}

export { ScrollArea, ScrollBar };
