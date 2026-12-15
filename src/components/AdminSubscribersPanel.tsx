import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarClock, Loader2, RefreshCw, Save, Search, X } from "lucide-react";
import {
  listPaidSubscribers,
  updateSubscriberValidity,
  type PaidSubscriberRow,
} from "@/lib/admin-subscriptions.functions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";

function toDatetimeLocal(iso: string | null) {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function getValidityStatus(iso: string | null) {
  if (!iso) return { key: "expired" as const, label: "No validity", detail: "Not set" };
  const diffMs = Date.parse(iso) - Date.now();
  if (diffMs <= 0) {
    const daysAgo = Math.max(1, Math.floor(Math.abs(diffMs) / 86400000));
    return { key: "expired" as const, label: "Expired", detail: `Expired ${daysAgo}d ago` };
  }
  const days = Math.floor(diffMs / 86400000);
  const hours = Math.floor((diffMs % 86400000) / 3600000);
  const detail = days > 0 ? `${days}d ${hours}h left` : `${Math.max(1, hours)}h left`;
  if (diffMs <= 7 * 86400000) {
    return { key: "expiring" as const, label: "Expiring soon", detail };
  }
  return { key: "active" as const, label: "Active", detail };
}

export function AdminSubscribersPanel() {
  const fetchSubscribers = useServerFn(listPaidSubscribers);
  const saveValidityFn = useServerFn(updateSubscriberValidity);
  const queryClient = useQueryClient();

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "active" | "expiring" | "expired">("all");
  const [editing, setEditing] = useState<PaidSubscriberRow | null>(null);
  const [dateInput, setDateInput] = useState("");
  const [feedback, setFeedback] = useState<string | null>(null);

  const subscribers = useQuery({
    queryKey: ["admin-paid-subscribers"],
    queryFn: () => fetchSubscribers(),
  });

  const saveMutation = useMutation({
    mutationFn: async ({ userId, iso }: { userId: string; iso: string | null }) =>
      saveValidityFn({ data: { userId, subscriptionEndsAt: iso } }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["admin-paid-subscribers"] });
      await queryClient.invalidateQueries({ queryKey: ["subscription-access"] });
      setFeedback(`Updated subscription validity for ${editing?.displayName ?? "user"}.`);
      setEditing(null);
    },
  });

  const openEditor = (row: PaidSubscriberRow) => {
    setFeedback(null);
    saveMutation.reset();
    setEditing(row);
    setDateInput(toDatetimeLocal(row.subscriptionEndsAt ?? new Date().toISOString()));
  };

  const quickAdjust = (days: number | "expire") => {
    if (days === "expire") {
      setDateInput(toDatetimeLocal(new Date(Date.now() - 60000).toISOString()));
      return;
    }
    const parsed = dateInput ? new Date(dateInput) : new Date();
    const base = Number.isNaN(parsed.getTime()) || parsed.getTime() < Date.now() ? new Date() : parsed;
    base.setTime(base.getTime() + days * 86400000);
    setDateInput(toDatetimeLocal(base.toISOString()));
  };

  const rows = (subscribers.data ?? []).filter((row) => {
    const st = getValidityStatus(row.subscriptionEndsAt);
    if (statusFilter !== "all" && st.key !== statusFilter) return false;
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return `${row.displayName} ${row.email ?? ""} ${row.latestPromoCode ?? ""} ${row.latestTier ?? ""}`
      .toLowerCase()
      .includes(q);
  });

  const activeCount = (subscribers.data ?? []).filter(
    (r) => getValidityStatus(r.subscriptionEndsAt).key !== "expired"
  ).length;

  return (
    <section className="mt-6 space-y-5 border-t border-border pt-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">Paid subscribers</h2>
          <p className="text-xs text-muted-foreground">
            {activeCount} active of {subscribers.data?.length ?? 0} paid users · edit exact validity dates &amp; times
          </p>
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => subscribers.refetch()}
          disabled={subscribers.isFetching}
        >
          <RefreshCw className={`size-4 ${subscribers.isFetching ? "animate-spin" : ""}`} />
          Refresh
        </Button>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative min-w-[220px] flex-1 max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by name, email, or promo code..."
            className="pl-9"
          />
        </div>
        <div className="flex flex-wrap gap-1.5">
          {(["all", "active", "expiring", "expired"] as const).map((key) => (
            <Button
              key={key}
              type="button"
              size="sm"
              variant={statusFilter === key ? "default" : "outline"}
              onClick={() => setStatusFilter(key)}
            >
              {key === "all" ? "All" : key === "expiring" ? "Expiring soon" : key[0].toUpperCase() + key.slice(1)}
            </Button>
          ))}
        </div>
      </div>

      {feedback ? (
        <p role="status" className="text-sm text-primary">
          {feedback}
        </p>
      ) : null}

      {subscribers.isLoading ? (
        <div className="flex items-center gap-2 py-8 text-sm text-muted-foreground">
          <Loader2 className="size-4 animate-spin" /> Loading paid subscribers...
        </div>
      ) : subscribers.isError ? (
        <p role="alert" className="text-sm text-destructive">
          Could not load paid subscribers: {subscribers.error.message}
        </p>
      ) : !rows.length ? (
        <p className="rounded-xl border border-border bg-card p-6 text-center text-sm text-muted-foreground">
          No paid subscribers match the current filter.
        </p>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-border bg-card">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-border bg-muted/40 text-xs uppercase text-muted-foreground">
              <tr>
                <th className="px-4 py-3">User</th>
                <th className="px-4 py-3">Plan &amp; Payment</th>
                <th className="px-4 py-3">Valid Until</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {rows.map((row) => {
                const st = getValidityStatus(row.subscriptionEndsAt);
                return (
                  <tr key={row.userId} className="hover:bg-muted/20">
                    <td className="px-4 py-3">
                      <p className="font-medium text-foreground">{row.displayName}</p>
                      {row.email && row.email !== row.displayName ? (
                        <p className="text-xs text-muted-foreground">{row.email}</p>
                      ) : null}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <div className="flex items-center gap-1.5">
                        <Badge variant="secondary">
                          {row.latestTier === "yearly" ? "Yearly" : row.latestTier === "monthly" ? "Monthly" : "Manual"}
                        </Badge>
                        {row.latestAmountPaise > 0 ? (
                          <span className="font-medium">₹{(row.latestAmountPaise / 100).toFixed(2)}</span>
                        ) : null}
                        {row.latestPromoCode ? (
                          <Badge variant="outline" className="font-mono text-[11px]">
                            {row.latestPromoCode}
                          </Badge>
                        ) : null}
                      </div>
                      {row.latestPaidAt ? (
                        <p className="mt-1 text-xs text-muted-foreground">
                          Paid {new Date(row.latestPaidAt).toLocaleDateString("en-IN")}
                        </p>
                      ) : null}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <p className="font-medium">
                        {row.subscriptionEndsAt
                          ? new Date(row.subscriptionEndsAt).toLocaleString("en-IN")
                          : "Not set"}
                      </p>
                      <p className="text-xs text-muted-foreground">{st.detail}</p>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <Badge variant={st.key === "expired" ? "destructive" : st.key === "expiring" ? "outline" : "default"}>
                        {st.label}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <Button type="button" size="sm" variant="outline" onClick={() => openEditor(row)}>
                        <CalendarClock className="size-4" />
                        Edit validity
                      </Button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {editing ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-2xl border border-border bg-card p-5 shadow-xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-semibold">Edit subscription validity</h3>
                <p className="text-xs text-muted-foreground">
                  {editing.displayName}
                  {editing.email && editing.email !== editing.displayName ? ` (${editing.email})` : ""}
                </p>
              </div>
              <Button type="button" size="icon" variant="ghost" onClick={() => setEditing(null)}>
                <X className="size-4" />
              </Button>
            </div>

            <form
              className="mt-4 space-y-4"
              onSubmit={(e) => {
                e.preventDefault();
                const parsed = new Date(dateInput);
                if (Number.isNaN(parsed.getTime())) return;
                saveMutation.mutate({ userId: editing.userId, iso: parsed.toISOString() });
              }}
            >
              <div className="space-y-1.5">
                <Label htmlFor="valid-until-dt">Valid until (date &amp; time)</Label>
                <Input
                  id="valid-until-dt"
                  type="datetime-local"
                  required
                  value={dateInput}
                  onChange={(e) => setDateInput(e.target.value)}
                />
              </div>

              <div className="space-y-1.5">
                <span className="text-xs font-medium text-muted-foreground">Quick adjust</span>
                <div className="grid grid-cols-3 gap-2">
                  <Button type="button" size="sm" variant="outline" onClick={() => quickAdjust(-7)}>
                    -7 days
                  </Button>
                  <Button type="button" size="sm" variant="outline" onClick={() => quickAdjust(7)}>
                    +7 days
                  </Button>
                  <Button type="button" size="sm" variant="outline" onClick={() => quickAdjust(30)}>
                    +1 month
                  </Button>
                  <Button type="button" size="sm" variant="outline" onClick={() => quickAdjust(90)}>
                    +3 months
                  </Button>
                  <Button type="button" size="sm" variant="outline" onClick={() => quickAdjust(365)}>
                    +1 year
                  </Button>
                  <Button type="button" size="sm" variant="destructive" onClick={() => quickAdjust("expire")}>
                    Expire now
                  </Button>
                </div>
              </div>

              {saveMutation.isError ? (
                <p role="alert" className="text-sm text-destructive">
                  {saveMutation.error.message}
                </p>
              ) : null}

              <div className="flex justify-end gap-2 pt-2">
                <Button type="button" variant="ghost" onClick={() => setEditing(null)}>
                  Cancel
                </Button>
                <Button type="submit" disabled={saveMutation.isPending}>
                  {saveMutation.isPending ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />}
                  Save validity
                </Button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </section>
  );
}
