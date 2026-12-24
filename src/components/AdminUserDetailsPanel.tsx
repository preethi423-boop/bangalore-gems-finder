import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  Activity,
  AlertCircle,
  CheckCircle2,
  Clock,
  Crown,
  Download,
  Eye,
  Inbox,
  KeyRound,
  RefreshCw,
  Search,
  Shield,
  ShieldAlert,
  Smartphone,
  Users,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import {
  listCompleteUserDetails,
  type AdminUserDetail,
  type UserAccountTier,
} from "@/lib/admin-users-details.functions";
import type { GoogleApiActionType, GoogleApiKeySource } from "@/lib/google-api-usage";
import { buildUsersCsv } from "@/lib/admin-users-csv";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

type FilterKey = "all" | "paid" | "free" | "admin" | "with_searches" | "with_requests";
type SortKey = "last_login" | "first_login" | "searches_desc" | "requests_desc" | "name_asc";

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

function formatRelativeTime(iso: string | null): string {
  if (!iso) return "";
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return "";
  const diffMin = Math.max(0, Math.floor((Date.now() - ms) / 60_000));
  if (diffMin < 1) return "Just now";
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDays = Math.floor(diffHr / 24);
  if (diffDays === 1) return "1d ago";
  if (diffDays < 30) return `${diffDays}d ago`;
  const diffMonths = Math.floor(diffDays / 30);
  return `${diffMonths}mo ago`;
}

function formatInr(paise: number): string {
  const rupees = Math.round(paise) / 100;
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: rupees % 1 === 0 ? 0 : 2,
  }).format(rupees);
}

const ACTION_LABELS: Record<GoogleApiActionType, string> = {
  search: "Place search",
  autocomplete: "Autocomplete",
  nearby: "Nearby search",
  on_the_way: "On-the-way search",
  place_details: "Place details",
  route: "Route / EV route",
  tour_plan: "Tour planner",
};

const KEY_SOURCE_LABELS: Record<GoogleApiKeySource, string> = {
  app_key: "App Google key",
  server_key: "Server Google key",
  user_own_key: "User's own key",
};

function TierBadge({ tier }: { tier: UserAccountTier }) {
  if (tier === "admin") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-violet-100 px-2 py-0.5 text-[11px] font-medium text-violet-800">
        <Shield className="h-3 w-3" />
        Admin
      </span>
    );
  }
  if (tier === "paid") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-medium text-emerald-800">
        <Crown className="h-3 w-3" />
        Paid
      </span>
    );
  }
  if (tier === "free_active") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-sky-100 px-2 py-0.5 text-[11px] font-medium text-sky-800">
        <CheckCircle2 className="h-3 w-3" />
        Free · Active
      </span>
    );
  }
  if (tier === "free_expiring") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-medium text-amber-800">
        <Clock className="h-3 w-3" />
        Free · Expiring
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2 py-0.5 text-[11px] font-medium text-rose-800">
      <ShieldAlert className="h-3 w-3" />
      Free · Expired
    </span>
  );
}

export function AdminUserDetailsPanel() {
  const fetchUsers = useServerFn(listCompleteUserDetails);

  const [searchQuery, setSearchQuery] = useState("");
  const [filterKey, setFilterKey] = useState<FilterKey>("all");
  const [sortKey, setSortKey] = useState<SortKey>("last_login");
  const [selectedUser, setSelectedUser] = useState<AdminUserDetail | null>(null);

  const { data, isLoading, isFetching, error, refetch } = useQuery({
    queryKey: ["admin-complete-user-details"],
    queryFn: async () => {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (!session?.access_token) throw new Error("Admin session not found.");
      return fetchUsers({ data: { accessToken: session.access_token } });
    },
  });

  const users = data?.users ?? [];
  const summary = data?.summary;
  const usageTableReady = data?.usageTableReady ?? true;

  const filteredAndSorted = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const filtered = users.filter((u) => {
      if (filterKey === "paid" && u.tier !== "paid") return false;
      if (
        filterKey === "free" &&
        u.tier !== "free_active" &&
        u.tier !== "free_expiring" &&
        u.tier !== "free_expired"
      ) {
        return false;
      }
      if (filterKey === "admin" && u.tier !== "admin") return false;
      if (filterKey === "with_searches" && u.googleSearchCount === 0 && u.googleTotalApiCalls === 0) {
        return false;
      }
      if (filterKey === "with_requests" && u.adminRequestsTotal === 0) return false;

      if (!q) return true;
      return (
        u.displayName.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        u.userId.toLowerCase().includes(q)
      );
    });

    const sorted = [...filtered];
    sorted.sort((a, b) => {
      if (sortKey === "first_login") {
        const ta = a.firstLoginAt ? Date.parse(a.firstLoginAt) : 0;
        const tb = b.firstLoginAt ? Date.parse(b.firstLoginAt) : 0;
        return tb - ta;
      }
      if (sortKey === "searches_desc") {
        if (b.googleSearchCount !== a.googleSearchCount) {
          return b.googleSearchCount - a.googleSearchCount;
        }
        return b.googleTotalApiCalls - a.googleTotalApiCalls;
      }
      if (sortKey === "requests_desc") {
        if (b.adminRequestsTotal !== a.adminRequestsTotal) {
          return b.adminRequestsTotal - a.adminRequestsTotal;
        }
        return b.adminRequestsPending - a.adminRequestsPending;
      }
      if (sortKey === "name_asc") {
        return a.displayName.localeCompare(b.displayName);
      }
      // default: last_login
      const ta = a.lastLoginAt ? Date.parse(a.lastLoginAt) : 0;
      const tb = b.lastLoginAt ? Date.parse(b.lastLoginAt) : 0;
      return tb - ta;
    });
    return sorted;
  }, [users, searchQuery, filterKey, sortKey]);

  const handleExportCsv = () => {
    if (!filteredAndSorted.length) return;
    const csv = buildUsersCsv(filteredAndSorted);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    const today = new Date().toISOString().slice(0, 10);
    a.href = url;
    a.download = `namma-spot-users-${today}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-lg font-semibold text-foreground">Complete user details</h2>
          <p className="text-sm text-muted-foreground">
            All registered accounts with first login, last login, Google API key searches, and
            requests sent to admin.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={!filteredAndSorted.length}
            className="inline-flex items-center gap-2 rounded-md border border-border bg-background px-3 py-2 text-sm font-medium hover:bg-muted disabled:opacity-50"
          >
            <Download className="h-4 w-4" />
            Export CSV
          </button>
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
      </div>

      {/* Migration notice if 0018 not yet applied */}
      {!usageTableReady ? (
        <div className="flex items-start gap-3 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
          <div>
            <p className="font-medium">Google API search tracking table not set up yet</p>
            <p className="mt-0.5 text-xs text-amber-800">
              Run{" "}
              <code className="rounded bg-amber-100 px-1.5 py-0.5 font-mono">
                drizzle/migrations/0018_user_google_api_usage.sql
              </code>{" "}
              once in the Supabase SQL Editor to start recording per-user Google API key searches
              and calls. Login timestamps and admin requests are already live below.
            </p>
          </div>
        </div>
      ) : null}

      {/* Summary KPI cards */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <div className="rounded-lg border border-border bg-card p-3.5">
          <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <Users className="h-3.5 w-3.5" />
            Total users
          </div>
          <p className="mt-1 text-2xl font-bold text-foreground">{summary?.totalUsers ?? 0}</p>
          <p className="mt-0.5 text-[11px] text-muted-foreground">
            {summary?.paidUsers ?? 0} paid · {summary?.freeUsers ?? 0} free ·{" "}
            {summary?.adminUsers ?? 0} admin
          </p>
        </div>

        <div className="rounded-lg border border-border bg-card p-3.5">
          <div className="flex items-center gap-1.5 text-xs text-emerald-700">
            <Activity className="h-3.5 w-3.5" />
            Active (7 days)
          </div>
          <p className="mt-1 text-2xl font-bold text-emerald-700">
            {summary?.activeLast7Days ?? 0}
          </p>
          <p className="mt-0.5 text-[11px] text-muted-foreground">Logged in recently</p>
        </div>

        <div className="rounded-lg border border-border bg-card p-3.5">
          <div className="flex items-center gap-1.5 text-xs text-sky-700">
            <Search className="h-3.5 w-3.5" />
            Google API searches
          </div>
          <p className="mt-1 text-2xl font-bold text-sky-700">
            {summary?.totalGoogleSearches ?? 0}
          </p>
          <p className="mt-0.5 text-[11px] text-muted-foreground">
            App key: {summary?.totalAppKeySearches ?? 0} · Own:{" "}
            {summary?.totalUserOwnKeySearches ?? 0}
          </p>
        </div>

        <div className="rounded-lg border border-border bg-card p-3.5">
          <div className="flex items-center gap-1.5 text-xs text-indigo-700">
            <KeyRound className="h-3.5 w-3.5" />
            Total API calls
          </div>
          <p className="mt-1 text-2xl font-bold text-indigo-700">
            {summary?.totalGoogleApiCalls ?? 0}
          </p>
          <p className="mt-0.5 text-[11px] text-muted-foreground">
            Includes details &amp; routes
          </p>
        </div>

        <div className="rounded-lg border border-border bg-card p-3.5">
          <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <Inbox className="h-3.5 w-3.5" />
            Requests to admin
          </div>
          <p className="mt-1 text-2xl font-bold text-foreground">
            {summary?.totalAdminRequests ?? 0}
          </p>
          <p className="mt-0.5 text-[11px] text-muted-foreground">
            Deletion &amp; device events
          </p>
        </div>

        <div className="rounded-lg border border-border bg-card p-3.5">
          <div className="flex items-center gap-1.5 text-xs text-amber-700">
            <Clock className="h-3.5 w-3.5" />
            Pending requests
          </div>
          <p className="mt-1 text-2xl font-bold text-amber-700">
            {summary?.pendingAdminRequests ?? 0}
          </p>
          <p className="mt-0.5 text-[11px] text-muted-foreground">Awaiting review</p>
        </div>
      </div>

      {/* Search, filter & sort controls */}
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="relative flex-1 max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by name, email, or user ID..."
            className="w-full rounded-md border border-input bg-background py-2 pl-9 pr-3 text-sm outline-none focus:ring-2 focus:ring-primary/30"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                { key: "all", label: "All" },
                { key: "paid", label: "Paid" },
                { key: "free", label: "Free" },
                { key: "admin", label: "Admin" },
                { key: "with_searches", label: "With searches" },
                { key: "with_requests", label: "With admin requests" },
              ] as const
            ).map((tab) => (
              <button
                key={tab.key}
                type="button"
                onClick={() => setFilterKey(tab.key)}
                className={`rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors ${
                  filterKey === tab.key
                    ? "bg-primary text-primary-foreground"
                    : "border border-border bg-background text-muted-foreground hover:bg-muted"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <select
            aria-label="Sort users"
            value={sortKey}
            onChange={(e) => setSortKey(e.target.value as SortKey)}
            className="rounded-md border border-input bg-background px-2.5 py-1.5 text-xs font-medium text-foreground outline-none focus:ring-2 focus:ring-primary/30"
          >
            <option value="last_login">Sort: Last login</option>
            <option value="first_login">Sort: First login</option>
            <option value="searches_desc">Sort: Most Google searches</option>
            <option value="requests_desc">Sort: Most admin requests</option>
            <option value="name_asc">Sort: Name (A–Z)</option>
          </select>
        </div>
      </div>

      {/* Main users table */}
      {error ? (
        <div className="rounded-lg border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
          Failed to load user details: {error instanceof Error ? error.message : "Unknown error"}
        </div>
      ) : isLoading ? (
        <div className="rounded-lg border border-border bg-card p-8 text-center text-sm text-muted-foreground">
          Loading complete user details...
        </div>
      ) : filteredAndSorted.length === 0 ? (
        <div className="rounded-lg border border-border bg-card p-8 text-center text-sm text-muted-foreground">
          No users match the current search or filter.
        </div>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-border bg-card">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-border bg-muted/50 text-xs uppercase text-muted-foreground">
              <tr>
                <th className="px-4 py-3 font-medium">User</th>
                <th className="px-4 py-3 font-medium">First Login</th>
                <th className="px-4 py-3 font-medium">Last Login</th>
                <th className="px-4 py-3 font-medium text-right">Google API Searches</th>
                <th className="px-4 py-3 font-medium text-right">Requests to Admin</th>
                <th className="px-4 py-3 font-medium text-right">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {filteredAndSorted.map((u) => {
                const relLast = formatRelativeTime(u.lastLoginAt);
                return (
                  <tr key={u.userId} className="hover:bg-muted/30">
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-medium text-foreground">{u.displayName}</span>
                        <TierBadge tier={u.tier} />
                      </div>
                      <div className="mt-0.5 text-xs text-muted-foreground">
                        {u.email || u.userId}
                      </div>
                    </td>

                    <td className="px-4 py-3 whitespace-nowrap text-xs text-muted-foreground">
                      <div className="font-medium text-foreground">
                        {formatDateTime(u.firstLoginAt)}
                      </div>
                      <div className="text-[11px] capitalize text-muted-foreground">
                        via {u.authProvider}
                      </div>
                    </td>

                    <td className="px-4 py-3 whitespace-nowrap text-xs text-muted-foreground">
                      <div className="font-medium text-foreground">
                        {formatDateTime(u.lastLoginAt)}
                      </div>
                      {relLast ? (
                        <div className="text-[11px] text-muted-foreground">{relLast}</div>
                      ) : null}
                    </td>

                    <td className="px-4 py-3 whitespace-nowrap text-right">
                      <div className="text-sm font-semibold text-foreground">
                        {u.googleSearchCount}
                      </div>
                      <div className="text-[11px] text-muted-foreground">
                        App: {u.appKeySearchCount} · Own: {u.userOwnKeySearchCount}
                      </div>
                      {u.googleTotalApiCalls > u.googleSearchCount ? (
                        <div className="text-[10px] text-muted-foreground">
                          ({u.googleTotalApiCalls} total API calls)
                        </div>
                      ) : null}
                    </td>

                    <td className="px-4 py-3 whitespace-nowrap text-right">
                      <div className="inline-flex items-center justify-end gap-1.5">
                        <span className="text-sm font-semibold text-foreground">
                          {u.adminRequestsTotal}
                        </span>
                        {u.adminRequestsPending > 0 ? (
                          <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-medium text-amber-800">
                            {u.adminRequestsPending} pending
                          </span>
                        ) : null}
                      </div>
                      <div className="text-[11px] text-muted-foreground">
                        {u.deletionRequestsCount > 0 || u.deviceMismatchCount > 0
                          ? `${u.deletionRequestsCount} deletion · ${u.deviceMismatchCount} device`
                          : "None"}
                      </div>
                    </td>

                    <td className="px-4 py-3 whitespace-nowrap text-right">
                      <button
                        type="button"
                        onClick={() => setSelectedUser(u)}
                        className="inline-flex items-center gap-1 rounded-md border border-border bg-background px-2.5 py-1.5 text-xs font-medium text-foreground hover:bg-muted"
                      >
                        <Eye className="h-3.5 w-3.5" />
                        View
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Complete user detail dialog */}
      <Dialog open={Boolean(selectedUser)} onOpenChange={(open) => !open && setSelectedUser(null)}>
        <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto">
          {selectedUser ? (
            <>
              <DialogHeader>
                <DialogTitle className="flex flex-wrap items-center gap-2">
                  <span>{selectedUser.displayName}</span>
                  <TierBadge tier={selectedUser.tier} />
                </DialogTitle>
                <DialogDescription>
                  {selectedUser.email || "No email"} · ID:{" "}
                  <code className="text-xs">{selectedUser.userId}</code>
                </DialogDescription>
              </DialogHeader>

              <div className="space-y-4 text-sm">
                {/* Login & Account Info */}
                <div className="grid grid-cols-1 gap-3 rounded-lg border border-border bg-muted/30 p-3.5 sm:grid-cols-2">
                  <div>
                    <div className="text-xs text-muted-foreground">First login</div>
                    <div className="font-medium text-foreground">
                      {formatDateTime(selectedUser.firstLoginAt)}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-muted-foreground">Last login</div>
                    <div className="font-medium text-foreground">
                      {formatDateTime(selectedUser.lastLoginAt)}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-muted-foreground">Account created</div>
                    <div className="font-medium text-foreground">
                      {formatDateTime(selectedUser.accountCreatedAt)}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-muted-foreground">Sign-in method</div>
                    <div className="font-medium capitalize text-foreground">
                      {selectedUser.authProvider}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-muted-foreground">Subscription / Trial</div>
                    <div className="font-medium text-foreground">
                      {selectedUser.tier === "paid"
                        ? `Paid until ${formatDateTime(selectedUser.subscriptionEndsAt)}`
                        : selectedUser.tier === "admin"
                          ? "Unlimited (Admin)"
                          : `Free (${selectedUser.effectiveTrialDays}d) · ends ${formatDateTime(selectedUser.freeTrialEndsAt)}`}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-muted-foreground">Payments &amp; Device</div>
                    <div className="font-medium text-foreground">
                      {selectedUser.paidOrdersCount > 0
                        ? `${selectedUser.paidOrdersCount} order(s) · ${formatInr(selectedUser.totalPaidPaise)}`
                        : "No paid orders"}
                    </div>
                    {selectedUser.registeredDeviceLabel ? (
                      <div className="mt-0.5 inline-flex items-center gap-1 text-xs text-muted-foreground">
                        <Smartphone className="h-3 w-3" />
                        {selectedUser.registeredDeviceLabel}
                      </div>
                    ) : null}
                  </div>
                </div>

                {/* Google API Key Usage */}
                <div className="rounded-lg border border-border p-3.5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold text-foreground">
                      Google API key searches &amp; usage
                    </h3>
                    <span className="text-xs text-muted-foreground">
                      Last search: {formatDateTime(selectedUser.lastSearchAt)}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    <div className="rounded-md bg-muted/40 p-2.5">
                      <div className="text-[11px] text-muted-foreground">Total searches</div>
                      <div className="text-lg font-bold">{selectedUser.googleSearchCount}</div>
                    </div>
                    <div className="rounded-md bg-muted/40 p-2.5">
                      <div className="text-[11px] text-muted-foreground">App/Admin key</div>
                      <div className="text-lg font-bold text-sky-700">
                        {selectedUser.appKeySearchCount}
                      </div>
                    </div>
                    <div className="rounded-md bg-muted/40 p-2.5">
                      <div className="text-[11px] text-muted-foreground">User own key</div>
                      <div className="text-lg font-bold text-emerald-700">
                        {selectedUser.userOwnKeySearchCount}
                      </div>
                    </div>
                    <div className="rounded-md bg-muted/40 p-2.5">
                      <div className="text-[11px] text-muted-foreground">All API calls</div>
                      <div className="text-lg font-bold">{selectedUser.googleTotalApiCalls}</div>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-1.5 text-xs">
                    {(Object.keys(selectedUser.apiBreakdown) as GoogleApiActionType[]).map(
                      (key) => (
                        <span
                          key={key}
                          className="rounded-full border border-border bg-background px-2.5 py-0.5 text-muted-foreground"
                        >
                          {ACTION_LABELS[key]}:{" "}
                          <strong className="text-foreground">
                            {selectedUser.apiBreakdown[key]}
                          </strong>
                        </span>
                      ),
                    )}
                  </div>

                  {selectedUser.recentSearches.length > 0 ? (
                    <div className="space-y-1.5">
                      <div className="text-xs font-medium text-muted-foreground">
                        Recent Google API activity
                      </div>
                      <div className="divide-y divide-border rounded-md border border-border text-xs">
                        {selectedUser.recentSearches.map((item, idx) => (
                          <div
                            key={`${item.createdAt}-${idx}`}
                            className="flex flex-wrap items-center justify-between gap-2 px-3 py-1.5"
                          >
                            <div className="min-w-0 flex-1">
                              <span className="font-medium text-foreground">
                                {ACTION_LABELS[item.actionType]}
                              </span>
                              {item.queryText ? (
                                <span className="ml-1.5 text-muted-foreground">
                                  “{item.queryText}”
                                </span>
                              ) : null}
                            </div>
                            <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
                              <span className="rounded bg-muted px-1.5 py-0.5">
                                {KEY_SOURCE_LABELS[item.keySource]}
                              </span>
                              <span>{formatDateTime(item.createdAt)}</span>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  ) : (
                    <p className="text-xs text-muted-foreground">
                      No Google API searches recorded for this user yet.
                    </p>
                  )}
                </div>

                {/* Requests to Admin */}
                <div className="rounded-lg border border-border p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-semibold text-foreground">
                      Requests to admin ({selectedUser.adminRequestsTotal})
                    </h3>
                    <span className="text-xs text-muted-foreground">
                      {selectedUser.deletionRequestsCount} deletion ·{" "}
                      {selectedUser.deviceMismatchCount} device mismatch
                    </span>
                  </div>

                  {selectedUser.adminRequests.length > 0 ? (
                    <div className="divide-y divide-border rounded-md border border-border text-xs">
                      {selectedUser.adminRequests.map((req) => (
                        <div
                          key={req.id}
                          className="flex flex-wrap items-center justify-between gap-2 px-3 py-2"
                        >
                          <div className="min-w-0 flex-1">
                            <span className="font-medium text-foreground">
                              {req.requestType === "account_deletion"
                                ? "Account deletion request"
                                : "Device access / mismatch"}
                            </span>
                            {req.reason ? (
                              <span className="ml-1.5 text-muted-foreground">— {req.reason}</span>
                            ) : null}
                          </div>
                          <div className="flex items-center gap-2">
                            <span
                              className={`rounded-full px-2 py-0.5 text-[10px] font-medium capitalize ${
                                req.status === "pending"
                                  ? "bg-amber-100 text-amber-800"
                                  : req.status === "deleted"
                                    ? "bg-rose-100 text-rose-800"
                                    : "bg-muted text-muted-foreground"
                              }`}
                            >
                              {req.status}
                            </span>
                            <span className="text-[11px] text-muted-foreground">
                              {formatDateTime(req.createdAt)}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-muted-foreground">
                      This user has not submitted any requests to the admin.
                    </p>
                  )}
                </div>
              </div>
            </>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}
