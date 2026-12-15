import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { BellRing, ExternalLink, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import {
  getPublicPushNotifications,
  type UserNotificationItem,
} from "@/lib/notifications.functions";
import {
  loadClosedPushPopupIds,
  markPushPopupClosedLocal,
  parsePushPopupTitle,
} from "@/lib/push-notification";
import { Button } from "@/components/ui/button";

/**
 * Small pop-up window rendered on the login screen (/auth) whenever an admin
 * sends an active Push Notification. Clicking Close dismisses the pop-up and
 * leaves the message available inside the user's Notifications panel after login.
 */
export function LoginPushNotificationPopup() {
  const getPublicPushFn = useServerFn(getPublicPushNotifications);
  const [closedIds, setClosedIds] = useState<Set<string>>(() => loadClosedPushPopupIds());

  const query = useQuery({
    queryKey: ["public-push-notifications"],
    staleTime: 30_000,
    refetchOnWindowFocus: true,
    retry: false,
    queryFn: async (): Promise<UserNotificationItem[]> => {
      try {
        return await getPublicPushFn();
      } catch {
        // Fallback to direct RLS-authorized query for broadcast notifications
        try {
          const { data, error } = await (supabase as any)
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
          return data
            .filter((row: any) => !row.expires_at || row.expires_at > nowIso)
            .map((row: any) => {
              const parsed = parsePushPopupTitle(row.title);
              return {
                id: row.id,
                title: parsed.title,
                message: row.message,
                category: row.category,
                target_type: row.target_type,
                app_version: row.app_version ?? null,
                action_url: row.action_url ?? null,
                action_label: row.action_label ?? null,
                expires_at: row.expires_at ?? null,
                created_at: row.created_at,
                isRead: false,
                isDismissed: false,
                isPushPopup: parsed.isPushPopup,
              } satisfies UserNotificationItem;
            })
            .filter((item) => item.isPushPopup);
        } catch {
          return [];
        }
      }
    },
  });

  const activePopup = useMemo(
    () => (query.data ?? []).find((n) => n.isPushPopup && !closedIds.has(n.id)) ?? null,
    [query.data, closedIds],
  );

  if (!activePopup) return null;

  const handleClose = () => {
    setClosedIds(markPushPopupClosedLocal(activePopup.id));
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="login-push-popup-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-[2px]"
    >
      <div className="relative w-full max-w-sm rounded-2xl border border-amber-400/40 bg-slate-900 p-5 text-white shadow-2xl">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2">
            <span className="inline-flex size-8 shrink-0 items-center justify-center rounded-full bg-amber-500/20 text-amber-300">
              <BellRing className="size-4" />
            </span>
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-amber-300">
                Notification
                {activePopup.app_version ? ` · ${activePopup.app_version}` : ""}
              </p>
              <h2
                id="login-push-popup-title"
                className="text-base font-bold leading-snug text-white"
              >
                {activePopup.title}
              </h2>
            </div>
          </div>

          <button
            type="button"
            onClick={handleClose}
            aria-label="Close notification popup"
            title="Close"
            className="rounded-lg p-1.5 text-slate-300 transition hover:bg-slate-800 hover:text-white"
          >
            <X className="size-4" />
          </button>
        </div>

        <p className="mt-3 whitespace-pre-wrap text-sm leading-relaxed text-slate-200">
          {activePopup.message}
        </p>

        <p className="mt-3 text-[11px] text-slate-400">
          After closing, this message remains available in your Notifications.
        </p>

        <div className="mt-4 flex flex-wrap items-center justify-end gap-2">
          {activePopup.action_url ? (
            <Button
              asChild
              size="sm"
              className="bg-amber-500 text-slate-950 hover:bg-amber-400"
            >
              <a
                href={activePopup.action_url}
                target={activePopup.action_url.startsWith("http") ? "_blank" : undefined}
                rel={activePopup.action_url.startsWith("http") ? "noreferrer" : undefined}
                onClick={handleClose}
              >
                {activePopup.action_label || "Open"}
                <ExternalLink className="size-3.5" />
              </a>
            </Button>
          ) : null}
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleClose}
            className="border-slate-700 bg-slate-800 text-white hover:bg-slate-700"
          >
            <X className="size-3.5" />
            Close
          </Button>
        </div>
      </div>
    </div>
  );
}
