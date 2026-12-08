import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Loader2,
  RefreshCw,
  Search,
  Trash2,
  UserX,
  XCircle,
} from "lucide-react";
import {
  adminDeleteUserAccount,
  adminRejectDeletionRequest,
  listAccountDeletionRequests,
  type AdminDeletionRequestRow,
  type DeletionRequestStatus,
} from "@/lib/account-deletion.functions";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

function formatDateTime(iso: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function StatusBadge({ status }: { status: DeletionRequestStatus }) {
  if (status === "pending") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-medium text-amber-800">
        <Clock className="h-3.5 w-3.5" />
        Pending
      </span>
    );
  }
  if (status === "deleted") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2.5 py-0.5 text-xs font-medium text-rose-800">
        <UserX className="h-3.5 w-3.5" />
        Deleted
      </span>
    );
  }
  if (status === "rejected") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-slate-200 px-2.5 py-0.5 text-xs font-medium text-slate-800">
        <XCircle className="h-3.5 w-3.5" />
        Rejected
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2.5 py-0.5 text-xs font-medium text-muted-foreground">
      <CheckCircle2 className="h-3.5 w-3.5" />
      Cancelled
    </span>
  );
}

export function AdminDeletionRequestsPanel() {
  const fetchRequests = useServerFn(listAccountDeletionRequests);
  const deleteAccountFn = useServerFn(adminDeleteUserAccount);
  const rejectRequestFn = useServerFn(adminRejectDeletionRequest);
  const queryClient = useQueryClient();

  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | DeletionRequestStatus>("all");
  const [selectedRequest, setSelectedRequest] = useState<AdminDeletionRequestRow | null>(null);
  const [dialogMode, setDialogMode] = useState<"delete" | "reject" | null>(null);
  const [adminNotes, setAdminNotes] = useState("");
  const [feedback, setFeedback] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const { data, isLoading, isFetching, error, refetch } = useQuery({
    queryKey: ["admin-account-deletion-requests"],
    queryFn: () => fetchRequests(),
  });

  const requests = data ?? [];

  const counts = useMemo(() => {
    let pending = 0;
    let deleted = 0;
    let closed = 0;
    for (const r of requests) {
      if (r.status === "pending") pending += 1;
      else if (r.status === "deleted") deleted += 1;
      else closed += 1;
    }
    return { total: requests.length, pending, deleted, closed };
  }, [requests]);

  const filteredRequests = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return requests.filter((r) => {
      if (statusFilter !== "all" && r.status !== statusFilter) return false;
      if (!q) return true;
      return `${r.user_name ?? ""} ${r.user_email ?? ""} ${r.user_id} ${r.reason} ${r.details}`
        .toLowerCase()
        .includes(q);
    });
  }, [requests, searchQuery, statusFilter]);

  const invalidateAdminQueries = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["admin-account-deletion-requests"] }),
      queryClient.invalidateQueries({ queryKey: ["admin-free-users"] }),
      queryClient.invalidateQueries({ queryKey: ["admin-paid-subscribers"] }),
    ]);
  };

  const deleteMutation = useMutation({
    mutationFn: async ({ requestId, notes }: { requestId: string; notes: string }) =>
      deleteAccountFn({ data: { requestId, adminNotes: notes || undefined } }),
    onSuccess: async () => {
      const label = selectedRequest?.user_email || selectedRequest?.user_name || "User";
      setDialogMode(null);
      setSelectedRequest(null);
      setAdminNotes("");
      setActionError(null);
      setFeedback(`Permanently deleted account for ${label}.`);
      await invalidateAdminQueries();
    },
    onError: (err) => {
      setActionError(err instanceof Error ? err.message : "Failed to delete account.");
    },
  });

  const rejectMutation = useMutation({
    mutationFn: async ({ requestId, notes }: { requestId: string; notes: string }) =>
      rejectRequestFn({ data: { requestId, adminNotes: notes || undefined } }),
    onSuccess: async () => {
      const label = selectedRequest?.user_email || selectedRequest?.user_name || "User";
      setDialogMode(null);
      setSelectedRequest(null);
      setAdminNotes("");
      setActionError(null);
      setFeedback(`Marked deletion request for ${label} as rejected.`);
      await invalidateAdminQueries();
    },
    onError: (err) => {
      setActionError(err instanceof Error ? err.message : "Failed to reject request.");
    },
  });

  const openDialog = (req: AdminDeletionRequestRow, mode: "delete" | "reject") => {
    setFeedback(null);
    setActionError(null);
    setAdminNotes("");
    setSelectedRequest(req);
    setDialogMode(mode);
  };

  const closeDialog = () => {
    if (deleteMutation.isPending || rejectMutation.isPending) return;
    setDialogMode(null);
    setSelectedRequest(null);
    setAdminNotes("");
    setActionError(null);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-lg font-semibold text-foreground">Account deletion requests</h2>
          <p className="text-sm text-muted-foreground">
            Review user-submitted deletion reasons and permanently delete accounts from Supabase
            Auth and app tables.
          </p>
        </div>
        <button
          type="button"
          onClick={() => refetch()}
          disabled={isFetching}
          className="inline-flex items-center gap-2 rounded-md border border-border bg-background px-3 py-2 text-sm font-medium hover:bg-muted disabled:opacity-50"
        >
          <RefreshCw className={`h-4 w-4 ${isFetching ? "animate-spin" : ""}`} />
          Refresh
        </button>
      </div>

      {feedback ? (
        <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700" />
          <span>{feedback}</span>
        </div>
      ) : null}

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-lg border border-border bg-card p-3.5">
          <div className="text-xs text-muted-foreground">Total requests</div>
          <p className="mt-1 text-2xl font-bold">{counts.total}</p>
        </div>
        <div className="rounded-lg border border-border bg-card p-3.5">
          <div className="text-xs text-amber-700">Pending review</div>
          <p className="mt-1 text-2xl font-bold text-amber-700">{counts.pending}</p>
        </div>
        <div className="rounded-lg border border-border bg-card p-3.5">
          <div className="text-xs text-rose-700">Accounts deleted</div>
          <p className="mt-1 text-2xl font-bold text-rose-700">{counts.deleted}</p>
        </div>
        <div className="rounded-lg border border-border bg-card p-3.5">
          <div className="text-xs text-muted-foreground">Rejected / cancelled</div>
          <p className="mt-1 text-2xl font-bold">{counts.closed}</p>
        </div>
      </div>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1 max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by user, email, or reason..."
            className="w-full rounded-md border border-input bg-background py-2 pl-9 pr-3 text-sm outline-none focus:ring-2 focus:ring-primary/30"
          />
        </div>
        <div className="flex flex-wrap gap-1.5">
          {(["all", "pending", "deleted", "rejected", "cancelled"] as const).map((key) => (
            <button
              key={key}
              type="button"
              onClick={() => setStatusFilter(key)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium capitalize transition-colors ${
                statusFilter === key
                  ? "bg-primary text-primary-foreground"
                  : "border border-border bg-background text-muted-foreground hover:bg-muted"
              }`}
            >
              {key}
            </button>
          ))}
        </div>
      </div>

      {error ? (
        <div className="rounded-lg border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
          Failed to load deletion requests: {error instanceof Error ? error.message : "Unknown error"}
        </div>
      ) : isLoading ? (
        <div className="rounded-lg border border-border bg-card p-8 text-center text-sm text-muted-foreground">
          Loading account deletion requests...
        </div>
      ) : filteredRequests.length === 0 ? (
        <div className="rounded-lg border border-border bg-card p-8 text-center text-sm text-muted-foreground">
          No account deletion requests match the current filter.
        </div>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-border bg-card">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-border bg-muted/50 text-xs uppercase text-muted-foreground">
              <tr>
                <th className="px-4 py-3 font-medium">User</th>
                <th className="px-4 py-3 font-medium">Reason &amp; Details</th>
                <th className="px-4 py-3 font-medium">Requested On</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-4 py-3 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {filteredRequests.map((r) => (
                <tr key={r.id} className="align-top hover:bg-muted/30">
                  <td className="px-4 py-3">
                    <div className="font-medium text-foreground">{r.user_name || "User"}</div>
                    <div className="text-xs text-muted-foreground">{r.user_email || r.user_id}</div>
                    <div className="mt-1 flex flex-wrap gap-1">
                      {r.isPaidSubscriber ? (
                        <span className="inline-flex rounded bg-primary/10 px-1.5 py-0.5 text-[11px] font-medium text-primary">
                          Active Paid Plan
                        </span>
                      ) : r.accountStillExists ? (
                        <span className="inline-flex rounded bg-muted px-1.5 py-0.5 text-[11px] text-muted-foreground">
                          Free User
                        </span>
                      ) : (
                        <span className="inline-flex rounded bg-muted px-1.5 py-0.5 text-[11px] text-muted-foreground">
                          Auth Removed
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="max-w-md px-4 py-3">
                    <div className="font-medium text-foreground">{r.reason}</div>
                    <p className="mt-1 whitespace-pre-wrap text-xs text-muted-foreground">
                      {r.details}
                    </p>
                    {r.admin_notes ? (
                      <p className="mt-1.5 rounded bg-muted/60 px-2 py-1 text-[11px] text-muted-foreground">
                        <span className="font-medium text-foreground">Admin note:</span>{" "}
                        {r.admin_notes}
                      </p>
                    ) : null}
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap text-xs text-muted-foreground">
                    <div>{formatDateTime(r.created_at)}</div>
                    {r.processed_at ? (
                      <div className="mt-1 text-[11px]">
                        Processed: {formatDateTime(r.processed_at)}
                      </div>
                    ) : null}
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap">
                    <StatusBadge status={r.status} />
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap text-right">
                    {r.status === "pending" ? (
                      <div className="flex justify-end gap-2">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => openDialog(r, "reject")}
                        >
                          Reject
                        </Button>
                        <Button
                          type="button"
                          variant="destructive"
                          size="sm"
                          onClick={() => openDialog(r, "delete")}
                        >
                          <Trash2 className="size-3.5" />
                          Delete account
                        </Button>
                      </div>
                    ) : (
                      <span className="text-xs text-muted-foreground">—</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Dialog open={dialogMode !== null} onOpenChange={(open) => (!open ? closeDialog() : null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              {dialogMode === "delete" ? (
                <>
                  <AlertTriangle className="size-5 text-destructive" />
                  Confirm permanent account deletion
                </>
              ) : (
                "Reject deletion request"
              )}
            </DialogTitle>
            <DialogDescription>
              {dialogMode === "delete"
                ? `This will permanently delete ${selectedRequest?.user_email || selectedRequest?.user_name || "this user"}'s authentication account, profile, subscription access, payment order history, and device logs. This cannot be undone.`
                : `Mark the deletion request from ${selectedRequest?.user_email || selectedRequest?.user_name || "this user"} as rejected without deleting their account.`}
            </DialogDescription>
          </DialogHeader>

          {selectedRequest ? (
            <div className="space-y-3">
              <div className="rounded-lg border border-border bg-muted/40 p-3 text-xs space-y-1">
                <p>
                  <span className="font-medium text-foreground">User:</span>{" "}
                  {selectedRequest.user_name || "User"} ({selectedRequest.user_email || selectedRequest.user_id})
                </p>
                <p>
                  <span className="font-medium text-foreground">Reason:</span>{" "}
                  {selectedRequest.reason}
                </p>
                <p className="whitespace-pre-wrap text-muted-foreground">
                  {selectedRequest.details}
                </p>
              </div>

              {selectedRequest.isPaidSubscriber && dialogMode === "delete" ? (
                <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900">
                  Note: This user currently has an active paid subscription ending{" "}
                  {formatDateTime(selectedRequest.subscriptionEndsAt)}.
                </div>
              ) : null}

              <div className="space-y-1.5">
                <Label htmlFor="admin-deletion-notes">Admin notes (optional)</Label>
                <Textarea
                  id="admin-deletion-notes"
                  rows={3}
                  maxLength={500}
                  value={adminNotes}
                  onChange={(e) => setAdminNotes(e.target.value)}
                  placeholder={
                    dialogMode === "delete"
                      ? "Optional audit note (e.g., verified user request)..."
                      : "Optional reason for rejecting this request..."
                  }
                />
              </div>

              {actionError ? (
                <p className="text-sm text-destructive">{actionError}</p>
              ) : null}
            </div>
          ) : null}

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={closeDialog}
              disabled={deleteMutation.isPending || rejectMutation.isPending}
            >
              Cancel
            </Button>
            {dialogMode === "delete" && selectedRequest ? (
              <Button
                type="button"
                variant="destructive"
                disabled={deleteMutation.isPending}
                onClick={() =>
                  deleteMutation.mutate({ requestId: selectedRequest.id, notes: adminNotes })
                }
              >
                {deleteMutation.isPending ? (
                  <Loader2 className="size-4 animate-spin" />
                ) : (
                  <Trash2 className="size-4" />
                )}
                Permanently delete account
              </Button>
            ) : dialogMode === "reject" && selectedRequest ? (
              <Button
                type="button"
                disabled={rejectMutation.isPending}
                onClick={() =>
                  rejectMutation.mutate({ requestId: selectedRequest.id, notes: adminNotes })
                }
              >
                {rejectMutation.isPending ? (
                  <Loader2 className="size-4 animate-spin" />
                ) : null}
                Confirm reject
              </Button>
            ) : null}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
