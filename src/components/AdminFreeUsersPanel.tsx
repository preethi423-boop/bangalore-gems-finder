import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  CheckCircle2,
  Clock,
  Pencil,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  ShieldAlert,
  Users,
  X,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import {
  listFreeUsers,
  updateGlobalFreeTrialDays,
  updateUserFreeTrialDays,
  type AdminFreeUser,
  type FreeUserStatus,
} from "@/lib/admin-free-users.functions";
import { MAX_FREE_TRIAL_DAYS, MIN_FREE_TRIAL_DAYS } from "@/lib/subscription";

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

function StatusBadge({ status }: { status: FreeUserStatus }) {
  if (status === "active") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-medium text-emerald-800">
        <CheckCircle2 className="h-3.5 w-3.5" />
        Active
      </span>
    );
  }
  if (status === "expiring") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-medium text-amber-800">
        <Clock className="h-3.5 w-3.5" />
        Expiring soon
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2.5 py-0.5 text-xs font-medium text-rose-800">
      <ShieldAlert className="h-3.5 w-3.5" />
      Expired (Search blocked)
    </span>
  );
}

const QUICK_DAYS = [2, 7, 14, 30, 60, 90] as const;

export function AdminFreeUsersPanel() {
  const fetchFreeUsers = useServerFn(listFreeUsers);
  const saveGlobalDaysFn = useServerFn(updateGlobalFreeTrialDays);
  const saveUserDaysFn = useServerFn(updateUserFreeTrialDays);
  const queryClient = useQueryClient();

  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | FreeUserStatus>("all");
  const [globalDaysInput, setGlobalDaysInput] = useState("2");
  const [globalFeedback, setGlobalFeedback] = useState<string | null>(null);

  const [editingUserId, setEditingUserId] = useState<string | null>(null);
  const [userDaysInput, setUserDaysInput] = useState("");
  const [userActionFeedback, setUserActionFeedback] = useState<string | null>(null);

  const { data, isLoading, isFetching, error, refetch } = useQuery({
    queryKey: ["admin-free-users"],
    queryFn: async () => {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (!session?.access_token) throw new Error("Admin session not found.");
      return fetchFreeUsers({ data: { accessToken: session.access_token } });
    },
  });

  const users = data?.users ?? [];
  const trialDurationDays = data?.trialDurationDays ?? 2;

  useEffect(() => {
    if (data?.trialDurationDays != null) {
      setGlobalDaysInput(String(data.trialDurationDays));
    }
  }, [data?.trialDurationDays]);

  const updateGlobalMutation = useMutation({
    mutationFn: async (days: number) => {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (!session?.access_token) throw new Error("Admin session not found.");
      return saveGlobalDaysFn({
        data: { accessToken: session.access_token, trialDurationDays: days },
      });
    },
    onSuccess: async (res) => {
      setGlobalFeedback(`Default free duration updated to ${res.trialDurationDays} days.`);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["admin-free-users"] }),
        queryClient.invalidateQueries({ queryKey: ["subscription-access"] }),
        queryClient.invalidateQueries({ queryKey: ["device-access"] }),
      ]);
    },
  });

  const updateUserMutation = useMutation({
    mutationFn: async ({
      targetUserId,
      customTrialDays,
    }: {
      targetUserId: string;
      customTrialDays: number | null;
    }) => {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (!session?.access_token) throw new Error("Admin session not found.");
      return saveUserDaysFn({
        data: {
          accessToken: session.access_token,
          targetUserId,
          customTrialDays,
        },
      });
    },
    onSuccess: async (res) => {
      setEditingUserId(null);
      setUserDaysInput("");
      setUserActionFeedback(
        res.customTrialDays === null
          ? "Reset user back to default free days."
          : `Updated user's free period to ${res.customTrialDays} days.`,
      );
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["admin-free-users"] }),
        queryClient.invalidateQueries({ queryKey: ["subscription-access"] }),
      ]);
    },
  });

  const counts = useMemo(() => {
    let active = 0;
    let expiring = 0;
    let expired = 0;
    for (const u of users) {
      if (u.status === "active") active += 1;
      else if (u.status === "expiring") expiring += 1;
      else expired += 1;
    }
    return { total: users.length, active, expiring, expired };
  }, [users]);

  const filteredUsers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return users.filter((u: AdminFreeUser) => {
      if (statusFilter !== "all" && u.status !== statusFilter) return false;
      if (!q) return true;
      return u.displayName.toLowerCase().includes(q) || u.email.toLowerCase().includes(q);
    });
  }, [users, searchQuery, statusFilter]);

  const parsedGlobalDays = Number(globalDaysInput.trim());
  const globalDaysValid =
    Number.isInteger(parsedGlobalDays) &&
    parsedGlobalDays >= MIN_FREE_TRIAL_DAYS &&
    parsedGlobalDays <= MAX_FREE_TRIAL_DAYS;
  const globalDaysDirty = globalDaysValid && parsedGlobalDays !== trialDurationDays;

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-lg font-semibold text-foreground">Free users</h2>
          <p className="text-sm text-muted-foreground">
            Non-subscribed users tracked from their first website login date (current default:{" "}
            <span className="font-medium text-foreground">{trialDurationDays} days</span>).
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

      {/* Global default free days editor */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!globalDaysValid) return;
          setGlobalFeedback(null);
          updateGlobalMutation.mutate(parsedGlobalDays);
        }}
        className="rounded-xl border border-border bg-card p-4 space-y-3"
      >
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div className="space-y-1">
            <label htmlFor="global-free-days" className="text-sm font-semibold text-foreground">
              Default free days for all free users
            </label>
            <p className="text-xs text-muted-foreground">
              Applies to all free users without a custom override ({MIN_FREE_TRIAL_DAYS}–
              {MAX_FREE_TRIAL_DAYS} days from first login).
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input
              id="global-free-days"
              type="number"
              min={MIN_FREE_TRIAL_DAYS}
              max={MAX_FREE_TRIAL_DAYS}
              step={1}
              value={globalDaysInput}
              onChange={(e) => {
                setGlobalDaysInput(e.target.value);
                setGlobalFeedback(null);
              }}
              className="w-24 rounded-md border border-input bg-background px-3 py-1.5 text-sm outline-none focus:ring-2 focus:ring-primary/30"
            />
            <span className="text-xs text-muted-foreground">days</span>
            <button
              type="submit"
              disabled={!globalDaysDirty || updateGlobalMutation.isPending}
              className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
            >
              <Save className="h-3.5 w-3.5" />
              {updateGlobalMutation.isPending ? "Saving..." : "Update default"}
            </button>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-xs text-muted-foreground mr-1">Quick set:</span>
          {QUICK_DAYS.map((preset) => (
            <button
              key={preset}
              type="button"
              onClick={() => {
                setGlobalDaysInput(String(preset));
                setGlobalFeedback(null);
              }}
              className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                globalDaysInput.trim() === String(preset)
                  ? "bg-primary text-primary-foreground"
                  : "border border-border bg-background text-muted-foreground hover:bg-muted"
              }`}
            >
              {preset}d
            </button>
          ))}
        </div>
        {updateGlobalMutation.isError ? (
          <p role="alert" className="text-xs text-destructive">
            {updateGlobalMutation.error instanceof Error
              ? updateGlobalMutation.error.message
              : "Failed to update default free days."}
          </p>
        ) : globalFeedback ? (
          <p role="status" className="text-xs text-emerald-700 font-medium">
            {globalFeedback}
          </p>
        ) : null}
      </form>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-lg border border-border bg-card p-3.5">
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <Users className="h-4 w-4" />
            Total free users
          </div>
          <p className="mt-1 text-2xl font-bold">{counts.total}</p>
        </div>
        <div className="rounded-lg border border-border bg-card p-3.5">
          <div className="text-xs text-emerald-700">Active trial</div>
          <p className="mt-1 text-2xl font-bold text-emerald-700">{counts.active}</p>
        </div>
        <div className="rounded-lg border border-border bg-card p-3.5">
          <div className="text-xs text-amber-700">Expiring (&le;24h)</div>
          <p className="mt-1 text-2xl font-bold text-amber-700">{counts.expiring}</p>
        </div>
        <div className="rounded-lg border border-border bg-card p-3.5">
          <div className="text-xs text-rose-700">Expired (blocked)</div>
          <p className="mt-1 text-2xl font-bold text-rose-700">{counts.expired}</p>
        </div>
      </div>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1 max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by name or email..."
            className="w-full rounded-md border border-input bg-background py-2 pl-9 pr-3 text-sm outline-none focus:ring-2 focus:ring-primary/30"
          />
        </div>
        <div className="flex flex-wrap gap-1.5">
          {(["all", "active", "expiring", "expired"] as const).map((key) => (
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
              {key === "expiring" ? "Expiring soon" : key}
            </button>
          ))}
        </div>
      </div>

      {userActionFeedback ? (
        <div role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-medium text-emerald-800">
          {userActionFeedback}
        </div>
      ) : null}
      {updateUserMutation.isError ? (
        <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs text-rose-800">
          {updateUserMutation.error instanceof Error
            ? updateUserMutation.error.message
            : "Could not update user's free days."}
        </div>
      ) : null}

      {error ? (
        <div className="rounded-lg border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
          Failed to load free users: {error instanceof Error ? error.message : "Unknown error"}
        </div>
      ) : isLoading ? (
        <div className="rounded-lg border border-border bg-card p-8 text-center text-sm text-muted-foreground">
          Loading free users...
        </div>
      ) : filteredUsers.length === 0 ? (
        <div className="rounded-lg border border-border bg-card p-8 text-center text-sm text-muted-foreground">
          No free users match the current filter.
        </div>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-border bg-card">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-border bg-muted/50 text-xs uppercase text-muted-foreground">
              <tr>
                <th className="px-4 py-3 font-medium">User</th>
                <th className="px-4 py-3 font-medium">First Login Date</th>
                <th className="px-4 py-3 font-medium">Free Days Allowed</th>
                <th className="px-4 py-3 font-medium">Free Period Ends</th>
                <th className="px-4 py-3 font-medium text-right">Days Left</th>
                <th className="px-4 py-3 font-medium">Search Status</th>
                <th className="px-4 py-3 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {filteredUsers.map((u) => {
                const isEditing = editingUserId === u.userId;
                return (
                  <tr key={u.userId} className="hover:bg-muted/30">
                    <td className="px-4 py-3">
                      <div className="font-medium text-foreground">{u.displayName}</div>
                      <div className="text-xs text-muted-foreground">{u.email || u.userId}</div>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap text-muted-foreground">
                      {formatDateTime(u.firstLoginAt)}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      {isEditing ? (
                        <div className="flex items-center gap-1.5">
                          <input
                            type="number"
                            min={0}
                            max={MAX_FREE_TRIAL_DAYS}
                            step={1}
                            value={userDaysInput}
                            onChange={(e) => setUserDaysInput(e.target.value)}
                            aria-label={`Free days for ${u.displayName}`}
                            className="w-20 rounded-md border border-input bg-background px-2 py-1 text-xs outline-none focus:ring-2 focus:ring-primary/30"
                          />
                          <span className="text-xs text-muted-foreground">days</span>
                        </div>
                      ) : (
                        <div className="flex items-center gap-1.5">
                          <span className="font-medium text-foreground">
                            {u.effectiveTrialDays}d
                          </span>
                          {u.customTrialDays !== null ? (
                            <span className="rounded-full bg-blue-100 px-2 py-0.5 text-[10px] font-medium text-blue-800">
                              Custom
                            </span>
                          ) : (
                            <span className="text-[11px] text-muted-foreground">default</span>
                          )}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap text-muted-foreground">
                      {formatDateTime(u.freeTrialEndsAt)}
                    </td>
                    <td className="px-4 py-3 text-right font-medium">
                      {u.status === "expired" ? (
                        <span className="text-rose-600">0</span>
                      ) : (
                        <span>{u.daysRemaining}d</span>
                      )}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <StatusBadge status={u.status} />
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap text-right">
                      {isEditing ? (
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            disabled={updateUserMutation.isPending}
                            onClick={() => {
                              const parsed = Number(userDaysInput.trim());
                              if (
                                !Number.isInteger(parsed) ||
                                parsed < 0 ||
                                parsed > MAX_FREE_TRIAL_DAYS
                              ) {
                                return;
                              }
                              setUserActionFeedback(null);
                              updateUserMutation.mutate({
                                targetUserId: u.userId,
                                customTrialDays: parsed,
                              });
                            }}
                            className="inline-flex items-center gap-1 rounded-md bg-primary px-2.5 py-1 text-xs font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
                          >
                            <Save className="h-3 w-3" />
                            Save
                          </button>
                          {u.customTrialDays !== null ? (
                            <button
                              type="button"
                              title="Reset to default free days"
                              disabled={updateUserMutation.isPending}
                              onClick={() => {
                                setUserActionFeedback(null);
                                updateUserMutation.mutate({
                                  targetUserId: u.userId,
                                  customTrialDays: null,
                                });
                              }}
                              className="inline-flex items-center gap-1 rounded-md border border-border bg-background px-2 py-1 text-xs text-muted-foreground hover:bg-muted"
                            >
                              <RotateCcw className="h-3 w-3" />
                              Default
                            </button>
                          ) : null}
                          <button
                            type="button"
                            aria-label="Cancel editing"
                            onClick={() => {
                              setEditingUserId(null);
                              setUserDaysInput("");
                            }}
                            className="rounded-md p-1 text-muted-foreground hover:bg-muted"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setEditingUserId(u.userId);
                            setUserDaysInput(String(u.effectiveTrialDays));
                            setUserActionFeedback(null);
                          }}
                          className="inline-flex items-center gap-1 rounded-md border border-border bg-background px-2.5 py-1 text-xs font-medium text-foreground hover:bg-muted"
                        >
                          <Pencil className="h-3 w-3" />
                          Edit days
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
