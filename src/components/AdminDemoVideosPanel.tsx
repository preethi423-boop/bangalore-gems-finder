import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  CheckCircle2,
  ExternalLink,
  Loader2,
  Pencil,
  PlayCircle,
  Plus,
  RefreshCw,
  Save,
  Trash2,
  X,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import {
  adminCreateDemoVideo,
  adminDeleteDemoVideo,
  adminListDemoVideos,
  adminToggleDemoVideo,
  adminUpdateDemoVideo,
  extractYouTubeVideoId,
  type DemoVideoRow,
} from "@/lib/demo-videos.functions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";

function getErrorMessage(err: unknown, fallback = "Something went wrong."): string {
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

type VideoFormState = {
  title: string;
  youtube_url: string;
  description: string;
  sort_order: number;
  is_confirmed: boolean;
};

const EMPTY_FORM: VideoFormState = {
  title: "",
  youtube_url: "",
  description: "",
  sort_order: 0,
  is_confirmed: true,
};

export function AdminDemoVideosPanel() {
  const queryClient = useQueryClient();
  const listFn = useServerFn(adminListDemoVideos);
  const createFn = useServerFn(adminCreateDemoVideo);
  const updateFn = useServerFn(adminUpdateDemoVideo);
  const toggleFn = useServerFn(adminToggleDemoVideo);
  const deleteFn = useServerFn(adminDeleteDemoVideo);

  const [form, setForm] = useState<VideoFormState>(EMPTY_FORM);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const videosQuery = useQuery({
    queryKey: ["admin", "demo-videos"],
    queryFn: async () => {
      const accessToken = await getAccessToken();
      return listFn({ data: { accessToken } });
    },
  });

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ["admin", "demo-videos"] });
    queryClient.invalidateQueries({ queryKey: ["demo-videos", "public"] });
  };

  const saveMutation = useMutation({
    mutationFn: async () => {
      const accessToken = await getAccessToken();
      if (editingId) {
        return updateFn({
          data: {
            accessToken,
            id: editingId,
            title: form.title,
            youtube_url: form.youtube_url,
            description: form.description,
            sort_order: Number(form.sort_order) || 0,
            is_confirmed: form.is_confirmed,
          },
        });
      }
      return createFn({
        data: {
          accessToken,
          title: form.title,
          youtube_url: form.youtube_url,
          description: form.description,
          sort_order: Number(form.sort_order) || 0,
          is_confirmed: form.is_confirmed,
        },
      });
    },
    onSuccess: () => {
      setStatusMessage(editingId ? "Demo video updated and saved." : "Demo video saved.");
      setForm(EMPTY_FORM);
      setEditingId(null);
      invalidate();
    },
  });

  const toggleMutation = useMutation({
    mutationFn: async (video: DemoVideoRow) => {
      const accessToken = await getAccessToken();
      return toggleFn({
        data: {
          accessToken,
          id: video.id,
          is_confirmed: !video.is_confirmed,
        },
      });
    },
    onSuccess: () => {
      setStatusMessage(null);
      invalidate();
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      const accessToken = await getAccessToken();
      return deleteFn({ data: { accessToken, id } });
    },
    onSuccess: (_data, deletedId) => {
      if (editingId === deletedId) {
        setEditingId(null);
        setForm(EMPTY_FORM);
      }
      setStatusMessage("Demo video removed.");
      invalidate();
    },
  });

  const startEdit = (video: DemoVideoRow) => {
    setEditingId(video.id);
    setStatusMessage(null);
    setForm({
      title: video.title,
      youtube_url: video.youtube_url,
      description: video.description,
      sort_order: video.sort_order,
      is_confirmed: video.is_confirmed,
    });
  };

  const cancelEdit = () => {
    setEditingId(null);
    setForm(EMPTY_FORM);
    setStatusMessage(null);
  };

  const previewVideoId = extractYouTubeVideoId(form.youtube_url);
  const confirmedCount = (videosQuery.data ?? []).filter((v) => v.is_confirmed).length;

  return (
    <div className="space-y-6 max-w-4xl">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          setStatusMessage(null);
          saveMutation.mutate();
        }}
        className="space-y-4 rounded-2xl border border-border bg-card p-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold flex items-center gap-2">
              <PlayCircle className="size-4 text-primary" />
              {editingId ? "Edit demo video" : "Add a how-to-use demo video"}
            </h2>
            <p className="text-xs text-muted-foreground mt-0.5">
              Provide a YouTube link and description. Confirmed videos appear immediately on the
              user Demo Video page.
            </p>
          </div>
          {editingId ? (
            <Button type="button" variant="ghost" size="sm" onClick={cancelEdit}>
              <X className="size-4" /> Cancel edit
            </Button>
          ) : null}
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="demo-video-url">YouTube video link *</Label>
            <Input
              id="demo-video-url"
              type="url"
              required
              placeholder="https://www.youtube.com/watch?v=... or https://youtu.be/..."
              value={form.youtube_url}
              onChange={(e) => setForm({ ...form, youtube_url: e.target.value })}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="demo-video-title">Video title (optional)</Label>
            <Input
              id="demo-video-title"
              placeholder="e.g., How to use Plan My Tour"
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="demo-video-description">Description *</Label>
          <Textarea
            id="demo-video-description"
            required
            rows={3}
            placeholder="Describe what users will learn in this demo video..."
            value={form.description}
            onChange={(e) => setForm({ ...form, description: e.target.value })}
          />
        </div>

        <div className="grid gap-4 sm:grid-cols-2 items-center">
          <div className="space-y-1.5">
            <Label htmlFor="demo-video-order">Display order</Label>
            <Input
              id="demo-video-order"
              type="number"
              min={0}
              value={form.sort_order}
              onChange={(e) => setForm({ ...form, sort_order: Number(e.target.value) || 0 })}
            />
          </div>

          <div className="flex items-center justify-between rounded-xl border border-border px-3.5 py-2.5 sm:mt-5">
            <div>
              <Label htmlFor="demo-video-confirmed" className="text-sm font-medium cursor-pointer">
                Confirmed &amp; visible to users
              </Label>
              <p className="text-[11px] text-muted-foreground">
                Only confirmed videos are shown on the app Demo Video page.
              </p>
            </div>
            <Switch
              id="demo-video-confirmed"
              checked={form.is_confirmed}
              onCheckedChange={(checked) => setForm({ ...form, is_confirmed: checked })}
            />
          </div>
        </div>

        {previewVideoId ? (
          <div className="flex items-center gap-3 rounded-xl border border-border bg-muted/40 p-2.5">
            <img
              src={`https://img.youtube.com/vi/${previewVideoId}/mqdefault.jpg`}
              alt="YouTube preview thumbnail"
              className="h-14 w-24 shrink-0 rounded-lg object-cover border border-border"
            />
            <div className="min-w-0 flex-1 text-xs">
              <p className="font-medium text-foreground">Valid YouTube video detected</p>
              <p className="truncate text-muted-foreground">{form.youtube_url}</p>
            </div>
          </div>
        ) : null}

        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" size="sm" disabled={saveMutation.isPending}>
            {saveMutation.isPending ? (
              <Loader2 className="size-4 animate-spin" />
            ) : editingId ? (
              <Save className="size-4" />
            ) : (
              <Plus className="size-4" />
            )}
            {editingId ? "Update video" : "Save video"}
          </Button>
          {statusMessage ? (
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700">
              <CheckCircle2 className="size-3.5" />
              {statusMessage}
            </span>
          ) : null}
        </div>

        {saveMutation.isError ? (
          <p className="text-sm text-destructive">
            {getErrorMessage(saveMutation.error, "Could not save demo video.")}
          </p>
        ) : null}
      </form>

      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold">Saved demo videos</h3>
            <p className="text-xs text-muted-foreground">
              {videosQuery.data?.length ?? 0} total · {confirmedCount} confirmed &amp; visible to users
            </p>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => videosQuery.refetch()}
            disabled={videosQuery.isFetching}
          >
            <RefreshCw className={`size-3.5 ${videosQuery.isFetching ? "animate-spin" : ""}`} />
            Refresh
          </Button>
        </div>

        {videosQuery.isLoading ? (
          <div className="flex items-center gap-2 rounded-xl border border-border bg-card p-4 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin" /> Loading demo videos…
          </div>
        ) : videosQuery.isError ? (
          <div className="rounded-xl border border-destructive/40 bg-destructive/5 p-4 text-sm text-destructive">
            {getErrorMessage(videosQuery.error, "Could not load demo videos.")}
          </div>
        ) : videosQuery.data?.length ? (
          <div className="space-y-3">
            {videosQuery.data.map((video, index) => {
              const ytId = extractYouTubeVideoId(video.youtube_url);
              return (
                <div
                  key={video.id}
                  className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-4 sm:flex-row sm:items-start"
                >
                  {ytId ? (
                    <a
                      href={video.youtube_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="group relative block h-24 w-full shrink-0 overflow-hidden rounded-xl border border-border bg-muted sm:w-40"
                    >
                      <img
                        src={`https://img.youtube.com/vi/${ytId}/mqdefault.jpg`}
                        alt={video.title || `Demo video ${index + 1}`}
                        className="h-full w-full object-cover transition-transform group-hover:scale-105"
                      />
                      <span className="absolute inset-0 flex items-center justify-center bg-black/25">
                        <PlayCircle className="size-8 text-white drop-shadow" />
                      </span>
                    </a>
                  ) : null}

                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-sm font-semibold">
                        {video.title || `Demo Video #${index + 1}`}
                      </p>
                      <Badge variant={video.is_confirmed ? "default" : "secondary"}>
                        {video.is_confirmed ? "Confirmed" : "Hidden / Draft"}
                      </Badge>
                      <span className="text-[11px] text-muted-foreground">
                        Order: {video.sort_order}
                      </span>
                    </div>
                    <p className="text-sm text-muted-foreground whitespace-pre-line">
                      {video.description}
                    </p>
                    <a
                      href={video.youtube_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline break-all"
                    >
                      <ExternalLink className="size-3 shrink-0" />
                      {video.youtube_url}
                    </a>
                  </div>

                  <div className="flex items-center justify-end gap-2 sm:flex-col sm:items-end">
                    <div className="flex items-center gap-2">
                      <span className="text-xs text-muted-foreground">
                        {video.is_confirmed ? "Visible" : "Hidden"}
                      </span>
                      <Switch
                        checked={video.is_confirmed}
                        disabled={toggleMutation.isPending}
                        onCheckedChange={() => toggleMutation.mutate(video)}
                        aria-label={`${video.is_confirmed ? "Hide" : "Confirm"} ${video.title || "demo video"}`}
                      />
                    </div>
                    <div className="flex items-center gap-1">
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        aria-label={`Edit ${video.title || "demo video"}`}
                        onClick={() => startEdit(video)}
                      >
                        <Pencil className="size-4" />
                      </Button>
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        aria-label={`Delete ${video.title || "demo video"}`}
                        disabled={deleteMutation.isPending}
                        onClick={() => {
                          if (window.confirm("Delete this demo video?")) {
                            deleteMutation.mutate(video.id);
                          }
                        }}
                      >
                        <Trash2 className="size-4 text-destructive" />
                      </Button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="rounded-2xl border border-dashed border-border bg-card p-6 text-center text-sm text-muted-foreground">
            No demo videos saved yet. Add your first YouTube tutorial link above.
          </div>
        )}
      </div>
    </div>
  );
}
