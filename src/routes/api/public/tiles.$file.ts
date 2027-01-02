import { createFileRoute } from "@tanstack/react-router";
import { servePmtilesFile } from "@/lib/pmtiles.server";

export const Route = createFileRoute("/api/public/tiles/$file")({
  server: {
    handlers: {
      GET: ({ params, request }) => servePmtilesFile(params.file, request),
      HEAD: ({ params, request }) => servePmtilesFile(params.file, request),
      OPTIONS: ({ params, request }) => servePmtilesFile(params.file, request),
    },
  },
});
