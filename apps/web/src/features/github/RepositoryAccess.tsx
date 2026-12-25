import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { ExternalLink, Shield, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Status } from '@/components/drawing';
import { getCollaborators, githubProblem } from './api';

interface RepositoryAccessProps {
  repoName: string; // owner/repo
  onClose: () => void;
}

export const RepositoryAccess: React.FC<RepositoryAccessProps> = ({ repoName, onClose }) => {
  const { data: people = [], isLoading, error } = useQuery({
    queryKey: ['github', 'collaborators', repoName],
    queryFn: () => getCollaborators(repoName),
    staleTime: 0,
  });

  return (
    <div className="flex h-full flex-col bg-card">
      <div className="flex items-start justify-between gap-3 border-b px-4 py-3">
        <div className="min-w-0">
          <h3 className="flex items-center gap-2 text-[15px] font-semibold">
            <Shield className="h-4 w-4 text-muted-foreground" /> Who has access
            {people.length > 0 && <span className="font-mono text-[11px] font-normal text-muted-foreground">{people.length}</span>}
          </h3>
          <p className="mt-1 truncate font-mono text-[11px] text-muted-foreground">{repoName}</p>
        </div>
        <Button variant="ghost" size="icon" onClick={onClose} aria-label="Close" className="h-8 w-8 shrink-0">
          <X className="h-4 w-4" />
        </Button>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        {isLoading && <p className="px-4 py-8 text-center text-sm text-muted-foreground">Loading from GitHub...</p>}
        {error && <p role="alert" className="px-4 py-8 text-center text-sm text-muted-foreground">{githubProblem(error).message}</p>}
        <ul>
          {people.map((person) => (
            <li key={person.login} className="flex items-center gap-3 border-b px-4 py-2.5 last:border-b-0">
              <img
                src={person.avatar_url}
                alt=""
                className="h-8 w-8 shrink-0 rounded-full border"
                referrerPolicy="no-referrer"
                loading="lazy"
              />
              <a
                href={person.html_url}
                target="_blank"
                rel="noreferrer"
                className="min-w-0 flex-1 truncate text-sm font-medium underline decoration-line-strong underline-offset-4 hover:decoration-foreground"
              >
                {person.login}
              </a>
              <Status tone="neutral" dot={false}>{person.role}</Status>
            </li>
          ))}
        </ul>
      </div>

      <div className="border-t p-4">
        <Button asChild variant="outline" className="w-full">
          <a href={`https://github.com/${repoName}/settings/access`} target="_blank" rel="noreferrer">
            Change access on GitHub <ExternalLink className="h-4 w-4" />
          </a>
        </Button>
      </div>
    </div>
  );
};
