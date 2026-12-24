import React, { useState } from "react";
import { PageLayout } from '@/components/layout/PageLayout';
import { ProfilePhoto } from "@/components/ProfilePhoto";
import { personName } from "@/lib/utils";
import { EmptySheet, Panel } from "@/components/drawing";
import { ShieldAlert, Trash2, Settings } from "lucide-react";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useAdminList, useInviteAdmin, useMyAdminRole, useRevokeAdmin } from "./hooks";
import type { AdminRecord, AdminRole } from "./types";
import UserSearchInviteBar from "./UserSearchInviteBar";
import GranularAccessPanel from "./GranularAccessPanel";

/** Role is a rank, not a status: owner is ink-filled, editor outlined, viewer quiet. */
function roleVariant(role: string): "default" | "outline" | "secondary" {
  if (role === "owner") return "default";
  if (role === "editor") return "outline";
  return "secondary";
}

const Administrator = () => {
  const [expandedUserUid, setExpandedUserUid] = useState<string | null>(null);

  const { data: me, error: roleError } = useMyAdminRole();
  const isOwner = me?.role === "owner";
  const colSpan = isOwner ? 3 : 2;

  const { data: admins = [], isLoading: isLoadingAdmins } = useAdminList();
  const inviteMutation = useInviteAdmin();
  const revokeMutation = useRevokeAdmin();

  const handleInvite = (email: string, role: AdminRole) => {
    inviteMutation.mutate({ email, role });
  };

  const handleRevoke = (uid: string) => {
    revokeMutation.mutate(uid);
  };

  return (
    <PageLayout title="Administration" subtitle="Discover users, assign global roles, and configure granular infrastructure visibility per teammate.">
      {roleError ? (
        <EmptySheet icon={ShieldAlert} title="Team access unavailable">
          {roleError.response?.status === 403
            ? "Team access required. If you should have it, ask a team owner to add you."
            : "Your team role could not be loaded. Reload the page to try again."}
        </EmptySheet>
      ) : (
        <div className="animate-sheet-in space-y-5">
          {/* Search & invite */}
          {isOwner && <UserSearchInviteBar onInvite={handleInvite} inviting={inviteMutation.isPending} />}

          {/* Team roster */}
          <Panel
            title="Active team"
            actions={<Badge variant="outline">{admins.length} Members</Badge>}
            bodyClassName="p-0"
          >
            <Table>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead>User</TableHead>
                  <TableHead className="hidden sm:table-cell">Global Role</TableHead>
                  {isOwner && <TableHead className="text-right">Actions</TableHead>}
                </TableRow>
              </TableHeader>
              <TableBody>
                {isLoadingAdmins ? (
                  <TableRow className="hover:bg-transparent">
                    <TableCell colSpan={colSpan} className="h-32 text-center text-sm text-muted-foreground">
                      Loading team members...
                    </TableCell>
                  </TableRow>
                ) : admins.length === 0 ? (
                  <TableRow className="hover:bg-transparent">
                    <TableCell colSpan={colSpan} className="h-32 text-center text-sm text-muted-foreground">
                      {isOwner ? "No one here yet. Search above to add the first person." : "No one here yet. A team owner can add people."}
                    </TableCell>
                  </TableRow>
                ) : (
                  admins.map((admin: AdminRecord) => {
                    const isExpanded = expandedUserUid === admin.id;
                    return (
                      <React.Fragment key={admin.id}>
                        <TableRow data-state={isExpanded ? "selected" : undefined}>
                          <TableCell className="w-full max-w-0 sm:w-auto sm:max-w-none">
                            <div className="flex min-w-0 items-center gap-3">
                              <ProfilePhoto
                                src={admin.avatarUrl}
                                alt=""
                                label={personName(admin.email, admin.name)}
                                className="h-8 w-8"
                              />
                              <div className="flex min-w-0 flex-col">
                                <span className="truncate text-sm font-medium">
                                  {personName(admin.email, admin.name)}
                                </span>
                                <span className="truncate font-mono text-[11px] text-muted-foreground">{admin.email}</span>
                                <Badge variant={roleVariant(admin.role)} className="mt-1 w-fit sm:hidden">{admin.role}</Badge>
                              </div>
                            </div>
                          </TableCell>
                          <TableCell className="hidden sm:table-cell">
                            <Badge variant={roleVariant(admin.role)}>{admin.role}</Badge>
                          </TableCell>
                          {isOwner && (
                            <TableCell className="text-right">
                              <div className="flex items-center justify-end gap-2">
                                <Button
                                  variant="outline"
                                  size="sm"
                                  onClick={() => setExpandedUserUid(isExpanded ? null : admin.id)}
                                  aria-expanded={isExpanded}
                                  aria-label={`Access Control for ${admin.email}`}
                                  className={isExpanded ? "border-foreground bg-accent" : undefined}
                                >
                                  <Settings className="h-3.5 w-3.5" />
                                  <span className="hidden sm:inline">Access Control</span>
                                </Button>
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => handleRevoke(admin.id)}
                                  aria-label={`Revoke access for ${admin.email}`}
                                  disabled={revokeMutation.isPending}
                                  className="px-2 text-redline hover:bg-redline/10 hover:text-redline"
                                >
                                  <Trash2 className="h-4 w-4" />
                                </Button>
                              </div>
                            </TableCell>
                          )}
                        </TableRow>
                        {/* Expanded detail row */}
                        {isOwner && isExpanded && (
                          <TableRow className="bg-background hover:bg-background">
                            <TableCell colSpan={colSpan} className="max-w-0 p-0">
                              <GranularAccessPanel
                                userUid={admin.id}
                                userEmail={admin.email}
                                onClose={() => setExpandedUserUid(null)}
                              />
                            </TableCell>
                          </TableRow>
                        )}
                      </React.Fragment>
                    );
                  })
                )}
              </TableBody>
            </Table>
          </Panel>
        </div>
      )}
    </PageLayout>
  );
};

export default Administrator;
