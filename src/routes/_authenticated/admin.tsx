import { createFileRoute, useNavigate, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Loader2, Trash2, Plus, MapPin, LogOut, ShieldAlert } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { clearReturningUserAutoLogin, useAuth } from "@/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { SubscriptionAdmin } from "@/components/SubscriptionAdmin";
import { AdminSubscribersPanel } from "@/components/AdminSubscribersPanel";
import { AdminFreeUsersPanel } from "@/components/AdminFreeUsersPanel";
import { AdminUserDetailsPanel } from "@/components/AdminUserDetailsPanel";
import { AdminPromoCodesPanel } from "@/components/AdminPromoCodesPanel";
import { AdminDeletionRequestsPanel } from "@/components/AdminDeletionRequestsPanel";
import { AdminNotificationsPanel } from "@/components/AdminNotificationsPanel";
import { AdminDemoVideosPanel } from "@/components/AdminDemoVideosPanel";
import { AdminSeasonalToursPanel } from "@/components/AdminSeasonalToursPanel";
import { AdminRoadTripsPanel } from "@/components/AdminRoadTripsPanel";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

export const Route = createFileRoute("/_authenticated/admin")({
  head: () => ({
    meta: [
      { title: "Admin dashboard – Namma Spot" },
      {
        name: "description",
        content:
          "Manage Namma Spot subscription prices, paid subscribers, free users, notifications, demo videos, promo codes, account deletion requests and sponsored promotions.",
      },
      { property: "og:title", content: "Admin dashboard – Namma Spot" },
      {
        property: "og:description",
        content:
          "Manage subscription access, paid subscribers, free users, notifications, demo videos, promo codes, account deletion requests and promotions in Namma Spot.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: AdminPage,
});

type Promotion = {
  id: string;
  title: string;
  offer: string;
  sponsor: string;
  active: boolean;
  sort_order: number;
};

function AdminPage() {
  const { isAdmin, loading, user } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [form, setForm] = useState({ title: "", offer: "", sponsor: "", sort_order: 0 });

  const promos = useQuery({
    queryKey: ["promotions", "all"],
    enabled: isAdmin,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("promotions")
        .select("id,title,offer,sponsor,active,sort_order")
        .order("sort_order", { ascending: true });
      if (error) throw error;
      return data as Promotion[];
    },
  });

  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["promotions"] });

  const create = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from("promotions").insert({
        title: form.title,
        offer: form.offer,
        sponsor: form.sponsor,
        sort_order: Number(form.sort_order) || 0,
        created_by: user?.id ?? null,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      setForm({ title: "", offer: "", sponsor: "", sort_order: 0 });
      invalidate();
    },
  });

  const toggle = useMutation({
    mutationFn: async (p: Promotion) => {
      const { error } = await supabase
        .from("promotions")
        .update({ active: !p.active })
        .eq("id", p.id);
      if (error) throw error;
    },
    onSuccess: invalidate,
  });

  const remove = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("promotions").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: invalidate,
  });

  const signOut = async () => {
    clearReturningUserAutoLogin();
    await queryClient.cancelQueries();
    queryClient.clear();
    await supabase.auth.signOut();
    navigate({ to: "/auth", replace: true });
  };

  if (loading) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-background">
        <Loader2 className="size-5 animate-spin text-muted-foreground" />
      </main>
    );
  }

  if (!isAdmin) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-background px-4">
        <div className="max-w-sm rounded-2xl border border-border bg-card p-6 text-center">
          <ShieldAlert className="mx-auto size-6 text-destructive" />
          <h1 className="mt-2 text-base font-semibold">Admins only</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            This account can't manage subscriptions or promo codes. The first account created on
            this app is the admin.
          </p>
          <div className="mt-4 flex justify-center gap-2">
            <Button variant="secondary" size="sm" onClick={signOut}>
              Sign out
            </Button>
            <Button asChild size="sm">
              <Link to="/">Back to map</Link>
            </Button>
          </div>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-background px-4 py-6">
      <div className="mx-auto w-full max-w-6xl">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold">Admin dashboard</h1>
            <p className="text-sm text-muted-foreground">
              Namma Spot · Access, user details, paid subscribers, free users, notifications, demo videos,
              promo codes, deletion requests &amp; promotions
            </p>
          </div>
          <div className="flex gap-2">
            <Button asChild variant="ghost" size="sm">
              <Link to="/">
                <MapPin className="size-4" /> Map
              </Link>
            </Button>
            <Button variant="secondary" size="sm" onClick={signOut}>
              <LogOut className="size-4" /> Sign out
            </Button>
          </div>
        </div>

        <Tabs defaultValue="access" className="mt-6">
          <TabsList aria-label="Administration sections" className="flex-wrap h-auto">
            <TabsTrigger value="access">Subscription access</TabsTrigger>
            <TabsTrigger value="user-details">User details</TabsTrigger>
            <TabsTrigger value="subscribers">Paid subscribers</TabsTrigger>
            <TabsTrigger value="free-users">Free users</TabsTrigger>
            <TabsTrigger value="notifications">Notifications</TabsTrigger>
            <TabsTrigger value="demo-videos">Demo videos</TabsTrigger>
            <TabsTrigger value="seasonal-tours">Seasonal tours</TabsTrigger>
            <TabsTrigger value="road-trips">Road Trips Today</TabsTrigger>
            <TabsTrigger value="promo-codes">Promo codes</TabsTrigger>
            <TabsTrigger value="deletion-requests">Deletion requests</TabsTrigger>
            <TabsTrigger value="promotions">Promotions</TabsTrigger>
          </TabsList>
          <TabsContent value="access">{user ? <SubscriptionAdmin userId={user.id} /> : null}</TabsContent>
          <TabsContent value="user-details" className="mt-5"><AdminUserDetailsPanel /></TabsContent>
          <TabsContent value="subscribers"><AdminSubscribersPanel /></TabsContent>
          <TabsContent value="free-users" className="mt-5"><AdminFreeUsersPanel /></TabsContent>
          <TabsContent value="notifications" className="mt-5"><AdminNotificationsPanel /></TabsContent>
          <TabsContent value="demo-videos" className="mt-5"><AdminDemoVideosPanel /></TabsContent>
          <TabsContent value="seasonal-tours" className="mt-5"><AdminSeasonalToursPanel /></TabsContent>
          <TabsContent value="road-trips" className="mt-5"><AdminRoadTripsPanel /></TabsContent>
          <TabsContent value="promo-codes"><AdminPromoCodesPanel /></TabsContent>
          <TabsContent value="deletion-requests" className="mt-5"><AdminDeletionRequestsPanel /></TabsContent>
          <TabsContent value="promotions" className="max-w-2xl">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                create.mutate();
              }}
              className="mt-5 space-y-3 rounded-2xl border border-border bg-card p-4"
            >
              <h2 className="text-sm font-semibold">Add a promotion</h2>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="title">Product / title</Label>
                  <Input
                    id="title"
                    required
                    value={form.title}
                    onChange={(e) => setForm({ ...form, title: e.target.value })}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="offer">Offer</Label>
                  <Input
                    id="offer"
                    required
                    value={form.offer}
                    onChange={(e) => setForm({ ...form, offer: e.target.value })}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="sponsor">Sponsor</Label>
                  <Input
                    id="sponsor"
                    required
                    value={form.sponsor}
                    onChange={(e) => setForm({ ...form, sponsor: e.target.value })}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="order">Display order</Label>
                  <Input
                    id="order"
                    type="number"
                    value={form.sort_order}
                    onChange={(e) => setForm({ ...form, sort_order: Number(e.target.value) })}
                  />
                </div>
              </div>
              <Button type="submit" size="sm" disabled={create.isPending}>
                {create.isPending ? <Loader2 className="size-4 animate-spin" /> : <Plus className="size-4" />}
                Add promotion
              </Button>
              {create.isError ? (
                <p className="text-sm text-destructive">Could not save that promotion.</p>
              ) : null}
            </form>

            <div className="mt-5 space-y-2">
              {promos.isLoading ? (
                <p className="text-sm text-muted-foreground">Loading promotions…</p>
              ) : promos.data?.length ? (
                promos.data.map((p) => (
                  <div
                    key={p.id}
                    className="flex items-start gap-3 rounded-xl border border-border bg-card p-3"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold">{p.title}</p>
                      <p className="text-xs text-primary">{p.offer}</p>
                      <p className="mt-1 text-[11px] text-muted-foreground">
                        {p.sponsor} · order {p.sort_order}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <Switch
                        checked={p.active}
                        onCheckedChange={() => toggle.mutate(p)}
                        aria-label={`${p.active ? "Hide" : "Show"} ${p.title}`}
                      />
                      <Button
                        size="icon"
                        variant="ghost"
                        aria-label={`Delete ${p.title}`}
                        onClick={() => remove.mutate(p.id)}
                      >
                        <Trash2 className="size-4" />
                      </Button>
                    </div>
                  </div>
                ))
              ) : (
                <p className="text-sm text-muted-foreground">No promotions yet.</p>
              )}
            </div>
          </TabsContent>
        </Tabs>
      </div>
    </main>
  );
}
