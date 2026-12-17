import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { ExternalLink, Shield, X } from 'lucide-react';
import { getCollaborators } from './api';

interface RepositoryAccessProps {
  repoName: string; // owner/repo
  onClose: () => void;
}

export const RepositoryAccess: React.FC<RepositoryAccessProps> = ({ repoName, onClose }) => {
  const { data: people = [], isLoading, isError } = useQuery({
    queryKey: ['github', 'collaborators', repoName],
    queryFn: () => getCollaborators(repoName),
    staleTime: 0,
  });

  return (
    <div className="flex flex-col h-full bg-white">
      <div className="p-6 border-b border-gray-200 flex justify-between items-center bg-gray-50">
        <h3 className="text-lg font-semibold flex items-center gap-2 text-black">
          <Shield className="w-5 h-5 text-blue-500" /> Who has access
        </h3>
        <button
          onClick={onClose}
          aria-label="Close"
          className="text-gray-500 hover:text-black transition-colors p-1 rounded-md hover:bg-gray-200"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-6 space-y-4">
        {isLoading && <p className="text-center py-8 text-gray-500 text-sm">Loading from GitHub...</p>}
        {isError && <p className="text-center py-8 text-gray-500 text-sm">GitHub did not return the access list.</p>}
        {people.map((person) => (
          <div key={person.login} className="flex items-center gap-4 p-4 bg-gray-50 rounded-lg border border-gray-200">
            <img
              src={person.avatar_url}
              alt=""
              className="w-10 h-10 rounded-full border border-gray-200"
              referrerPolicy="no-referrer"
              loading="lazy"
            />
            <a
              href={person.html_url}
              target="_blank"
              rel="noreferrer"
              className="flex-1 min-w-0 text-sm font-medium text-black hover:text-blue-600 transition-colors truncate"
            >
              {person.login}
            </a>
            <span className="px-2.5 py-1 rounded-md bg-blue-50 text-blue-600 text-xs font-medium border border-blue-200 capitalize">
              {person.role}
            </span>
          </div>
        ))}
      </div>

      <div className="p-6 border-t border-gray-200">
        <a
          href={`https://github.com/${repoName}/settings/access`}
          target="_blank"
          rel="noreferrer"
          className="flex items-center justify-center gap-2 w-full px-4 py-2 rounded-lg bg-black text-white hover:bg-gray-800 text-sm font-medium"
        >
          Change access on GitHub <ExternalLink className="w-4 h-4" />
        </a>
      </div>
    </div>
  );
};
