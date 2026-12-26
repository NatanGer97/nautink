import { Button } from '@nautink/ui/components/button';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from '@nautink/ui/components/sheet';
import { IconButton } from '@nautink/ui/icon-button';
import { Layers, PanelLeftClose, PanelLeftOpen, SlidersHorizontal } from 'lucide-react';
import { useEffect, useRef } from 'react';

import { AppName } from './app-name.tsx';
import { focusOverlayContainer } from './focus-overlay.ts';
import { NewMenu } from './new-menu.tsx';
import { SidebarDiagrams } from './sidebar-diagrams.tsx';
import { NARROW_QUERY, useMediaQuery } from '../lib/use-media-query.ts';
import { RepoBadge } from '../settings/repo-badge.tsx';
import { SettingsPopover } from '../settings/settings-popover.tsx';
import { useUiStore } from '../state/ui-store.ts';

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

/** The app name, New, the diagram list, the codebase and Settings, each with its label. */
function SidebarSections({ toggle }: { toggle: ReactElement }): ReactElement {
  return (
    <>
      <div className="flex shrink-0 items-center gap-1 pr-2 pl-4">
        <AppName isCompact={false} />
        {toggle}
      </div>
      <div className="flex shrink-0 px-2.5 pb-1">
        <NewMenu isCompact={false} />
      </div>
      <SidebarDiagrams />
      <div className="shrink-0 border-t border-border-subtle p-2">
        <RepoBadge isCompact={false} />
        <SettingsButton isCompact={false} />
      </div>
    </>
  );
}

interface CollapsedSidebarProps {
  toggleRef?: RefObject<HTMLButtonElement | null>;
  onExpand: () => void;
  /** Off while the sheet shows its own Settings: both would open one popover. */
  hasSettings: boolean;
}

function CollapsedSidebar({
  toggleRef,
  onExpand,
  hasSettings,
}: CollapsedSidebarProps): ReactElement {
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
      {hasSettings ? <SettingsButton isCompact /> : null}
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
    return <CollapsedSidebar toggleRef={toggleRef} onExpand={toggle} hasSettings />;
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

/** Narrow windows keep the icons, and the full sidebar opens over the canvas. Never by itself. */
function NarrowSidebar(): ReactElement {
  const isSheetOpen: boolean = useUiStore((state) => state.isSidebarSheetOpen);
  const setSheetOpen: (isOpen: boolean) => void = useUiStore((state) => state.setSidebarSheetOpen);
  useEffect(() => {
    setSheetOpen(false);
  }, [setSheetOpen]);
  return (
    <>
      <CollapsedSidebar
        hasSettings={!isSheetOpen}
        onExpand={() => {
          setSheetOpen(true);
        }}
      />
      <Sheet open={isSheetOpen} onOpenChange={setSheetOpen}>
        <SheetContent
          side="left"
          showCloseButton={false}
          onOpenAutoFocus={focusOverlayContainer}
          className="w-72 max-w-[85vw] gap-0 bg-panel p-0 outline-none data-[state=closed]:duration-150 data-[state=open]:duration-200"
        >
          <SheetTitle className="sr-only">Sidebar</SheetTitle>
          <SheetDescription className="sr-only">Diagrams and settings</SheetDescription>
          <SidebarSections
            toggle={
              <IconButton
                label="Close sidebar"
                icon={<PanelLeftClose />}
                onClick={() => {
                  setSheetOpen(false);
                }}
              />
            }
          />
        </SheetContent>
      </Sheet>
    </>
  );
}

/** The left sidebar: the app name, New, the diagram list, the codebase and Settings. */
export function Sidebar(): ReactElement {
  const isNarrow: boolean = useMediaQuery(NARROW_QUERY);
  return isNarrow ? <NarrowSidebar /> : <WideSidebar />;
}
