import { Button } from '@nautink/ui/components/button';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@nautink/ui/components/sheet';
import { IconButton } from '@nautink/ui/icon-button';
import { Layers, PanelLeftClose, PanelLeftOpen, Search, SlidersHorizontal } from 'lucide-react';
import { useEffect, useRef } from 'react';

import { AppName } from './app-name.tsx';
import { NewMenu } from './new-menu.tsx';
import { useOverlayFocus } from './overlay-focus.ts';
import { SidebarDiagrams } from './sidebar-diagrams.tsx';
import { PHONE_QUERY, useMediaQuery } from '../lib/use-media-query.ts';
import { RepoBadge } from '../settings/repo-badge.tsx';
import { SettingsPopover } from '../settings/settings-popover.tsx';
import { useUiStore } from '../state/ui-store.ts';
import { useWorkspaceStore } from '../workspace/use-workspace.ts';

import type { OverlayFocus } from './overlay-focus.ts';
import type { ReactElement, RefObject } from 'react';

function SettingsButton({ isCompact }: { isCompact: boolean }): ReactElement {
  const isSettingsOpen: boolean = useUiStore((state) => state.isSettingsOpen);
  if (isCompact) {
    return (
      <SettingsPopover>
        <IconButton
          label="Settings"
          icon={<SlidersHorizontal />}
          tooltipSide="right"
          isActive={isSettingsOpen}
        />
      </SettingsPopover>
    );
  }
  return (
    <SettingsPopover>
      <Button
        variant="ghost"
        size="sm"
        className="w-full justify-start font-normal text-muted-foreground hover:text-foreground"
      >
        <SlidersHorizontal aria-hidden="true" />
        Settings
      </Button>
    </SettingsPopover>
  );
}

interface SidebarSectionsProps {
  toggle: ReactElement;
  search?: ReactElement;
}

/** The app name, New, the diagram list, the codebase and Settings, each with its label. */
function SidebarSections({ toggle, search }: SidebarSectionsProps): ReactElement {
  return (
    <>
      <div className="flex shrink-0 items-center gap-1 pr-2 pl-4">
        <AppName isCompact={false} />
        {toggle}
      </div>
      <div className="flex shrink-0 px-2.5 pb-1">
        <NewMenu isCompact={false} />
      </div>
      {search}
      <SidebarDiagrams />
      <div className="shrink-0 border-t border-border-subtle p-2">
        <RepoBadge isCompact={false} />
        <SettingsButton isCompact={false} />
      </div>
    </>
  );
}

interface CollapsedSidebarProps {
  toggleRef: RefObject<HTMLButtonElement | null>;
  onExpand: () => void;
}

function CollapsedSidebar({ toggleRef, onExpand }: CollapsedSidebarProps): ReactElement {
  return (
    <nav
      aria-label="Main"
      className="flex w-[52px] shrink-0 flex-col items-center gap-1 border-r bg-panel pb-2.5"
    >
      <AppName isCompact />
      <IconButton
        ref={toggleRef}
        label="Expand sidebar"
        icon={<PanelLeftOpen />}
        tooltipSide="right"
        onClick={onExpand}
      />
      <NewMenu isCompact />
      <IconButton label="Diagrams" icon={<Layers />} tooltipSide="right" onClick={onExpand} />
      <div className="flex-1" />
      <RepoBadge isCompact />
      <SettingsButton isCompact />
    </nav>
  );
}

/** Keeps focus on the toggle: collapsing and expanding swap one button for the other. */
function useToggleFocus(isOpen: boolean): [RefObject<HTMLButtonElement | null>, () => void] {
  const buttonRef: RefObject<HTMLButtonElement | null> = useRef<HTMLButtonElement>(null);
  const isToggledRef: RefObject<boolean> = useRef<boolean>(false);
  useEffect(() => {
    if (isToggledRef.current) {
      isToggledRef.current = false;
      buttonRef.current?.focus();
    }
  }, [isOpen]);
  const markToggled = (): void => {
    isToggledRef.current = true;
  };
  return [buttonRef, markToggled];
}

function WideSidebar(): ReactElement {
  const isOpen: boolean = useUiStore((state) => state.isSidebarOpen);
  const toggleSidebar: () => void = useUiStore((state) => state.toggleSidebar);
  const [toggleRef, markToggled] = useToggleFocus(isOpen);
  const toggle = (): void => {
    markToggled();
    toggleSidebar();
  };
  if (!isOpen) {
    return <CollapsedSidebar toggleRef={toggleRef} onExpand={toggle} />;
  }
  return (
    <nav aria-label="Main" className="flex w-56 shrink-0 flex-col border-r bg-panel">
      <SidebarSections
        toggle={
          <IconButton
            ref={toggleRef}
            label="Collapse sidebar"
            icon={<PanelLeftClose />}
            onClick={toggle}
          />
        }
      />
    </nav>
  );
}

/** "Search or run…": on a phone the top bar has no room for it. */
function SearchRow(): ReactElement {
  return (
    <div className="flex shrink-0 px-2.5 pb-1">
      <Button
        variant="ghost"
        size="sm"
        aria-label="Search or run a command"
        className="flex-1 justify-start font-normal text-muted-foreground hover:text-foreground"
        onClick={() => {
          useUiStore.getState().setSidebarSheetOpen(false);
          useUiStore.getState().setPaletteOpen(true);
        }}
      >
        <Search aria-hidden="true" />
        Search or run…
      </Button>
    </div>
  );
}

/** Closed at first, and again when another diagram opens. */
function useCloseSheetOnDiagramChange(): void {
  const activeId: string | null = useWorkspaceStore((state) => state.activeId);
  useEffect(() => {
    useUiStore.getState().setSidebarSheetOpen(false);
  }, [activeId]);
}

/** On a phone the whole sidebar is a sheet. It also opens for Settings, whose popover sits in it. */
function PhoneSidebar(): ReactElement {
  const isSheetOpen: boolean = useUiStore((state) => state.isSidebarSheetOpen);
  const isSettingsOpen: boolean = useUiStore((state) => state.isSettingsOpen);
  const focus: OverlayFocus = useOverlayFocus();
  useCloseSheetOnDiagramChange();
  const close = (): void => {
    useUiStore.getState().setSettingsOpen(false);
    useUiStore.getState().setSidebarSheetOpen(false);
  };
  return (
    <Sheet
      open={isSheetOpen || isSettingsOpen}
      onOpenChange={(isOpen: boolean) => {
        if (!isOpen) {
          close();
        }
      }}
    >
      <SheetContent
        side="left"
        showCloseButton={false}
        {...focus}
        className="w-72 max-w-[85vw] gap-0 bg-panel p-0 outline-none data-[state=closed]:duration-150 data-[state=open]:duration-200"
      >
        <SheetTitle className="sr-only">Sidebar</SheetTitle>
        <SheetDescription className="sr-only">Diagrams and settings</SheetDescription>
        <SidebarSections
          toggle={<IconButton label="Close sidebar" icon={<PanelLeftClose />} onClick={close} />}
          search={<SearchRow />}
        />
      </SheetContent>
    </Sheet>
  );
}

/** The left sidebar: the app name, New, the diagram list, the codebase and Settings. */
export function Sidebar(): ReactElement {
  const isPhone: boolean = useMediaQuery(PHONE_QUERY);
  return isPhone ? <PhoneSidebar /> : <WideSidebar />;
}
