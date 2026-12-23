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
              'data-has-overflow-x:pb-3 data-has-overflow-y:pe-3',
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
        'group/scrollbar pointer-events-none flex touch-none opacity-0 transition-opacity delay-300 duration-300 select-none',
        'data-hovering:pointer-events-auto data-hovering:opacity-100 data-hovering:delay-0 data-hovering:duration-100',
        'data-scrolling:pointer-events-auto data-scrolling:opacity-100 data-scrolling:delay-0 data-scrolling:duration-100',
        'active:pointer-events-auto active:opacity-100 active:delay-0',
        'data-horizontal:h-3 data-horizontal:flex-col data-horizontal:px-0.5 data-vertical:w-3 data-vertical:py-0.5',
        className,
      )}
      {...props}
    >
      <ScrollAreaPrimitive.Thumb
        data-slot="scroll-area-thumb"
        className={cn(
          'before:bg-border relative flex-1 before:absolute before:rounded-full before:transition-[width,height] before:duration-150',
          'data-vertical:before:inset-y-0 data-vertical:before:inset-e-0.5 data-vertical:before:w-1 group-hover/scrollbar:data-vertical:before:w-1.5 group-active/scrollbar:data-vertical:before:w-1.5',
          'data-horizontal:before:inset-x-0 data-horizontal:before:bottom-0.5 data-horizontal:before:h-1 group-hover/scrollbar:data-horizontal:before:h-1.5 group-active/scrollbar:data-horizontal:before:h-1.5',
        )}
      />
    </ScrollAreaPrimitive.Scrollbar>
  );
}

export { ScrollArea, ScrollBar };
