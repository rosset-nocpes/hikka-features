import MaterialSymbolsCloseRounded from '~icons/material-symbols/close-rounded';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ScrollArea } from '@/components/ui/scroll-area';
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
  SidebarSeparator,
} from '@/components/ui/sidebar';

import { closeReader } from '../../reader';
import ChapterList from './chapter-list';
import ListToolbar from './list-toolbar';
import ReaderSettings from './settings/reader-settings';

const ReaderSidebar = () => {
  return (
    <Sidebar side="right" className="flex overflow-hidden">
      <SidebarHeader>
        <div className="flex items-center justify-end">
          <div className="flex min-w-8 flex-1 items-center gap-2 truncate">
            <Button variant="ghost" size="icon-sm" onClick={closeReader}>
              <MaterialSymbolsCloseRounded />
            </Button>
            <span className="cursor-default font-medium">Читалка</span>
            <Badge
              variant="outline"
              className="text-primary-foreground cursor-default bg-yellow-500"
            >
              Beta
            </Badge>
          </div>
          <div className="h-8 w-8" />
        </div>
        <ListToolbar />
      </SidebarHeader>
      <SidebarSeparator className="mx-0" />
      <SidebarContent>
        {/* Sticky volume headings draw their own fade below them. */}
        <ScrollArea
          className="h-full has-data-sticky-headings:[--fade-size-top:0px]"
          scrollFade
        >
          <ChapterList />
        </ScrollArea>
      </SidebarContent>
      <SidebarSeparator className="mx-0" />
      <SidebarFooter>
        <ReaderSettings />
      </SidebarFooter>
    </Sidebar>
  );
};

export default ReaderSidebar;
