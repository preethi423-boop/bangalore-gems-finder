import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  AlertCircle,
  Bell,
  BellRing,
  CheckCheck,
  CheckCircle2,
  ExternalLink,
  Loader2,
  Mail,
  MailCheck,
  Megaphone,
  RefreshCw,
  Search,
  Send,
  Sparkles,
  Trash2,
  User,
  Users,
  Wrench,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import {
  adminCreateNotification,
  adminDeleteNotification,
  adminGetEmailNotificationStatus,
  adminListNotificationRecipients,
  adminListNotifications,
  adminSendNotificationEmailToAll,
  adminToggleNotification,
  type AdminEmailStatusResponse,
  type AdminNotificationRow,
  type AdminSendNotificationEmailResult,
  type NotificationCategory,
  type NotificationRecipientOption,
  type NotificationTargetType,
} from "@/lib/notifications.functions";
import { encodePushPopupTitle, parsePushPopupTitle } from "@/lib/push-notification";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

const CATEGORY_LABELS: Record<NotificationCategory, string> = {
  version_update: "Version update",
  general: "General message",
  announcement: "Announcement",
  maintenance: "Maintenance",
  promotion: "Promotion",
};

function getErrorMessage(err: unknown, fallback = "Unknown error"): string {
  if (err instanceof Error && err.message) return err.message;
  if (err && typeof err === "object" && "message" in err && typeof (err as any).message === "string") {
    return (err as any).message;
  }
  if (typeof err === "string" && err.trim()) return err;
  return fallback;
}

async function getAccessToken(): Promise<string> {
  const {
    data: { session },
  } = await supabase.auth.getSession();
  if (!session?.access_token) {
    throw new Error("Admin session not found. Please sign in again.");
  }
  return session.access_token;
}

async function getCurrentAdminEmail(): Promise<string> {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const email = user?.email?.trim();
  if (!email) {
    throw new Error("Your admin account email was not found.");
  }
  return email;
}

function CategoryBadge({ category }: { category: NotificationCategory }) {
  switch (category) {
    case "version_update":
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-blue-100 px-2.5 py-0.5 text-xs font-medium text-blue-800">
          <Sparkles className="h-3 w-3" />
          Version update
        </span>
      );
    case "maintenance":
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-medium text-amber-800">
          <Wrench className="h-3 w-3" />
          Maintenance
        </span>
      );
    case "announcement":
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-purple-100 px-2.5 py-0.5 text-xs font-medium text-purple-800">
          <Megaphone className="h-3 w-3" />
          Announcement
        </span>
      );
    case "promotion":
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-medium text-emerald-800">
          <Sparkles className="h-3 w-3" />
          Promotion
        </span>
      );
    default:
      return (
        <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2.5 py-0.5 text-xs font-medium text-foreground">
          <Bell className="h-3 w-3" />
          General
        </span>
      );
  }
}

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

export function AdminNotificationsPanel() {
  const listNotificationsFn = useServerFn(adminListNotifications);
  const listRecipientsFn = useServerFn(adminListNotificationRecipients);
  const createNotificationFn = useServerFn(adminCreateNotification);
  const toggleNotificationFn = useServerFn(adminToggleNotification);
  const deleteNotificationFn = useServerFn(adminDeleteNotification);
  const getEmailStatusFn = useServerFn(adminGetEmailNotificationStatus);
  const sendNotificationEmailFn = useServerFn(adminSendNotificationEmailToAll);
  const queryClient = useQueryClient();

  const [targetType, setTargetType] = useState<NotificationTargetType>("all");
  const [targetUserId, setTargetUserId] = useState<string>("");
  const [recipientSearch, setRecipientSearch] = useState("");
  const [category, setCategory] = useState<NotificationCategory>("version_update");
  const [appVersion, setAppVersion] = useState("");
  const [title, setTitle] = useState("");
  const [message, setMessage] = useState("");
  const [actionUrl, setActionUrl] = useState("");
  const [actionLabel, setActionLabel] = useState("");
  const [expiresAt, setExpiresAt] = useState("");
  const [isPushPopup, setIsPushPopup] = useState(false);
  const [sendEmailOnCreate, setSendEmailOnCreate] = useState(false);
  const [quickEmailNotificationId, setQuickEmailNotificationId] = useState<string>("");
  const [activeEmailingId, setActiveEmailingId] = useState<string | null>(null);
  const [emailFeedback, setEmailFeedback] = useState<{
    type: "success" | "warning" | "error";
    text: string;
  } | null>(null);
  const [historyFilter, setHistoryFilter] = useState<
    "all" | "active" | "inactive" | "version_update" | "push_popup" | "emailed"
  >("all");
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const notificationsQuery = useQuery({
    queryKey: ["admin-notifications"],
    queryFn: async (): Promise<AdminNotificationRow[]> => {
      const accessToken = await getAccessToken();
      try {
        return await listNotificationsFn({ data: { accessToken } });
      } catch (serverErr) {
        // Fallback to direct RLS-authorized Supabase query
        const db = supabase as any;
        const { data: rows, error } = await db
          .from("user_notifications")
          .select("*")
          .order("created_at", { ascending: false })
          .limit(200);
        if (error) {
          throw new Error(getErrorMessage(error, getErrorMessage(serverErr)));
        }
        const { data: reads } = await db
          .from("user_notification_reads")
          .select("notification_id");
        const readCounts = new Map<string, number>();
        for (const r of reads ?? []) {
          if (r.notification_id) {
            readCounts.set(r.notification_id, (readCounts.get(r.notification_id) ?? 0) + 1);
          }
        }
        return (rows ?? []).map((row: any) => {
          const parsed = parsePushPopupTitle(row.title);
          return {
            ...row,
            title: parsed.title,
            isPushPopup: parsed.isPushPopup,
            readCount: readCounts.get(row.id) ?? 0,
          };
        }) as AdminNotificationRow[];
      }
    },
  });

  const emailStatusQuery = useQuery({
    queryKey: ["admin-email-notification-status"],
    queryFn: async (): Promise<AdminEmailStatusResponse> => {
      const accessToken = await getAccessToken();
      return await getEmailStatusFn({ data: { accessToken } });
    },
    staleTime: 60_000,
    retry: false,
  });

  const recipientsQuery = useQuery({
    queryKey: ["admin-notification-recipients"],
    queryFn: async (): Promise<NotificationRecipientOption[]> => {
      const accessToken = await getAccessToken();
      try {
        return await listRecipientsFn({ data: { accessToken } });
      } catch {
        const db = supabase as any;
        const { data: profiles } = await db
          .from("profiles")
          .select("user_id, display_name")
          .limit(200);
        return (profiles ?? [])
          .filter((p: any) => Boolean(p.user_id))
          .map((p: any) => ({
            userId: p.user_id,
            email: "",
            displayName: p.display_name || "User",
          }));
      }
    },
    staleTime: 60_000,
  });

  const recipients = recipientsQuery.data ?? [];
  const filteredRecipients = useMemo(() => {
    const q = recipientSearch.trim().toLowerCase();
    if (!q) return recipients.slice(0, 50);
    return recipients
      .filter(
        (r) =>
          r.displayName.toLowerCase().includes(q) ||
          r.email.toLowerCase().includes(q) ||
          r.userId.toLowerCase().includes(q),
      )
      .slice(0, 50);
  }, [recipients, recipientSearch]);

  const selectedRecipient = useMemo(
    () => recipients.find((r) => r.userId === targetUserId) ?? null,
    [recipients, targetUserId],
  );

  const notifications = notificationsQuery.data ?? [];
  const emailStatus = emailStatusQuery.data;

  const selectedQuickNotificationId = useMemo(() => {
    if (
      quickEmailNotificationId &&
      notifications.some((n) => n.id === quickEmailNotificationId)
    ) {
      return quickEmailNotificationId;
    }
    return notifications[0]?.id ?? "";
  }, [quickEmailNotificationId, notifications]);

  const counts = useMemo(() => {
    let active = 0;
    let broadcast = 0;
    let targeted = 0;
    let emailed = 0;
    for (const n of notifications) {
      if (n.is_active) active += 1;
      if (n.target_type === "all") broadcast += 1;
      else targeted += 1;
      if (n.emailStats && n.emailStats.sendCount > 0) emailed += 1;
    }
    return { total: notifications.length, active, broadcast, targeted, emailed };
  }, [notifications]);

  const filteredNotifications = useMemo(() => {
    return notifications.filter((n: AdminNotificationRow) => {
      if (historyFilter === "active") return n.is_active;
      if (historyFilter === "inactive") return !n.is_active;
      if (historyFilter === "version_update") return n.category === "version_update";
      if (historyFilter === "push_popup") return Boolean(n.isPushPopup);
      if (historyFilter === "emailed") return Boolean(n.emailStats && n.emailStats.sendCount > 0);
      return true;
    });
  }, [notifications, historyFilter]);

  const sendEmailMutation = useMutation({
    mutationFn: async (params: {
      notificationId: string;
      isTest?: boolean;
    }): Promise<AdminSendNotificationEmailResult> => {
      setActiveEmailingId(params.notificationId);
      setEmailFeedback(null);
      const accessToken = await getAccessToken();
      const testEmail = params.isTest ? await getCurrentAdminEmail() : null;
      return await sendNotificationEmailFn({
        data: {
          accessToken,
          notificationId: params.notificationId,
          testEmail,
        },
      });
    },
    onSuccess: async (res) => {
      if (res.isTest) {
        setEmailFeedback({
          type: res.ok ? "success" : "error",
          text: res.ok
            ? `Test email sent to your admin inbox via ${res.provider.toUpperCase()}.`
            : `Test email failed: ${res.errorSummary || "Check email server configuration."}`,
        });
      } else if (res.status === "completed") {
        setEmailFeedback({
          type: "success",
          text: `Email notification sent to all ${res.sentCount} user${res.sentCount === 1 ? "" : "s"} via ${res.provider.toUpperCase()}.`,
        });
      } else if (res.status === "partial") {
        setEmailFeedback({
          type: "warning",
          text: `Email sent to ${res.sentCount} of ${res.totalRecipients} users (${res.failedCount} failed). ${res.errorSummary || ""}`.trim(),
        });
      } else {
        setEmailFeedback({
          type: "error",
          text: `Could not deliver emails (${res.failedCount}/${res.totalRecipients} failed). ${res.errorSummary || ""}`.trim(),
        });
      }
      await queryClient.invalidateQueries({ queryKey: ["admin-notifications"] });
    },
    onError: (err) => {
      setEmailFeedback({
        type: "error",
        text: getErrorMessage(err, "Could not send email notifications."),
      });
    },
    onSettled: () => {
      setActiveEmailingId(null);
    },
  });

  const createMutation = useMutation({
    mutationFn: async (): Promise<{
      created: AdminNotificationRow;
      emailResult?: AdminSendNotificationEmailResult;
      emailError?: string;
    }> => {
      const accessToken = await getAccessToken();
      const payload = {
        accessToken,
        title: title.trim(),
        message: message.trim(),
        category,
        targetType,
        targetUserId: targetType === "specific" ? targetUserId || null : null,
        appVersion: appVersion.trim() || null,
        actionUrl: actionUrl.trim() || null,
        actionLabel: actionLabel.trim() || null,
        expiresAt: expiresAt.trim() ? new Date(expiresAt).toISOString() : null,
        isPushPopup,
      };
      let created: AdminNotificationRow;
      try {
        created = await createNotificationFn({ data: payload });
      } catch (serverErr) {
        // Fallback to direct RLS-authorized insert
        const db = supabase as any;
        const {
          data: { user },
        } = await supabase.auth.getUser();
        const { data: inserted, error } = await db
          .from("user_notifications")
          .insert({
            title: encodePushPopupTitle(payload.title, Boolean(payload.isPushPopup)),
            message: payload.message,
            category: payload.category,
            target_type: payload.targetType,
            target_user_id: payload.targetUserId,
            target_user_email: selectedRecipient?.email || null,
            target_user_name: selectedRecipient?.displayName || null,
            app_version: payload.appVersion,
            action_url: payload.actionUrl,
            action_label: payload.actionUrl
              ? payload.actionLabel || (payload.category === "version_update" ? "Update now" : "Open link")
              : null,
            is_active: true,
            expires_at: payload.expiresAt,
            created_by: user?.id ?? null,
          })
          .select("*")
          .single();
        if (error) {
          throw new Error(getErrorMessage(error, getErrorMessage(serverErr)));
        }
        const parsedInserted = parsePushPopupTitle((inserted as any).title);
        created = {
          ...(inserted as any),
          title: parsedInserted.title,
          isPushPopup: parsedInserted.isPushPopup,
          readCount: 0,
        } as AdminNotificationRow;
      }

      if (sendEmailOnCreate && payload.targetType === "all") {
        try {
          const emailResult = await sendNotificationEmailFn({
            data: { accessToken, notificationId: created.id },
          });
          return { created, emailResult };
        } catch (emailErr) {
          return {
            created,
            emailError: getErrorMessage(emailErr, "Notification saved, but email broadcast failed."),
          };
        }
      }

      return { created };
    },
    onSuccess: async ({ created, emailResult, emailError }) => {
      setTitle("");
      setMessage("");
      setAppVersion("");
      setActionUrl("");
      setActionLabel("");
      setExpiresAt("");
      setIsPushPopup(false);
      setSendEmailOnCreate(false);
      setQuickEmailNotificationId(created.id);
      if (targetType === "specific") {
        setTargetUserId("");
        setRecipientSearch("");
      }

      if (emailResult) {
        if (emailResult.status === "completed") {
          setStatusMessage(
            `Notification created and emailed to all ${emailResult.sentCount} users.`,
          );
        } else {
          setStatusMessage(
            `Notification created. Email delivered to ${emailResult.sentCount}/${emailResult.totalRecipients} users.`,
          );
        }
      } else if (emailError) {
        setStatusMessage(`Notification created in app, but email failed: ${emailError}`);
      } else {
        setStatusMessage("Notification created and delivered.");
      }

      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["admin-notifications"] }),
        queryClient.invalidateQueries({ queryKey: ["user-notifications"] }),
        queryClient.invalidateQueries({ queryKey: ["public-push-notifications"] }),
      ]);
    },
  });

  const toggleMutation = useMutation({
    mutationFn: async (row: AdminNotificationRow) => {
      const accessToken = await getAccessToken();
      try {
        return await toggleNotificationFn({
          data: { accessToken, id: row.id, isActive: !row.is_active },
        });
      } catch (serverErr) {
        const db = supabase as any;
        const { error } = await db
          .from("user_notifications")
          .update({ is_active: !row.is_active, updated_at: new Date().toISOString() })
          .eq("id", row.id);
        if (error) throw new Error(getErrorMessage(error, getErrorMessage(serverErr)));
        return { id: row.id, is_active: !row.is_active };
      }
    },
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["admin-notifications"] }),
        queryClient.invalidateQueries({ queryKey: ["user-notifications"] }),
        queryClient.invalidateQueries({ queryKey: ["public-push-notifications"] }),
      ]);
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      const accessToken = await getAccessToken();
      try {
        return await deleteNotificationFn({ data: { accessToken, id } });
      } catch (serverErr) {
        const db = supabase as any;
        const { error } = await db.from("user_notifications").delete().eq("id", id);
        if (error) throw new Error(getErrorMessage(error, getErrorMessage(serverErr)));
        return { deleted: true as const };
      }
    },
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["admin-notifications"] }),
        queryClient.invalidateQueries({ queryKey: ["user-notifications"] }),
        queryClient.invalidateQueries({ queryKey: ["public-push-notifications"] }),
      ]);
    },
  });

  const applyVersionTemplate = () => {
    setCategory("version_update");
    setTitle("New version of Namma Spot is available");
    setMessage(
      "Please update Namma Spot to the latest version to get new features, faster search, and bug fixes.",
    );
    if (!actionLabel.trim()) setActionLabel("Update now");
    setStatusMessage(null);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-lg font-semibold text-foreground">User notifications</h2>
          <p className="text-sm text-muted-foreground">
            Send version update alerts, in-app messages, or one-click email broadcasts to all users.
          </p>
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => {
            notificationsQuery.refetch();
            recipientsQuery.refetch();
            emailStatusQuery.refetch();
          }}
          disabled={notificationsQuery.isFetching}
        >
          <RefreshCw className={`size-4 ${notificationsQuery.isFetching ? "animate-spin" : ""}`} />
          Refresh
        </Button>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        <div className="rounded-lg border border-border bg-card p-3.5">
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <Bell className="h-4 w-4" />
            Total sent
          </div>
          <p className="mt-1 text-2xl font-bold">{counts.total}</p>
        </div>
        <div className="rounded-lg border border-border bg-card p-3.5">
          <div className="text-xs text-emerald-700">Active</div>
          <p className="mt-1 text-2xl font-bold text-emerald-700">{counts.active}</p>
        </div>
        <div className="rounded-lg border border-border bg-card p-3.5">
          <div className="text-xs text-blue-700">All users</div>
          <p className="mt-1 text-2xl font-bold text-blue-700">{counts.broadcast}</p>
        </div>
        <div className="rounded-lg border border-border bg-card p-3.5">
          <div className="text-xs text-purple-700">Specific user</div>
          <p className="mt-1 text-2xl font-bold text-purple-700">{counts.targeted}</p>
        </div>
        <div className="col-span-2 rounded-lg border border-border bg-card p-3.5 sm:col-span-1">
          <div className="flex items-center gap-1.5 text-xs text-teal-700">
            <MailCheck className="h-4 w-4" />
            Emailed
          </div>
          <p className="mt-1 text-2xl font-bold text-teal-700">{counts.emailed}</p>
        </div>
      </div>

      {/* One-Click Email Broadcast Card */}
      <div className="space-y-3 rounded-2xl border border-teal-200/80 bg-teal-50/50 p-4 dark:border-teal-800/60 dark:bg-teal-950/20">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-0.5">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
                <Mail className="size-4 text-teal-700 dark:text-teal-400" />
                One-click email broadcast to all users
              </h3>
              {emailStatusQuery.isLoading ? (
                <Badge variant="outline" className="text-[11px]">
                  Checking email setup…
                </Badge>
              ) : emailStatus?.configured ? (
                <Badge className="gap-1 bg-teal-700 text-[11px] text-white hover:bg-teal-700">
                  <CheckCircle2 className="size-3" />
                  {emailStatus.providerLabel} · {emailStatus.mailableUserCount} users
                </Badge>
              ) : (
                <Badge variant="outline" className="gap-1 border-amber-400 text-[11px] text-amber-800 dark:text-amber-300">
                  <AlertCircle className="size-3" />
                  Email provider not configured
                </Badge>
              )}
            </div>
            <p className="text-xs text-muted-foreground">
              Pick any specific notification below and email all registered users in one click
              {emailStatus?.fromEmail ? ` from ${emailStatus.fromEmail}` : ""}.
            </p>
          </div>
        </div>

        {!emailStatusQuery.isLoading && emailStatus && !emailStatus.configured ? (
          <div className="rounded-lg border border-amber-300/70 bg-amber-50/90 px-3 py-2 text-xs text-amber-900 dark:border-amber-700/50 dark:bg-amber-950/40 dark:text-amber-200">
            Configure email on Hostinger/Node by adding either Hostinger SMTP variables (
            <code>SMTP_HOST</code>, <code>SMTP_PORT</code>, <code>SMTP_USER</code>,{" "}
            <code>SMTP_PASS</code>) or an API key (<code>RESEND_API_KEY</code> or{" "}
            <code>BREVO_API_KEY</code>) and optional <code>EMAIL_FROM</code>.
          </div>
        ) : null}

        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <div className="min-w-0 flex-1">
            <Select
              value={selectedQuickNotificationId}
              onValueChange={setQuickEmailNotificationId}
              disabled={notifications.length === 0 || sendEmailMutation.isPending}
            >
              <SelectTrigger aria-label="Select notification to email">
                <SelectValue placeholder="Select a specific notification to email…" />
              </SelectTrigger>
              <SelectContent>
                {notifications.map((n) => (
                  <SelectItem key={n.id} value={n.id}>
                    {n.title}
                    {n.app_version ? ` (${n.app_version})` : ""}
                    {n.emailStats?.sendCount ? ` · Emailed ${n.emailStats.lastSentCount}` : ""}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={!selectedQuickNotificationId || sendEmailMutation.isPending}
              onClick={() =>
                selectedQuickNotificationId &&
                sendEmailMutation.mutate({
                  notificationId: selectedQuickNotificationId,
                  isTest: true,
                })
              }
            >
              {sendEmailMutation.isPending && activeEmailingId === selectedQuickNotificationId ? (
                <Loader2 className="size-3.5 animate-spin" />
              ) : (
                <Mail className="size-3.5" />
              )}
              Send test to me
            </Button>
            <Button
              type="button"
              size="sm"
              className="bg-teal-700 text-white hover:bg-teal-800"
              disabled={!selectedQuickNotificationId || sendEmailMutation.isPending}
              onClick={() =>
                selectedQuickNotificationId &&
                sendEmailMutation.mutate({ notificationId: selectedQuickNotificationId })
              }
            >
              {sendEmailMutation.isPending && activeEmailingId === selectedQuickNotificationId ? (
                <Loader2 className="size-3.5 animate-spin" />
              ) : (
                <Send className="size-3.5" />
              )}
              Email all users
              {emailStatus?.mailableUserCount ? ` (${emailStatus.mailableUserCount})` : ""}
            </Button>
          </div>
        </div>

        {emailFeedback ? (
          <div
            role={emailFeedback.type === "error" ? "alert" : "status"}
            className={`rounded-lg px-3 py-2 text-xs font-medium ${
              emailFeedback.type === "success"
                ? "border border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200"
                : emailFeedback.type === "warning"
                  ? "border border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200"
                  : "border border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-200"
            }`}
          >
            {emailFeedback.text}
          </div>
        ) : null}
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          setStatusMessage(null);
          createMutation.mutate();
        }}
        className="space-y-4 rounded-2xl border border-border bg-card p-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold">Create notification</h3>
          <Button type="button" variant="outline" size="sm" onClick={applyVersionTemplate}>
            <Sparkles className="size-3.5" />
            Fill version update template
          </Button>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label>Audience</Label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  setTargetType("all");
                  setStatusMessage(null);
                }}
                className={`flex items-center justify-center gap-2 rounded-lg border px-3 py-2 text-sm font-medium transition-colors ${
                  targetType === "all"
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-border bg-background text-foreground hover:bg-muted"
                }`}
              >
                <Users className="size-4" />
                All users
              </button>
              <button
                type="button"
                onClick={() => {
                  setTargetType("specific");
                  setSendEmailOnCreate(false);
                  setStatusMessage(null);
                }}
                className={`flex items-center justify-center gap-2 rounded-lg border px-3 py-2 text-sm font-medium transition-colors ${
                  targetType === "specific"
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-border bg-background text-foreground hover:bg-muted"
                }`}
              >
                <User className="size-4" />
                Specific user
              </button>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="notif-category">Message type</Label>
            <Select
              value={category}
              onValueChange={(v) => setCategory(v as NotificationCategory)}
            >
              <SelectTrigger id="notif-category">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {Object.entries(CATEGORY_LABELS).map(([key, label]) => (
                  <SelectItem key={key} value={key}>
                    {label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        {targetType === "specific" ? (
          <div className="space-y-2 rounded-xl border border-border bg-muted/30 p-3.5">
            <Label htmlFor="notif-user-search">Select target user</Label>
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                id="notif-user-search"
                value={recipientSearch}
                onChange={(e) => setRecipientSearch(e.target.value)}
                placeholder="Search user by name or email..."
                className="pl-9"
              />
            </div>

            {selectedRecipient ? (
              <div className="flex items-center justify-between gap-2 rounded-lg border border-primary/40 bg-primary/5 px-3 py-2 text-xs">
                <div>
                  <span className="font-semibold text-foreground">
                    Selected: {selectedRecipient.displayName}
                  </span>{" "}
                  {selectedRecipient.email ? (
                    <span className="text-muted-foreground">({selectedRecipient.email})</span>
                  ) : null}
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-7 px-2 text-xs"
                  onClick={() => setTargetUserId("")}
                >
                  Change
                </Button>
              </div>
            ) : null}

            <div className="max-h-44 overflow-y-auto rounded-lg border border-border bg-background divide-y divide-border">
              {recipientsQuery.isLoading ? (
                <div className="p-3 text-xs text-muted-foreground">Loading users…</div>
              ) : filteredRecipients.length === 0 ? (
                <div className="p-3 text-xs text-muted-foreground">No matching users found.</div>
              ) : (
                filteredRecipients.map((r) => {
                  const selected = r.userId === targetUserId;
                  return (
                    <button
                      key={r.userId}
                      type="button"
                      onClick={() => setTargetUserId(r.userId)}
                      className={`flex w-full items-center justify-between px-3 py-2 text-left text-xs transition-colors hover:bg-muted ${
                        selected ? "bg-primary/10 font-medium" : ""
                      }`}
                    >
                      <span className="truncate">
                        <span className="font-medium text-foreground">{r.displayName}</span>
                        {r.email ? (
                          <span className="ml-1.5 text-muted-foreground">{r.email}</span>
                        ) : null}
                      </span>
                      {selected ? (
                        <Badge variant="default" className="ml-2 shrink-0 text-[10px]">
                          Selected
                        </Badge>
                      ) : null}
                    </button>
                  );
                })
              )}
            </div>
          </div>
        ) : null}

        <div className="grid gap-4 sm:grid-cols-3">
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="notif-title">Title</Label>
            <Input
              id="notif-title"
              required
              maxLength={140}
              placeholder="e.g., Update to Namma Spot v2.1"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="notif-version">App version (optional)</Label>
            <Input
              id="notif-version"
              maxLength={40}
              placeholder="e.g., v2.1.0"
              value={appVersion}
              onChange={(e) => setAppVersion(e.target.value)}
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="notif-message">Message</Label>
          <Textarea
            id="notif-message"
            required
            rows={3}
            maxLength={2000}
            placeholder="Write the version update instructions or message users will see..."
            value={message}
            onChange={(e) => setMessage(e.target.value)}
          />
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          <div className="space-y-1.5">
            <Label htmlFor="notif-action-url">Action link (optional)</Label>
            <Input
              id="notif-action-url"
              placeholder="https://play.google.com/... or /subscription"
              value={actionUrl}
              onChange={(e) => setActionUrl(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="notif-action-label">Button label (optional)</Label>
            <Input
              id="notif-action-label"
              maxLength={60}
              placeholder="e.g., Update now"
              value={actionLabel}
              onChange={(e) => setActionLabel(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="notif-expires-at">Expires at (optional)</Label>
            <Input
              id="notif-expires-at"
              type="datetime-local"
              value={expiresAt}
              onChange={(e) => setExpiresAt(e.target.value)}
            />
          </div>
        </div>

        <div className="flex items-start justify-between gap-4 rounded-xl border border-amber-300/60 bg-amber-50/70 p-3.5 dark:border-amber-500/30 dark:bg-amber-500/10">
          <div className="space-y-0.5">
            <Label
              htmlFor="notif-push-popup"
              className="flex items-center gap-1.5 text-sm font-semibold text-foreground cursor-pointer"
            >
              <BellRing className="size-4 text-amber-600" />
              Push notification (pop-up on login screen)
            </Label>
            <p className="text-xs text-muted-foreground">
              Pushes a small pop-up window with a Close button on the login screen. After closing,
              the message automatically moves to the user&apos;s Notifications panel.
            </p>
          </div>
          <Switch
            id="notif-push-popup"
            checked={isPushPopup}
            onCheckedChange={setIsPushPopup}
          />
        </div>

        {targetType === "all" ? (
          <div className="flex items-start justify-between gap-4 rounded-xl border border-teal-300/60 bg-teal-50/60 p-3.5 dark:border-teal-500/30 dark:bg-teal-500/10">
            <div className="space-y-0.5">
              <Label
                htmlFor="notif-email-all"
                className="flex items-center gap-1.5 text-sm font-semibold text-foreground cursor-pointer"
              >
                <Mail className="size-4 text-teal-700 dark:text-teal-400" />
                Also send email notification to all users immediately
              </Label>
              <p className="text-xs text-muted-foreground">
                Sends this notification as a branded email to all registered users
                {emailStatus?.mailableUserCount ? ` (${emailStatus.mailableUserCount} emails)` : ""}{" "}
                right when you click Send. You can also email any notification later with one click.
              </p>
            </div>
            <Switch
              id="notif-email-all"
              checked={sendEmailOnCreate}
              onCheckedChange={setSendEmailOnCreate}
            />
          </div>
        ) : null}

        <div className="flex flex-wrap items-center gap-3">
          <Button
            type="submit"
            disabled={
              createMutation.isPending ||
              !title.trim() ||
              !message.trim() ||
              (targetType === "specific" && !targetUserId)
            }
          >
            {createMutation.isPending ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <Send className="size-4" />
            )}
            {sendEmailOnCreate && targetType === "all"
              ? "Send notification & email all users"
              : "Send notification"}
          </Button>
          {statusMessage ? (
            <p role="status" className="text-sm text-primary">
              {statusMessage}
            </p>
          ) : null}
          {createMutation.isError ? (
            <p role="alert" className="text-sm text-destructive">
              {getErrorMessage(createMutation.error, "Could not send notification.")}
            </p>
          ) : null}
        </div>
      </form>

      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold">Sent notifications</h3>
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                ["all", "All"],
                ["active", "Active"],
                ["inactive", "Inactive"],
                ["version_update", "Version updates"],
                ["push_popup", "Push popups"],
                ["emailed", "Emailed"],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setHistoryFilter(key)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                  historyFilter === key
                    ? "bg-primary text-primary-foreground"
                    : "border border-border bg-background text-muted-foreground hover:bg-muted"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {notificationsQuery.isError ? (
          <div className="rounded-lg border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
            Could not load notifications:{" "}
            {getErrorMessage(notificationsQuery.error)}. Make sure migration{" "}
            <code>0013_free_days_and_user_notifications.sql</code> has been applied in Supabase.
          </div>
        ) : notificationsQuery.isLoading ? (
          <div className="rounded-lg border border-border bg-card p-6 text-center text-sm text-muted-foreground">
            Loading notifications…
          </div>
        ) : filteredNotifications.length === 0 ? (
          <div className="rounded-lg border border-border bg-card p-6 text-center text-sm text-muted-foreground">
            No notifications match this filter yet.
          </div>
        ) : (
          <div className="space-y-2.5">
            {filteredNotifications.map((n) => {
              const isEmailingThis = sendEmailMutation.isPending && activeEmailingId === n.id;
              const wasEmailed = Boolean(n.emailStats && n.emailStats.sendCount > 0);
              return (
                <div
                  key={n.id}
                  className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4 sm:flex-row sm:items-start"
                >
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <CategoryBadge category={n.category} />
                      {n.isPushPopup ? (
                        <Badge
                          variant="default"
                          className="gap-1 bg-amber-600 text-[11px] text-white hover:bg-amber-600"
                        >
                          <BellRing className="size-3" />
                          Push popup
                        </Badge>
                      ) : null}
                      {n.app_version ? (
                        <Badge variant="outline" className="text-[11px]">
                          {n.app_version}
                        </Badge>
                      ) : null}
                      {n.target_type === "all" ? (
                        <Badge variant="secondary" className="gap-1 text-[11px]">
                          <Users className="size-3" />
                          All users
                        </Badge>
                      ) : (
                        <Badge variant="secondary" className="gap-1 text-[11px]">
                          <User className="size-3" />
                          {n.target_user_name || n.target_user_email || n.target_user_id}
                        </Badge>
                      )}
                      {wasEmailed && n.emailStats ? (
                        <Badge
                          variant="outline"
                          className="gap-1 border-teal-300 bg-teal-50 text-[11px] text-teal-800 dark:border-teal-700 dark:bg-teal-950/40 dark:text-teal-300"
                        >
                          <MailCheck className="size-3" />
                          Emailed {n.emailStats.lastSentCount}/{n.emailStats.lastTotalRecipients}
                        </Badge>
                      ) : null}
                      {!n.is_active ? (
                        <Badge variant="outline" className="text-[11px] text-muted-foreground">
                          Inactive
                        </Badge>
                      ) : null}
                    </div>
                    <p className="text-sm font-semibold text-foreground">{n.title}</p>
                    <p className="whitespace-pre-wrap text-xs text-muted-foreground">{n.message}</p>
                    {n.action_url ? (
                      <a
                        href={n.action_url}
                        target={n.action_url.startsWith("http") ? "_blank" : undefined}
                        rel={n.action_url.startsWith("http") ? "noreferrer" : undefined}
                        className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
                      >
                        {n.action_label || n.action_url}
                        <ExternalLink className="size-3" />
                      </a>
                    ) : null}
                    <div className="flex flex-wrap items-center gap-3 pt-1 text-[11px] text-muted-foreground">
                      <span>Sent {formatDateTime(n.created_at)}</span>
                      {n.expires_at ? <span>Expires {formatDateTime(n.expires_at)}</span> : null}
                      <span className="inline-flex items-center gap-1">
                        <CheckCheck className="size-3" />
                        {n.readCount} read
                      </span>
                      {wasEmailed && n.emailStats?.lastSentAt ? (
                        <span className="inline-flex items-center gap-1 text-teal-700 dark:text-teal-400">
                          <MailCheck className="size-3" />
                          Last emailed {formatDateTime(n.emailStats.lastSentAt)}
                        </span>
                      ) : null}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center justify-end gap-2 self-end sm:self-start">
                    <Button
                      type="button"
                      size="sm"
                      variant={wasEmailed ? "outline" : "default"}
                      className={
                        wasEmailed
                          ? "h-8 gap-1.5 border-teal-300 text-xs text-teal-800 hover:bg-teal-50 dark:border-teal-700 dark:text-teal-300"
                          : "h-8 gap-1.5 bg-teal-700 text-xs text-white hover:bg-teal-800"
                      }
                      disabled={sendEmailMutation.isPending}
                      onClick={() => sendEmailMutation.mutate({ notificationId: n.id })}
                    >
                      {isEmailingThis ? (
                        <Loader2 className="size-3.5 animate-spin" />
                      ) : (
                        <Mail className="size-3.5" />
                      )}
                      {isEmailingThis
                        ? "Emailing…"
                        : wasEmailed
                          ? "Email all again"
                          : "Email all users"}
                    </Button>
                    <Switch
                      checked={n.is_active}
                      disabled={toggleMutation.isPending}
                      onCheckedChange={() => toggleMutation.mutate(n)}
                      aria-label={`${n.is_active ? "Deactivate" : "Activate"} ${n.title}`}
                    />
                    <Button
                      size="icon"
                      variant="ghost"
                      disabled={deleteMutation.isPending}
                      aria-label={`Delete ${n.title}`}
                      onClick={() => deleteMutation.mutate(n.id)}
                    >
                      <Trash2 className="size-4 text-muted-foreground hover:text-destructive" />
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
