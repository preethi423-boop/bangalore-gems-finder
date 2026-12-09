import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Bell, CheckCheck, ExternalLink, Sparkles, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import {
  getMyNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  type UserNotificationItem,
} from "@/lib/notifications.functions";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

const ANON_READ_STORAGE_KEY = "namma_spot_read_notifications_v1";

function loadAnonReadIds(): Set<string> {
  if (typeof window === "undefined") return new Set();
  try {
    const raw = window.localStorage.getItem(ANON_READ_STORAGE_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? new Set(parsed.filter((x) => typeof x === "string")) : new Set();
  } catch {
    return new Set();
  }
}

function saveAnonReadIds(ids: Set<string>) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(ANON_READ_STORAGE_KEY, JSON.stringify(Array.from(ids).slice(-100)));
  } catch {
    // Ignore storage quota errors
  }
}

function formatRelativeTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function UserNotificationsBell({ signedIn }: { signedIn: boolean }) {
  const getMineFn = useServerFn(getMyNotifications);
  const markReadFn = useServerFn(markNotificationRead);
  const markAllReadFn = useServerFn(markAllNotificationsRead);
  const queryClient = useQueryClient();

  const [open, setOpen] = useState(false);
  const [anonReadIds, setAnonReadIds] = useState<Set<string>>(() => loadAnonReadIds());
  const [dismissedBannerIds, setDismissedBannerIds] = useState<Set<string>>(() => new Set());

  useEffect(() => {
    if (!signedIn) {
      setAnonReadIds(loadAnonReadIds());
    }
  }, [signedIn]);

  const query = useQuery({
    queryKey: ["user-notifications", signedIn ? "auth" : "anon"],
    refetchInterval: 60_000,
    refetchOnWindowFocus: true,
    retry: false,
    queryFn: async (): Promise<UserNotificationItem[]> => {
      const db = supabase as any;
      if (signedIn) {
        try {
          const {
            data: { session },
          } = await supabase.auth.getSession();
          if (session?.access_token) {
            return await getMineFn({ data: { accessToken: session.access_token } });
          }
        } catch {
          // Fall back to direct RLS-authorized query
        }
        try {
          const {
            data: { user },
          } = await supabase.auth.getUser();
          if (!user) return [];
          const [{ data: rows, error }, { data: reads }] = await Promise.all([
            db
              .from("user_notifications")
              .select(
                "id,title,message,category,target_type,app_version,action_url,action_label,expires_at,created_at",
              )
              .eq("is_active", true)
              .or(`target_type.eq.all,target_user_id.eq.${user.id}`)
              .order("created_at", { ascending: false })
              .limit(50),
            db
              .from("user_notification_reads")
              .select("notification_id,read_at,dismissed_at")
              .eq("user_id", user.id),
          ]);
          if (error || !Array.isArray(rows)) return [];
          const readMap = new Map<string, { read_at: string | null; dismissed_at: string | null }>();
          for (const r of reads ?? []) {
            if (r.notification_id) {
              readMap.set(r.notification_id, {
                read_at: r.read_at ?? null,
                dismissed_at: r.dismissed_at ?? null,
              });
            }
          }
          const nowIso = new Date().toISOString();
          return rows
            .filter((row: any) => !row.expires_at || row.expires_at > nowIso)
            .map((row: any) => {
              const receipt = readMap.get(row.id);
              return {
                id: row.id,
                title: row.title,
                message: row.message,
                category: row.category,
                target_type: row.target_type,
                app_version: row.app_version ?? null,
                action_url: row.action_url ?? null,
                action_label: row.action_label ?? null,
                expires_at: row.expires_at ?? null,
                created_at: row.created_at,
                isRead: Boolean(receipt?.read_at),
                isDismissed: Boolean(receipt?.dismissed_at),
              };
            });
        } catch {
          return [];
        }
      }

      // Anonymous visitors receive active broadcast ("all") notifications
      try {
        const { data, error } = await db
          .from("user_notifications")
          .select(
            "id,title,message,category,target_type,app_version,action_url,action_label,expires_at,created_at",
          )
          .eq("is_active", true)
          .eq("target_type", "all")
          .order("created_at", { ascending: false })
          .limit(20);
        if (error || !Array.isArray(data)) return [];
        const nowIso = new Date().toISOString();
        const readIds = loadAnonReadIds();
        return data
          .filter((row: any) => !row.expires_at || row.expires_at > nowIso)
          .map((row: any) => ({
            id: row.id,
            title: row.title,
            message: row.message,
            category: row.category,
            target_type: row.target_type,
            app_version: row.app_version ?? null,
            action_url: row.action_url ?? null,
            action_label: row.action_label ?? null,
            expires_at: row.expires_at ?? null,
            created_at: row.created_at,
            isRead: readIds.has(row.id),
            isDismissed: readIds.has(row.id),
          }));
      } catch {
        return [];
      }
    },
  });

  const notifications = useMemo(() => {
    const items = query.data ?? [];
    if (signedIn) return items;
    return items.map((n) => ({
      ...n,
      isRead: n.isRead || anonReadIds.has(n.id),
      isDismissed: n.isDismissed || anonReadIds.has(n.id),
    }));
  }, [query.data, signedIn, anonReadIds]);

  const unreadItems = useMemo(
    () => notifications.filter((n) => !n.isRead),
    [notifications],
  );

  const urgentVersionBanner = useMemo(
    () =>
      notifications.find(
        (n) =>
          n.category === "version_update" &&
          !n.isRead &&
          !n.isDismissed &&
          !dismissedBannerIds.has(n.id),
      ) ?? null,
    [notifications, dismissedBannerIds],
  );

  const markOneMutation = useMutation({
    mutationFn: async ({ id, dismiss }: { id: string; dismiss?: boolean }) => {
      if (!signedIn) {
        const next = new Set(anonReadIds);
        next.add(id);
        setAnonReadIds(next);
        saveAnonReadIds(next);
        return;
      }
      const {
        data: { session },
      } = await supabase.auth.getSession();
      try {
        await markReadFn({
          data: { accessToken: session?.access_token, notificationId: id, dismiss },
        });
      } catch {
        const {
          data: { user },
        } = await supabase.auth.getUser();
        if (user) {
          const nowIso = new Date().toISOString();
          await (supabase as any)
            .from("user_notification_reads")
            .upsert(
              {
                notification_id: id,
                user_id: user.id,
                read_at: nowIso,
                ...(dismiss ? { dismissed_at: nowIso } : {}),
              },
              { onConflict: "notification_id,user_id" },
            );
        }
      }
    },
    onSuccess: () => {
      if (signedIn) {
        queryClient.invalidateQueries({ queryKey: ["user-notifications"] });
      }
    },
  });

  const markAllMutation = useMutation({
    mutationFn: async () => {
      const ids = unreadItems.map((n) => n.id);
      if (ids.length === 0) return;
      if (!signedIn) {
        const next = new Set(anonReadIds);
        for (const id of ids) next.add(id);
        setAnonReadIds(next);
        saveAnonReadIds(next);
        return;
      }
      const {
        data: { session },
      } = await supabase.auth.getSession();
      try {
        await markAllReadFn({
          data: { accessToken: session?.access_token, notificationIds: ids },
        });
      } catch {
        const {
          data: { user },
        } = await supabase.auth.getUser();
        if (user) {
          const nowIso = new Date().toISOString();
          await (supabase as any).from("user_notification_reads").upsert(
            ids.map((id) => ({
              notification_id: id,
              user_id: user.id,
              read_at: nowIso,
              dismissed_at: nowIso,
            })),
            { onConflict: "notification_id,user_id" },
          );
        }
      }
    },
    onSuccess: () => {
      if (signedIn) {
        queryClient.invalidateQueries({ queryKey: ["user-notifications"] });
      }
    },
  });

  const unreadCount = unreadItems.length;

  return (
    <>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button
            type="button"
            variant="outline"
            size="icon"
            className="relative shrink-0 rounded-full"
            aria-label={
              unreadCount > 0
                ? `Notifications (${unreadCount} unread)`
                : "Notifications"
            }
            title="Notifications"
          >
            <Bell className="size-4" />
            {unreadCount > 0 ? (
              <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-[10px] font-bold text-destructive-foreground">
                {unreadCount > 9 ? "9+" : unreadCount}
              </span>
            ) : null}
          </Button>
        </PopoverTrigger>
        <PopoverContent align="end" className="w-80 p-0 sm:w-96">
          <div className="flex items-center justify-between border-b border-border px-3.5 py-2.5">
            <div className="flex items-center gap-2">
              <Bell className="size-4 text-primary" />
              <span className="text-sm font-semibold">Notifications</span>
              {unreadCount > 0 ? (
                <Badge variant="secondary" className="text-[10px]">
                  {unreadCount} new
                </Badge>
              ) : null}
            </div>
            {unreadCount > 0 ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-7 px-2 text-xs"
                disabled={markAllMutation.isPending}
                onClick={() => markAllMutation.mutate()}
              >
                <CheckCheck className="mr-1 size-3.5" />
                Mark all read
              </Button>
            ) : null}
          </div>

          <div className="max-h-96 overflow-y-auto divide-y divide-border">
            {notifications.length === 0 ? (
              <div className="p-6 text-center text-xs text-muted-foreground">
                No notifications right now.
              </div>
            ) : (
              notifications.map((n) => (
                <div
                  key={n.id}
                  className={`space-y-1.5 p-3.5 transition-colors ${
                    n.isRead ? "bg-background" : "bg-primary/5"
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {n.category === "version_update" ? (
                        <Badge variant="default" className="gap-1 text-[10px]">
                          <Sparkles className="size-2.5" />
                          Update
                        </Badge>
                      ) : null}
                      {n.app_version ? (
                        <Badge variant="outline" className="text-[10px]">
                          {n.app_version}
                        </Badge>
                      ) : null}
                      {!n.isRead ? (
                        <span
                          className="h-2 w-2 rounded-full bg-primary"
                          aria-label="Unread"
                        />
                      ) : null}
                    </div>
                    <span className="shrink-0 text-[10px] text-muted-foreground">
                      {formatRelativeTime(n.created_at)}
                    </span>
                  </div>

                  <p className="text-sm font-semibold text-foreground">{n.title}</p>
                  <p className="whitespace-pre-wrap text-xs text-muted-foreground">{n.message}</p>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    {n.action_url ? (
                      <a
                        href={n.action_url}
                        target={n.action_url.startsWith("http") ? "_blank" : undefined}
                        rel={n.action_url.startsWith("http") ? "noreferrer" : undefined}
                        onClick={() => {
                          if (!n.isRead) markOneMutation.mutate({ id: n.id, dismiss: true });
                        }}
                        className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
                      >
                        {n.action_label || "Open"}
                        <ExternalLink className="size-3" />
                      </a>
                    ) : (
                      <span />
                    )}
                    {!n.isRead ? (
                      <button
                        type="button"
                        onClick={() => markOneMutation.mutate({ id: n.id, dismiss: true })}
                        className="text-[11px] font-medium text-muted-foreground hover:text-foreground"
                      >
                        Mark as read
                      </button>
                    ) : null}
                  </div>
                </div>
              ))
            )}
          </div>
        </PopoverContent>
      </Popover>

      {urgentVersionBanner ? (
        <div
          role="status"
          className="pointer-events-auto fixed bottom-4 right-4 z-50 w-[calc(100vw-2rem)] max-w-sm rounded-2xl border border-primary/30 bg-card p-4 shadow-xl"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <Sparkles className="size-4 text-primary" />
              <span className="text-xs font-semibold text-primary">
                Version update
                {urgentVersionBanner.app_version ? ` · ${urgentVersionBanner.app_version}` : ""}
              </span>
            </div>
            <button
              type="button"
              aria-label="Dismiss update notification"
              onClick={() => {
                setDismissedBannerIds((prev) => new Set(prev).add(urgentVersionBanner.id));
                markOneMutation.mutate({ id: urgentVersionBanner.id, dismiss: true });
              }}
              className="rounded-md p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              <X className="size-4" />
            </button>
          </div>
          <p className="mt-1.5 text-sm font-semibold text-foreground">
            {urgentVersionBanner.title}
          </p>
          <p className="mt-1 whitespace-pre-wrap text-xs text-muted-foreground">
            {urgentVersionBanner.message}
          </p>
          <div className="mt-3 flex items-center justify-end gap-2">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => {
                setDismissedBannerIds((prev) => new Set(prev).add(urgentVersionBanner.id));
                markOneMutation.mutate({ id: urgentVersionBanner.id, dismiss: true });
              }}
            >
              Got it
            </Button>
            {urgentVersionBanner.action_url ? (
              <Button asChild size="sm">
                <a
                  href={urgentVersionBanner.action_url}
                  target={urgentVersionBanner.action_url.startsWith("http") ? "_blank" : undefined}
                  rel={
                    urgentVersionBanner.action_url.startsWith("http") ? "noreferrer" : undefined
                  }
                  onClick={() => {
                    setDismissedBannerIds((prev) => new Set(prev).add(urgentVersionBanner.id));
                    markOneMutation.mutate({ id: urgentVersionBanner.id, dismiss: true });
                  }}
                >
                  {urgentVersionBanner.action_label || "Update now"}
                  <ExternalLink className="size-3.5" />
                </a>
              </Button>
            ) : null}
          </div>
        </div>
      ) : null}
    </>
  );
}
