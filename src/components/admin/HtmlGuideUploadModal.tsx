import { useRef, useState } from "react";
import {
  CheckCircle2,
  Clock,
  FileCode2,
  Loader2,
  MapPin,
  Plus,
  Route,
  Sparkles,
  Upload,
  Utensils,
  Wallet,
  X,
} from "lucide-react";
import { searchPlacesWithKey } from "@/lib/places-direct";
import { getDefaultMapsKey } from "@/lib/places.functions";
import { activeUserKey, effectiveMapsKey } from "@/lib/user-key";
import {
  formatDistanceKm,
  formatDurationMinutes,
  getCategoryLabel,
} from "@/lib/road-trips";
import {
  buildGuideDescription,
  parseRoadTripHtmlGuide,
  type ParsedRoadTripGuide,
} from "@/lib/road-trip-html-parser";
import { formatRoadTripsError } from "@/lib/road-trips-error";
import { CoverImageUploadField } from "@/components/admin/CoverImageUploadField";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";

export type HtmlGuidePublishPayload = {
  title: string;
  description: string;
  startingLocation: string;
  startingLat: number;
  startingLng: number;
  destination: string;
  latitude: number;
  longitude: number;
  totalDistanceKm: number;
  estimatedDurationMinutes: number;
  coverImage: string;
  category: ParsedRoadTripGuide["suggestedCategory"];
  isSpecialTrip: boolean;
  isActive: boolean;
  evFriendly: boolean;
  stops: {
    stopName: string;
    stopType: string;
    address: string;
    latitude: number;
    longitude: number;
    sequenceNumber: number;
    distanceFromPreviousKm: number;
  }[];
};

type Props = {
  open: boolean;
  onClose: () => void;
  onPublishGuide: (payload: HtmlGuidePublishPayload) => Promise<void>;
};

export function HtmlGuideUploadModal({ open, onClose, onPublishGuide }: Props) {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const [fileName, setFileName] = useState("");
  const [guide, setGuide] = useState<ParsedRoadTripGuide | null>(null);
  const [destCoords, setDestCoords] = useState<{ lat: number; lng: number }>({
    lat: 14.5479,
    lng: 74.3188,
  });
  const [originCoords, setOriginCoords] = useState<{ lat: number; lng: number }>({
    lat: 12.9716,
    lng: 77.5946,
  });
  const [locating, setLocating] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [publishedCount, setPublishedCount] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  if (!open) return null;

  const resolveCoordinates = async (parsed: ParsedRoadTripGuide) => {
    setLocating(true);
    try {
      const key =
        activeUserKey() ||
        effectiveMapsKey() ||
        (await getDefaultMapsKey().catch(() => ""));
      if (!key) {
        setInfoMsg(
          `Parsed "${parsed.title}". Add a Maps API key to auto-resolve GPS coordinates.`,
        );
        return;
      }

      const [destRes, origRes] = await Promise.all([
        searchPlacesWithKey(key, parsed.destination).catch(() => []),
        searchPlacesWithKey(key, parsed.startingLocation).catch(() => []),
      ]);

      if (destRes[0]) {
        setDestCoords({ lat: destRes[0].lat, lng: destRes[0].lng });
      }
      if (origRes[0]) {
        setOriginCoords({ lat: origRes[0].lat, lng: origRes[0].lng });
      }

      // Resolve coordinates for each parsed attraction stop
      const enriched = await Promise.all(
        parsed.attractions.map(async (attr) => {
          const hits = await searchPlacesWithKey(
            key,
            `${attr.name}, ${parsed.destination}`,
          ).catch(() => []);
          const best = hits[0];
          return best
            ? {
                ...attr,
                latitude: String(best.lat),
                longitude: String(best.lng),
                address: best.address || "",
              }
            : attr;
        }),
      );

      setGuide((prev) => (prev ? { ...prev, attractions: enriched } : prev));
      const matchedCount = enriched.filter((a) => a.latitude && a.longitude).length;
      setInfoMsg(
        `Built page from HTML: ${parsed.attractions.length} attractions (${matchedCount} mapped), ${parsed.itinerary.length} itinerary days, ${parsed.localFood.length} food items.`,
      );
    } finally {
      setLocating(false);
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    if (!/\.html?$/i.test(file.name)) {
      setErrorMsg("Please upload an .html travel guide file (e.g. gokarna-travel-guide.html).");
      return;
    }

    setErrorMsg(null);
    setInfoMsg(null);
    setFileName(file.name);

    try {
      const text = await file.text();
      const parsed = parseRoadTripHtmlGuide(text, file.name);
      setGuide(parsed);
      void resolveCoordinates(parsed);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not parse HTML file.");
    }
  };

  const handlePublish = async () => {
    if (!guide) return;
    setPublishing(true);
    setErrorMsg(null);
    try {
      const stops = guide.attractions
        .filter((a) => a.name.trim() && a.latitude && a.longitude)
        .map((a, idx) => ({
          stopName: a.name.trim(),
          stopType: a.tag.trim() || "attraction",
          address: a.address.trim(),
          latitude: Number(a.latitude),
          longitude: Number(a.longitude),
          sequenceNumber: idx + 1,
          distanceFromPreviousKm: 0,
        }));

      await onPublishGuide({
        title: guide.title,
        description: buildGuideDescription(guide),
        startingLocation: guide.startingLocation,
        startingLat: originCoords.lat,
        startingLng: originCoords.lng,
        destination: guide.destination,
        latitude: destCoords.lat,
        longitude: destCoords.lng,
        totalDistanceKm: Number(guide.distanceKm) || 0,
        estimatedDurationMinutes: Number(guide.estimatedDurationMinutes) || 0,
        coverImage: guide.coverImage,
        category: guide.suggestedCategory,
        isSpecialTrip: true,
        isActive: true,
        evFriendly: guide.suggestedCategory === "ev_friendly",
        stops,
      });

      setPublishedCount((c) => c + 1);
      setInfoMsg(
        `Added "${guide.title}" to Road Trips Today! Upload another HTML file to keep adding plans.`,
      );
      setGuide(null);
      setFileName("");
    } catch (err) {
      setErrorMsg(formatRoadTripsError(err));
    } finally {
      setPublishing(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-2 backdrop-blur-sm sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="html-guide-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-2xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-2 border-b border-border bg-teal-50/70 px-4 py-3 sm:px-5">
          <div className="min-w-0">
            <h2
              id="html-guide-modal-title"
              className="flex items-center gap-1.5 text-sm font-bold text-foreground sm:text-base"
            >
              <FileCode2 className="size-4 shrink-0 text-teal-700" />
              <span>Upload HTML Travel Guide</span>
              {publishedCount > 0 ? (
                <Badge className="bg-emerald-600 text-[10px] text-white">
                  {publishedCount} added
                </Badge>
              ) : null}
            </h2>
            <p className="text-[11px] text-muted-foreground sm:text-xs">
              Upload any HTML guide (like <code>gokarna-travel-guide.html</code>) to auto-build itinerary, attractions, food &amp; budget and add to Road Trips Today.
            </p>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="size-8 shrink-0"
            onClick={onClose}
            aria-label="Close modal"
          >
            <X className="size-4" />
          </Button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-4 overflow-x-hidden overflow-y-auto p-3 sm:p-5">
          {/* File Drop / Pick Box */}
          <div className="flex flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-teal-300 bg-teal-50/30 p-5 text-center">
            <Upload className="size-6 text-teal-700" />
            <p className="text-xs font-semibold text-foreground">
              {fileName ? `Loaded: ${fileName}` : "Choose an .html travel guide file"}
            </p>
            <p className="text-[11px] text-muted-foreground">
              Automatically extracts title, distance, budget, attractions, day-by-day itinerary, local food &amp; tips.
            </p>
            <input
              ref={fileRef}
              type="file"
              accept=".html,.htm,text/html"
              className="hidden"
              onChange={(e) => void handleFileChange(e)}
            />
            <Button
              type="button"
              size="sm"
              className="mt-1 gap-1.5 bg-teal-700 text-xs text-white hover:bg-teal-800"
              onClick={() => fileRef.current?.click()}
            >
              <Upload className="size-3.5" />
              {guide ? "Upload another HTML file" : "Select HTML file"}
            </Button>
          </div>

          {locating ? (
            <p className="flex items-center gap-2 text-xs font-medium text-teal-700">
              <Loader2 className="size-3.5 animate-spin" />
              Resolving real GPS coordinates for destination and attractions...
            </p>
          ) : null}

          {infoMsg ? (
            <p className="flex items-start gap-1.5 text-xs font-medium text-emerald-700">
              <CheckCircle2 className="mt-0.5 size-3.5 shrink-0" />
              <span>{infoMsg}</span>
            </p>
          ) : null}

          {errorMsg ? (
            <p className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-xs font-medium text-destructive">
              {errorMsg}
            </p>
          ) : null}

          {/* Full Auto-Built Preview */}
          {guide ? (
            <div className="space-y-4">
              {/* Cover Image Upload */}
              <div className="rounded-xl border border-border bg-background/60 p-3">
                <CoverImageUploadField
                  id="html-guide-cover"
                  label="Trip Cover Image (upload or paste URL)"
                  value={guide.coverImage}
                  onChange={(val) => setGuide({ ...guide, coverImage: val })}
                  compact
                />
              </div>

              {/* Hero Preview Card */}
              <div className="overflow-hidden rounded-2xl border border-border bg-card shadow-sm">
                {guide.coverImage ? (
                  <img
                    src={guide.coverImage}
                    alt={guide.title}
                    className="h-44 w-full object-cover"
                  />
                ) : null}
                <div className="bg-gradient-to-r from-[#123d49] to-[#087e8b] px-4 py-4 text-white">
                  {guide.eyebrow ? (
                    <p className="text-[10px] font-bold uppercase tracking-widest text-teal-200">
                      {guide.eyebrow}
                    </p>
                  ) : null}
                  <h3 className="mt-1 text-base font-bold leading-snug sm:text-lg">
                    {guide.title}
                  </h3>
                  <p className="mt-1 text-xs text-teal-50">{guide.description}</p>
                  <div className="mt-2.5 flex flex-wrap gap-1.5">
                    <Badge className="bg-white/20 text-[10px] text-white">
                      {getCategoryLabel(guide.suggestedCategory)}
                    </Badge>
                    {guide.chips.map((c, i) => (
                      <Badge key={i} className="bg-white/15 text-[10px] text-white">
                        {c}
                      </Badge>
                    ))}
                  </div>
                </div>

                {/* Stats Strip */}
                <div className="grid grid-cols-1 gap-2 border-b border-border bg-background/50 p-3 text-xs sm:grid-cols-3">
                  <div className="flex items-center gap-1.5">
                    <Route className="size-3.5 text-teal-700" />
                    <span>
                      <strong>{formatDistanceKm(Number(guide.distanceKm) || 0)}</strong> from{" "}
                      {guide.startingLocation}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Clock className="size-3.5 text-teal-700" />
                    <span>
                      <strong>
                        {formatDurationMinutes(Number(guide.estimatedDurationMinutes) || 0)}
                      </strong>{" "}
                      est. drive
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Wallet className="size-3.5 text-teal-700" />
                    <strong>{guide.budgetSummary || "Indicative estimate"}</strong>
                  </div>
                </div>

                <div className="space-y-4 p-4">
                  {/* Attractions */}
                  {guide.attractions.length > 0 ? (
                    <div className="space-y-2">
                      <h4 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-muted-foreground">
                        <MapPin className="size-3.5 text-teal-700" />
                        Top Attractions ({guide.attractions.length})
                      </h4>
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        {guide.attractions.map((a, idx) => (
                          <div
                            key={idx}
                            className="space-y-1.5 rounded-xl border border-border/80 bg-background/40 p-2.5 text-xs"
                          >
                            {a.imageUrl ? (
                              <img
                                src={a.imageUrl}
                                alt={a.name}
                                className="h-24 w-full rounded-lg object-cover"
                              />
                            ) : null}
                            <div className="flex flex-wrap items-center justify-between gap-1">
                              <strong className="text-foreground">{a.name}</strong>
                              <span className="rounded-full bg-teal-50 px-2 py-0.5 text-[10px] font-semibold text-teal-800">
                                {a.tag}
                              </span>
                            </div>
                            <p className="text-[11px] text-muted-foreground">{a.description}</p>
                            {a.latitude && a.longitude ? (
                              <p className="text-[10px] text-emerald-700">
                                Mapped: {Number(a.latitude).toFixed(4)}, {Number(a.longitude).toFixed(4)}
                              </p>
                            ) : null}
                          </div>
                        ))}
                      </div>
                    </div>
                  ) : null}

                  {/* Itinerary */}
                  {guide.itinerary.length > 0 ? (
                    <div className="space-y-2">
                      <h4 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-muted-foreground">
                        <Sparkles className="size-3.5 text-teal-700" />
                        Day-by-Day Itinerary ({guide.itinerary.length} days)
                      </h4>
                      {guide.itinerary.map((d, idx) => (
                        <div
                          key={idx}
                          className="space-y-1 rounded-lg border-l-4 border-teal-700 bg-background/50 p-2.5 text-xs"
                        >
                          <p className="font-bold text-foreground">{d.dayTitle}</p>
                          {d.rows.map((r, rIdx) => (
                            <p key={rIdx} className="text-[11px] text-muted-foreground">
                              <strong className="text-foreground">{r.time}:</strong> {r.plan}
                            </p>
                          ))}
                          {d.foodIdea ? (
                            <p className="text-[11px] font-medium text-teal-800">
                              Food idea: {d.foodIdea}
                            </p>
                          ) : null}
                        </div>
                      ))}
                    </div>
                  ) : null}

                  {/* Local Food */}
                  {guide.localFood.length > 0 ? (
                    <div className="space-y-1.5">
                      <h4 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-muted-foreground">
                        <Utensils className="size-3.5 text-teal-700" />
                        Local Food ({guide.localFood.length})
                      </h4>
                      <div className="flex flex-wrap gap-1.5">
                        {guide.localFood.map((f, idx) => (
                          <span
                            key={idx}
                            className="rounded-full border border-border bg-background px-2.5 py-1 text-[11px] font-medium"
                          >
                            {f.dish}
                          </span>
                        ))}
                      </div>
                    </div>
                  ) : null}

                  {/* Budget Table */}
                  {guide.budgetRows.length > 0 ? (
                    <div className="space-y-1.5">
                      <h4 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-muted-foreground">
                        <Wallet className="size-3.5 text-teal-700" />
                        Indicative Budget
                      </h4>
                      <div className="overflow-hidden rounded-lg border border-border">
                        {guide.budgetRows.map((row, idx) => (
                          <div
                            key={idx}
                            className={`flex items-center justify-between px-3 py-1.5 text-xs ${
                              row.isTotal
                                ? "bg-teal-50 font-bold text-teal-950"
                                : idx % 2 === 0
                                  ? "bg-card"
                                  : "bg-background/50"
                            }`}
                          >
                            <span>{row.expense}</span>
                            <span>{row.range}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  ) : null}
                </div>
              </div>
            </div>
          ) : null}
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border bg-background/80 px-4 py-3 sm:px-5">
          <Button type="button" variant="outline" size="sm" className="h-8 text-xs" onClick={onClose}>
            Close
          </Button>
          <Button
            type="button"
            size="sm"
            disabled={!guide || publishing || locating}
            className="h-8 gap-1.5 bg-teal-700 text-xs font-semibold text-white hover:bg-teal-800"
            onClick={() => void handlePublish()}
          >
            {publishing ? (
              <Loader2 className="size-3.5 animate-spin" />
            ) : (
              <Plus className="size-3.5" />
            )}
            {publishing ? "Adding to Road Trips..." : "Add to Road Trips Today"}
          </Button>
        </div>
      </div>
    </div>
  );
}
