import { Button } from '@nautink/ui/components/button';
import { Tooltip, TooltipContent, TooltipTrigger } from '@nautink/ui/components/tooltip';
import { FolderGit2 } from 'lucide-react';
import { useEffect } from 'react';

import { useRepoStore } from './repo-store.ts';
import { folderName } from './repo.ts';
import { useAgentName } from '../chat/agent-name.ts';
import { useUiStore } from '../state/ui-store.ts';

import type { ReactElement } from 'react';

export interface RepoBadgeProps {
  /** Icon only, for the collapsed sidebar. */
  isCompact: boolean;
}

/** The sidebar's badge while Claude can read a codebase (PRD §3.1). Opens settings to change it. */
export function RepoBadge({ isCompact }: RepoBadgeProps): ReactElement | null {
  const name: string = useAgentName();
  const repoDir: string | null = useRepoStore((state) => state.repoDir);
  useEffect(() => {
    if (useRepoStore.getState().status === 'idle') {
      void useRepoStore.getState().load();
    }
  }, []);
  if (repoDir === null) {
    return null;
  }
  const folder: string = folderName(repoDir);
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          variant="ghost"
          size={isCompact ? 'icon-sm' : 'sm'}
          aria-label={`Codebase: ${folder}`}
          className={
            isCompact
              ? 'text-muted-foreground'
              : 'w-full justify-start font-normal text-muted-foreground hover:text-foreground'
          }
          onClick={() => {
            useUiStore.getState().setSettingsOpen(true);
          }}
        >
          <FolderGit2 aria-hidden="true" />
          {isCompact ? null : <span className="truncate">{folder}</span>}
        </Button>
      </TooltipTrigger>
      <TooltipContent side="right">
        {name} can read {repoDir}
      </TooltipContent>
    </Tooltip>
  );
}
