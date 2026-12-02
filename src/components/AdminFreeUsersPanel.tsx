import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { RefreshCw, Search, Users, Clock, ShieldAlert, CheckCircle2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import {
  listFreeUsers,
  type AdminFreeUser,
  type FreeUserStatus,
} from "@/lib/admin-free-users.functions";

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

export function AdminFreeUsersPanel() {
  const fetchFreeUsers = useServerFn(listFreeUsers);
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | FreeUserStatus>("all");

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

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-lg font-semibold text-foreground">Free users</h2>
          <p className="text-sm text-muted-foreground">
            Non-subscribed users tracked from their first website login date (current free duration:{" "}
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
                <th className="px-4 py-3 font-medium">Last Login</th>
                <th className="px-4 py-3 font-medium">Free Period Ends</th>
                <th className="px-4 py-3 font-medium text-right">Days Left</th>
                <th className="px-4 py-3 font-medium">Search Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {filteredUsers.map((u) => (
                <tr key={u.userId} className="hover:bg-muted/30">
                  <td className="px-4 py-3">
                    <div className="font-medium text-foreground">{u.displayName}</div>
                    <div className="text-xs text-muted-foreground">{u.email || u.userId}</div>
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap text-muted-foreground">
                    {formatDateTime(u.firstLoginAt)}
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap text-muted-foreground">
                    {formatDateTime(u.lastLoginAt)}
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap text-muted-foreground">
                    {formatDateTime(u.freeTrialEndsAt)}
                  </td>
                  <td className="px-4 py-3 text-right font-medium">
                    {u.status === "expired" ? <span className="text-rose-600">0</span> : <span>{u.daysRemaining}d</span>}
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap">
                    <StatusBadge status={u.status} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
