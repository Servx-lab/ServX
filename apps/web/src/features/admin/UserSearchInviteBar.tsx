import React, { useState, useEffect } from "react";
import { Search, UserPlus } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Caps, Panel } from "@/components/drawing";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ProfilePhoto } from "@/components/ProfilePhoto";
import { useAuth } from "@/contexts/AuthContext";
import { searchUsers } from "./api";
import type { AdminRole, UserSearchHit } from "./types";

interface UserSearchInviteBarProps {
  onInvite: (email: string, role: AdminRole) => void;
  inviting: boolean;
}

const UserSearchInviteBar: React.FC<UserSearchInviteBarProps> = ({ onInvite, inviting }) => {
  const { user, loading: authLoading } = useAuth();
  const [query, setQuery] = useState("");
  const [debounced, setDebounced] = useState("");
  const [results, setResults] = useState<UserSearchHit[]>([]);
  const [loading, setLoading] = useState(false);
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState<UserSearchHit | null>(null);
  const [role, setRole] = useState<AdminRole>("editor");

  useEffect(() => {
    const t = window.setTimeout(() => setDebounced(query), 320);
    return () => window.clearTimeout(t);
  }, [query]);

  useEffect(() => {
    if (authLoading || !user || debounced.trim().length < 3) {
      if (!authLoading && !user && debounced.trim().length >= 3) {
        console.warn('[Search] Skipping search: User not authenticated');
      }
      setResults([]);
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    void searchUsers(debounced)
      .then((users) => {
        console.log('[Search] Results received:', users.length);
        if (!cancelled) setResults(users);
      })
      .catch((err) => {
        console.error('[Search] API error:', err);
        if (!cancelled) setResults([]);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [debounced]);

  const handlePick = (u: UserSearchHit) => {
    setSelected(u);
    setQuery(u.email || u.name);
    setOpen(false);
    setResults([]);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const raw = selected?.email?.trim() || query.trim();
    if (!raw) return;
    const ok = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(raw);
    if (!ok) return;
    onInvite(raw, role);
    setSelected(null);
    setQuery("");
  };

  const canSubmit = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test((selected?.email || query).trim());

  return (
    <form onSubmit={handleSubmit}>
      <Panel title="User discovery &amp; invite" description="Find a user, choose a global role and add them to your team.">
        <div className="flex flex-col gap-4">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setSelected(null);
                setOpen(true);
              }}
              onFocus={() => setOpen(true)}
              aria-label="Search users"
              placeholder="Search by email, username, or name…"
              className="pl-9"
              autoComplete="off"
            />

            {open && query.trim().length >= 3 && (
              <ul
                className="absolute z-50 mt-1 max-h-64 w-full overflow-auto rounded-md border border-line-strong bg-popover py-1 shadow-float"
                role="listbox"
              >
                {loading ? (
                  <li className="flex items-center gap-2 px-4 py-3 text-sm text-muted-foreground">
                    <div className="h-4 w-4 animate-spin rounded-full border-2 border-foreground border-t-transparent"></div>
                    Searching...
                  </li>
                ) : results.length === 0 ? (
                  <li className="px-4 py-3 text-sm text-muted-foreground">No users found for &quot;{query}&quot;</li>
                ) : (
                  results.map((u) => (
                    <li key={u.id}>
                      <button
                        type="button"
                        className="flex w-full items-center gap-3 px-4 py-2.5 text-left transition-colors hover:bg-accent"
                        onClick={() => handlePick(u)}
                      >
                        <ProfilePhoto
                          src={u.avatarUrl}
                          alt=""
                          label={u.name || u.username || u.email}
                          className="h-8 w-8"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-sm font-medium">
                            {u.name || u.username || "—"}
                          </div>
                          <div className="truncate font-mono text-[11px] text-muted-foreground">{u.email || "No email"}</div>
                        </div>
                      </button>
                    </li>
                  ))
                )}
              </ul>
            )}
          </div>

          <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
            <div className="min-w-0 flex-1 space-y-2">
              <Label htmlFor="invite-role"><Caps>Global role</Caps></Label>
              <Select value={role} onValueChange={(v: AdminRole) => setRole(v)}>
                <SelectTrigger id="invite-role">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="owner">Owner — full administrative control</SelectItem>
                  <SelectItem value="editor">Editor — full read/write on repos & deployment servers</SelectItem>
                  <SelectItem value="viewer">Viewer — global read-only</SelectItem>
                </SelectContent>
              </Select>
              {role === "viewer" && (
                <p className="text-xs leading-snug text-muted-foreground">
                  <span className="font-semibold text-foreground">Viewer policy:</span> Viewers may view and copy
                  environment variables where the product allows it; write actions remain blocked.
                </p>
              )}
            </div>
            <Button type="submit" disabled={inviting || !canSubmit} className="shrink-0 sm:min-w-[140px]">
              {inviting ? (
                "Adding…"
              ) : (
                <>
                  <UserPlus className="h-4 w-4" />
                  Add to team
                </>
              )}
            </Button>
          </div>
        </div>
      </Panel>
    </form>
  );
};

export default UserSearchInviteBar;
