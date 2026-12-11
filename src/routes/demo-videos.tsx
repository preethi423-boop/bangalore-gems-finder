import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ArrowLeft, ExternalLink, Loader2, PlayCircle, Video } from "lucide-react";
import {
  extractYouTubeVideoId,
  listPublicDemoVideos,
  type PublicDemoVideo,
} from "@/lib/demo-videos.functions";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/demo-videos")({
  head: () => ({
    meta: [
      { title: "How to Use Namma Spot – Demo Videos" },
      {
        name: "description",
        content:
          "Watch official Namma Spot demo videos and step-by-step YouTube guides on how to use the app.",
      },
      { property: "og:title", content: "How to Use Namma Spot – Demo Videos" },
      {
        property: "og:description",
        content:
          "Watch official Namma Spot demo videos and step-by-step YouTube guides on how to use the app.",
      },
      { property: "og:type", content: "website" },
    ],
  }),
  component: DemoVideosPage,
});

function DemoVideoCard({ video, index }: { video: PublicDemoVideo; index: number }) {
  const ytId = extractYouTubeVideoId(video.youtube_url);
  const displayTitle = video.title?.trim() || `Demo Video #${index + 1}`;

  return (
    <article className="overflow-hidden rounded-2xl border border-border bg-card shadow-sm transition-shadow hover:shadow-md">
      <div className="flex flex-col sm:flex-row">
        <a
          href={video.youtube_url}
          target="_blank"
          rel="noopener noreferrer"
          className="group relative block aspect-video w-full shrink-0 overflow-hidden bg-muted sm:w-64"
          aria-label={`Watch ${displayTitle} on YouTube`}
        >
          {ytId ? (
            <img
              src={`https://img.youtube.com/vi/${ytId}/hqdefault.jpg`}
              alt={displayTitle}
              loading="lazy"
              className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-105"
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center bg-muted">
              <Video className="size-10 text-muted-foreground" />
            </div>
          )}
          <span className="absolute inset-0 flex items-center justify-center bg-black/25 transition-colors group-hover:bg-black/35">
            <span className="flex size-12 items-center justify-center rounded-full bg-red-600 text-white shadow-lg transition-transform group-hover:scale-110">
              <PlayCircle className="size-7" />
            </span>
          </span>
        </a>

        <div className="flex flex-1 flex-col justify-between p-4">
          <div className="space-y-1.5">
            <h2 className="text-base font-semibold leading-snug text-foreground">
              <a
                href={video.youtube_url}
                target="_blank"
                rel="noopener noreferrer"
                className="hover:text-primary hover:underline"
              >
                {displayTitle}
              </a>
            </h2>
            <p className="text-sm leading-relaxed text-muted-foreground whitespace-pre-line">
              {video.description}
            </p>
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-border/60">
            <a
              href={video.youtube_url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 text-xs font-medium text-primary hover:underline break-all"
            >
              <ExternalLink className="size-3.5 shrink-0" />
              Open in YouTube
            </a>
            <Button asChild size="sm">
              <a href={video.youtube_url} target="_blank" rel="noopener noreferrer">
                <PlayCircle className="size-4" />
                Watch on YouTube
              </a>
            </Button>
          </div>
        </div>
      </div>
    </article>
  );
}

function DemoVideosPage() {
  const fetchVideos = useServerFn(listPublicDemoVideos);

  const videosQuery = useQuery({
    queryKey: ["demo-videos", "public"],
    queryFn: () => fetchVideos(),
  });

  return (
    <main className="min-h-screen bg-background px-4 py-6">
      <div className="mx-auto w-full max-w-3xl space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight flex items-center gap-2">
              <PlayCircle className="size-6 text-primary" />
              How to use Namma Spot
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Tap any demo video below to watch step-by-step guides directly on YouTube.
            </p>
          </div>
          <Button asChild variant="outline" size="sm">
            <Link to="/">
              <ArrowLeft className="size-4" />
              Back to map
            </Link>
          </Button>
        </div>

        {videosQuery.isLoading ? (
          <div className="flex items-center justify-center gap-2 rounded-2xl border border-border bg-card p-10 text-sm text-muted-foreground">
            <Loader2 className="size-5 animate-spin" />
            Loading demo videos…
          </div>
        ) : videosQuery.isError ? (
          <div className="rounded-2xl border border-destructive/40 bg-destructive/5 p-6 text-center text-sm text-destructive">
            Could not load demo videos right now. Please try again in a moment.
          </div>
        ) : videosQuery.data?.length ? (
          <div className="space-y-4">
            {videosQuery.data.map((video, index) => (
              <DemoVideoCard key={video.id} video={video} index={index} />
            ))}
          </div>
        ) : (
          <div className="rounded-2xl border border-dashed border-border bg-card p-10 text-center">
            <PlayCircle className="mx-auto size-8 text-muted-foreground/70" />
            <h2 className="mt-3 text-base font-semibold">No demo videos yet</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              App walkthrough videos will appear here once published by the Namma Spot team.
            </p>
          </div>
        )}
      </div>
    </main>
  );
}
