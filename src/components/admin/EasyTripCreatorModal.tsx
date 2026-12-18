import { useEffect, useMemo, useState } from "react";
import {
  CheckCircle2,
  Clock,
  Eye,
  Loader2,
  MapPin,
  Pencil,
  Plus,
  Route,
  Sparkles,
  Tag,
  Trash2,
  X,
  Zap,
} from "lucide-react";
import { searchPlacesWithKey } from "@/lib/places-direct";
import { getDefaultMapsKey } from "@/lib/places.functions";
import { activeUserKey, effectiveMapsKey } from "@/lib/user-key";
import {
  ROAD_TRIP_CATEGORIES,
  formatDistanceKm,
  formatDurationMinutes,
  getCategoryLabel,
  type RoadTripCategory,
} from "@/lib/road-trips";
import { formatRoadTripsError } from "@/lib/road-trips-error";
import { CoverImageUploadField } from "@/components/admin/CoverImageUploadField";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";

export type EasyTripStopDraft = {
  stopName: string;
  stopType: string;
  address: string;
  latitude: string;
  longitude: string;
};

export type EasyTripFormState = {
  title: string;
  description: string;
  startingLocation: string;
  startingLat: string;
  startingLng: string;
  destination: string;
  latitude: string;
  longitude: string;
  totalDistanceKm: string;
  estimatedDurationMinutes: string;
  coverImage: string;
  category: RoadTripCategory;
  isSpecialTrip: boolean;
  isActive: boolean;
  evFriendly: boolean;
  seatAvailability: string;
  sortOrder: number;
  offerTitle: string;
  offerDescription: string;
  discountPercentage: string;
  stops: EasyTripStopDraft[];
};

const EMPTY_DRAFT: EasyTripFormState = {
  title: "",
  description: "",
  startingLocation: "Bengaluru",
  startingLat: "12.9716",
  startingLng: "77.5946",
  destination: "",
  latitude: "",
  longitude: "",
  totalDistanceKm: "",
  estimatedDurationMinutes: "",
  coverImage: "",
  category: "scenic",
  isSpecialTrip: true,
  isActive: true,
  evFriendly: false,
  seatAvailability: "",
  sortOrder: 0,
  offerTitle: "",
  offerDescription: "",
  discountPercentage: "",
  stops: [],
};

const PRESETS: { id: string; label: string; data: EasyTripFormState }[] = [
  {
    id: "coorg",
    label: "Coorg Coffee & Falls",
    data: {
      title: "Coorg Coffee & Waterfalls Drive",
      description:
        "Scenic drive from Bengaluru via Mysuru and Hunsur into Madikeri coffee estates, waterfalls, and sunset viewpoints.",
      startingLocation: "Bengaluru",
      startingLat: "12.9716",
      startingLng: "77.5946",
      destination: "Coorg (Madikeri)",
      latitude: "12.4244",
      longitude: "75.7382",
      totalDistanceKm: "255",
      estimatedDurationMinutes: "330",
      coverImage: "",
      category: "today_special",
      isSpecialTrip: true,
      isActive: true,
      evFriendly: true,
      seatAvailability: "",
      sortOrder: 1,
      offerTitle: "",
      offerDescription: "",
      discountPercentage: "",
      stops: [
        {
          stopName: "Namdroling Monastery (Golden Temple)",
          stopType: "temple",
          address: "Bylakuppe, Kushalnagar, Karnataka",
          latitude: "12.4299",
          longitude: "75.9669",
        },
        {
          stopName: "Abbey Falls",
          stopType: "waterfall",
          address: "Abbey Falls Rd, Madikeri, Karnataka",
          latitude: "12.4584",
          longitude: "75.7166",
        },
        {
          stopName: "Raja's Seat",
          stopType: "attraction",
          address: "Stuart Hill, Madikeri, Karnataka",
          latitude: "12.4148",
          longitude: "75.7380",
        },
      ],
    },
  },
  {
    id: "chikmagalur",
    label: "Chikmagalur Hills",
    data: {
      title: "Chikmagalur Heritage & Coffee Run",
      description:
        "Fast highway drive on NH 75 via Hassan and Belur with heritage temple stops and Western Ghats coffee estate views.",
      startingLocation: "Bengaluru",
      startingLat: "12.9716",
      startingLng: "77.5946",
      destination: "Chikmagalur",
      latitude: "13.3161",
      longitude: "75.7720",
      totalDistanceKm: "250",
      estimatedDurationMinutes: "300",
      coverImage: "",
      category: "weekend",
      isSpecialTrip: true,
      isActive: true,
      evFriendly: true,
      seatAvailability: "",
      sortOrder: 2,
      offerTitle: "",
      offerDescription: "",
      discountPercentage: "",
      stops: [
        {
          stopName: "Yagachi Dam",
          stopType: "lake",
          address: "Belur Taluk, Hassan, Karnataka",
          latitude: "13.1539",
          longitude: "75.8758",
        },
        {
          stopName: "Chennakeshava Temple",
          stopType: "temple",
          address: "Belur, Hassan, Karnataka",
          latitude: "13.1623",
          longitude: "75.8609",
        },
      ],
    },
  },
  {
    id: "mysuru",
    label: "Mysuru Royal",
    data: {
      title: "Mysuru Royal Express Drive",
      description:
        "Smooth expressway drive via Ramanagara and Srirangapatna with heritage palace and hilltop temple stops.",
      startingLocation: "Bengaluru",
      startingLat: "12.9716",
      startingLng: "77.5946",
      destination: "Mysuru",
      latitude: "12.2958",
      longitude: "76.6394",
      totalDistanceKm: "146",
      estimatedDurationMinutes: "160",
      coverImage: "",
      category: "family",
      isSpecialTrip: false,
      isActive: true,
      evFriendly: true,
      seatAvailability: "",
      sortOrder: 3,
      offerTitle: "",
      offerDescription: "",
      discountPercentage: "",
      stops: [
        {
          stopName: "Srirangapatna Heritage Stop",
          stopType: "heritage",
          address: "Srirangapatna, Mandya, Karnataka",
          latitude: "12.4216",
          longitude: "76.6931",
        },
        {
          stopName: "Mysore Palace",
          stopType: "attraction",
          address: "Sayyaji Rao Rd, Mysuru, Karnataka",
          latitude: "12.3052",
          longitude: "76.6552",
        },
      ],
    },
  },
  {
    id: "nandi",
    label: "Nandi Hills",
    data: {
      title: "Nandi Hills Quick Sunrise Trip",
      description:
        "Early morning one-day hill drive from Bengaluru with sunrise viewpoint and historic temple visit.",
      startingLocation: "Bengaluru",
      startingLat: "12.9716",
      startingLng: "77.5946",
      destination: "Nandi Hills",
      latitude: "13.3702",
      longitude: "77.6835",
      totalDistanceKm: "55",
      estimatedDurationMinutes: "120",
      coverImage: "",
      category: "one_day",
      isSpecialTrip: false,
      isActive: true,
      evFriendly: false,
      seatAvailability: "",
      sortOrder: 4,
      offerTitle: "",
      offerDescription: "",
      discountPercentage: "",
      stops: [
        {
          stopName: "Bhoga Nandeeshwara Temple",
          stopType: "temple",
          address: "Nandi Village, Chikkaballapur, Karnataka",
          latitude: "13.3812",
          longitude: "77.6987",
        },
      ],
    },
  },
];

function cloneDraft(d: EasyTripFormState): EasyTripFormState {
  return {
    ...d,
    stops: d.stops.map((s) => ({ ...s })),
  };
}

function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function titleCase(str: string): string {
  return str
    .trim()
    .split(/\s+/)
    .map((w) => (w ? w[0].toUpperCase() + w.slice(1) : ""))
    .join(" ");
}

function parseTripPrompt(raw: string): {
  originQuery: string | null;
  destinationQuery: string;
  stopKeyword: string;
  category: RoadTripCategory;
  isSpecialTrip: boolean;
  evFriendly: boolean;
  discountPercent: string;
  offerTitle: string;
} {
  const text = raw.trim();
  const lower = text.toLowerCase();

  const evFriendly = /\bev\b|electric|charging/.test(lower);
  const isSpecialTrip = /special|today/.test(lower);
  const pctMatch = lower.match(/(\d+)\s*%/);
  const discountPercent = pctMatch ? pctMatch[1] : "";
  const offerTitle = discountPercent
    ? /early\s*bird/.test(lower)
      ? "Weekend Early Bird"
      : `${discountPercent}% Off Special`
    : "";

  let category: RoadTripCategory = isSpecialTrip ? "today_special" : "scenic";
  let stopKeyword = "top attractions";

  if (/beach|coast|sea/.test(lower)) {
    stopKeyword = "best beaches";
    category = isSpecialTrip ? "today_special" : "weekend";
  } else if (/temple|pilgrim|spiritual/.test(lower)) {
    stopKeyword = "famous temples";
    category = isSpecialTrip ? "today_special" : "family";
  } else if (/waterfall|falls/.test(lower)) {
    stopKeyword = "waterfalls";
    category = isSpecialTrip ? "today_special" : "nature_adventure";
  } else if (/hill|trek|mountain|forest|wildlife|nature/.test(lower)) {
    stopKeyword = "viewpoints and attractions";
    category = isSpecialTrip ? "today_special" : "nature_adventure";
  } else if (/family/.test(lower)) {
    category = "family";
  } else if (/one\s*-?\s*day|day\s*trip|1\s*-?\s*day/.test(lower)) {
    category = "one_day";
  } else if (/weekend|\d+\s*-?\s*night|\d+\s*-?\s*day/.test(lower)) {
    category = "weekend";
  } else if (evFriendly) {
    category = "ev_friendly";
  }

  // Strip filler modifiers so place search gets the real location name
  const cleaned = text
    .replace(/\d+\s*%/g, " ")
    .replace(/\b\d+\s*-?\s*(day|days|night|nights)\b/gi, " ")
    .replace(
      /\b(beach|beaches|trip|tour|drive|road\s*trip|getaway|plan|route|special|today|today's|weekend|one\s*-?\s*day|family|nature|adventure|scenic|ev|electric|charging|early\s*bird|offer|discount|off|with|and|from|via|for|in)\b/gi,
      " ",
    )
    .replace(/\s+/g, " ")
    .trim();

  // Support "Origin to Destination" format
  let originQuery: string | null = null;
  let destinationQuery = cleaned || text;
  const toSplit = text.match(/^\s*([a-zA-Z\s]+?)\s+to\s+([a-zA-Z\s]+?)(?:\s+(?:beach|trip|tour|drive|weekend|special|ev|with|\d)|$)/i);
  if (toSplit && toSplit[1]?.trim() && toSplit[2]?.trim()) {
    originQuery = toSplit[1].trim();
    destinationQuery = toSplit[2].trim();
  }

  return {
    originQuery,
    destinationQuery: destinationQuery.trim() || text,
    stopKeyword,
    category,
    isSpecialTrip,
    evFriendly,
    discountPercent,
    offerTitle,
  };
}

export type EasyTripCreatorModalProps = {
  open: boolean;
  onClose: () => void;
  onApplyToForm: (draft: EasyTripFormState) => void;
  onPublishLive: (draft: EasyTripFormState) => Promise<void>;
};

export function EasyTripCreatorModal({
  open,
  onClose,
  onApplyToForm,
  onPublishLive,
}: EasyTripCreatorModalProps) {
  const [step, setStep] = useState<"edit" | "preview">("edit");
  const [draft, setDraft] = useState<EasyTripFormState>(() => cloneDraft(EMPTY_DRAFT));
  const [autoSnapshot, setAutoSnapshot] = useState<EasyTripFormState>(() =>
    cloneDraft(EMPTY_DRAFT),
  );
  const [quickNote, setQuickNote] = useState("");
  const [autoFilling, setAutoFilling] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setStep("edit");
    setErrorMsg(null);
    setInfoMsg(null);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  const editedCount = useMemo(() => {
    const keys: (keyof EasyTripFormState)[] = [
      "title",
      "description",
      "startingLocation",
      "destination",
      "totalDistanceKm",
      "estimatedDurationMinutes",
      "category",
      "offerTitle",
      "offerDescription",
      "discountPercentage",
    ];
    return keys.filter((k) => String(draft[k]) !== String(autoSnapshot[k])).length;
  }, [draft, autoSnapshot]);

  if (!open) return null;

  const applyPreset = (data: EasyTripFormState, label: string) => {
    setDraft(cloneDraft(data));
    setAutoSnapshot(cloneDraft(data));
    setErrorMsg(null);
    setInfoMsg(`Auto-filled "${label}". Click Preview Before Live to review.`);
  };

  const handleAutoFillNote = async () => {
    const raw = quickNote.trim();
    if (raw.length < 2) {
      setErrorMsg("Type a destination or trip note (e.g. 'Gokarna beach trip' or 'Mysuru to Ooty').");
      return;
    }

    const parsed = parseTripPrompt(raw);
    const lower = raw.toLowerCase();

    // Only use a preset when the user explicitly typed that exact preset place
    const matchedPreset =
      !parsed.originQuery && lower.includes("coorg")
        ? PRESETS[0]
        : !parsed.originQuery && (lower.includes("chikmagalur") || lower.includes("belur"))
          ? PRESETS[1]
          : !parsed.originQuery && (lower.includes("mysuru") || lower.includes("mysore"))
            ? PRESETS[2]
            : !parsed.originQuery && lower.includes("nandi")
              ? PRESETS[3]
              : null;

    if (matchedPreset) {
      const next = cloneDraft(matchedPreset.data);
      if (parsed.isSpecialTrip) {
        next.isSpecialTrip = true;
        next.category = "today_special";
      }
      if (parsed.evFriendly) next.evFriendly = true;
      if (parsed.discountPercent) {
        next.discountPercentage = parsed.discountPercent;
        next.offerTitle = parsed.offerTitle;
        next.offerDescription = "Only if a real offer applies";
      }
      setDraft(next);
      setAutoSnapshot(cloneDraft(next));
      setErrorMsg(null);
      setInfoMsg(`Auto-filled all fields for ${next.destination}.`);
      return;
    }

    // Live Google Places lookup for ANY destination typed (e.g. Gokarna, Hampi, Ooty, Wayanad, Goa)
    setAutoFilling(true);
    setErrorMsg(null);
    setInfoMsg(null);

    try {
      const key =
        activeUserKey() ||
        effectiveMapsKey() ||
        (await getDefaultMapsKey().catch(() => ""));

      if (!key) {
        // Never overwrite with Coorg — populate what was actually typed and warn
        const fallbackDest = titleCase(parsed.destinationQuery);
        const next: EasyTripFormState = {
          ...cloneDraft(EMPTY_DRAFT),
          title: titleCase(raw),
          description: `Road trip from ${parsed.originQuery ? titleCase(parsed.originQuery) : "Bengaluru"} to ${fallbackDest}.`,
          startingLocation: parsed.originQuery ? titleCase(parsed.originQuery) : "Bengaluru",
          destination: fallbackDest,
          category: parsed.category,
          isSpecialTrip: parsed.isSpecialTrip,
          evFriendly: parsed.evFriendly,
          offerTitle: parsed.offerTitle,
          offerDescription: parsed.discountPercent ? "Only if a real offer applies" : "",
          discountPercentage: parsed.discountPercent,
        };
        setDraft(next);
        setAutoSnapshot(cloneDraft(next));
        setErrorMsg("Google Maps API key not found — filled trip text, please add coordinates manually.");
        return;
      }

      const [destPlaces, originPlaces] = await Promise.all([
        searchPlacesWithKey(key, parsed.destinationQuery),
        parsed.originQuery
          ? searchPlacesWithKey(key, parsed.originQuery)
          : Promise.resolve([]),
      ]);

      const dest = destPlaces[0];
      if (!dest) {
        setErrorMsg(`No place found for "${parsed.destinationQuery}". Try a more specific place name.`);
        return;
      }

      const originName = originPlaces[0]?.name || (parsed.originQuery ? titleCase(parsed.originQuery) : "Bengaluru");
      const originLat = originPlaces[0]?.lat ?? 12.9716;
      const originLng = originPlaces[0]?.lng ?? 77.5946;

      // Search real intermediate stops around the actual destination
      const stopResults = await searchPlacesWithKey(
        key,
        `${parsed.stopKeyword} in ${dest.name}`,
      ).catch(() => []);

      const stops: EasyTripStopDraft[] = stopResults
        .filter((p) => p.name.toLowerCase() !== dest.name.toLowerCase())
        .slice(0, 4)
        .map((p) => ({
          stopName: p.name,
          stopType: p.primaryType || (/beach/i.test(parsed.stopKeyword) ? "beach" : "attraction"),
          address: p.address || "",
          latitude: String(p.lat),
          longitude: String(p.lng),
        }));

      // Estimate road distance (~1.25x straight-line) & duration (~55 km/h avg)
      const straightKm = haversineKm(originLat, originLng, dest.lat, dest.lng);
      const estRoadKm = straightKm > 1 ? Math.round(straightKm * 1.25) : 0;
      const estMinutes = estRoadKm > 0 ? Math.max(30, Math.round((estRoadKm / 55) * 60)) : 0;

      const next: EasyTripFormState = {
        title: titleCase(raw.includes(dest.name.toLowerCase()) ? raw : `${dest.name} Road Trip`),
        description: `Road trip from ${originName} to ${dest.name}${stops.length ? ` covering ${stops.map((s) => s.stopName).slice(0, 3).join(", ")}` : ""}.`,
        startingLocation: originName,
        startingLat: String(originLat),
        startingLng: String(originLng),
        destination: dest.name,
        latitude: String(dest.lat),
        longitude: String(dest.lng),
        totalDistanceKm: estRoadKm > 0 ? String(estRoadKm) : "",
        estimatedDurationMinutes: estMinutes > 0 ? String(estMinutes) : "",
        coverImage: "",
        category: parsed.category,
        isSpecialTrip: parsed.isSpecialTrip,
        isActive: true,
        evFriendly: parsed.evFriendly,
        seatAvailability: "",
        sortOrder: 0,
        offerTitle: parsed.offerTitle,
        offerDescription: parsed.discountPercent ? "Only if a real offer applies" : "",
        discountPercentage: parsed.discountPercent,
        stops,
      };

      setDraft(next);
      setAutoSnapshot(cloneDraft(next));
      setInfoMsg(
        `Auto-filled ${dest.name} (${dest.lat.toFixed(4)}, ${dest.lng.toFixed(4)}) with ${stops.length} real stop${stops.length === 1 ? "" : "s"}.`,
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Could not look up that place right now.",
      );
    } finally {
      setAutoFilling(false);
    }
  };

  const handlePublish = async () => {
    if (!draft.title.trim() || !draft.startingLocation.trim() || !draft.destination.trim()) {
      setErrorMsg("Title, starting location, and destination are required.");
      return;
    }
    if (!draft.latitude.trim() || !draft.longitude.trim()) {
      setErrorMsg("Destination latitude and longitude are required before publishing.");
      return;
    }
    setPublishing(true);
    setErrorMsg(null);
    try {
      await onPublishLive(draft);
      onClose();
    } catch (err) {
      setErrorMsg(formatRoadTripsError(err));
    } finally {
      setPublishing(false);
    }
  };

  const validStops = draft.stops.filter(
    (s) => s.stopName.trim() && s.latitude.trim() && s.longitude.trim(),
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-2 backdrop-blur-sm sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="easy-trip-modal-heading"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-2xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-2 border-b border-border bg-amber-50/60 px-3 py-3 sm:px-5">
          <div className="min-w-0">
            <h2
              id="easy-trip-modal-heading"
              className="flex items-center gap-1.5 text-sm font-bold text-foreground sm:text-base"
            >
              <Sparkles className="size-4 shrink-0 text-orange-600" />
              <span className="truncate">Easy Trip Creator</span>
            </h2>
            <p className="text-[11px] text-muted-foreground sm:text-xs">
              Type any place (e.g. Gokarna beach trip), auto-fill real details &amp; stops, preview, then publish.
            </p>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="size-8 shrink-0"
            onClick={onClose}
            aria-label="Close Easy Trip Creator"
          >
            <X className="size-4" />
          </Button>
        </div>

        {/* Step Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-background/60 px-3 py-2 sm:px-5">
          <div className="flex flex-wrap items-center gap-1.5">
            <Button
              type="button"
              size="sm"
              variant={step === "edit" ? "default" : "outline"}
              className="h-8 gap-1 px-2.5 text-xs"
              onClick={() => setStep("edit")}
            >
              <Pencil className="size-3.5" /> 1. Auto-Fill &amp; Edit
            </Button>
            <Button
              type="button"
              size="sm"
              variant={step === "preview" ? "default" : "outline"}
              className="h-8 gap-1 px-2.5 text-xs"
              onClick={() => setStep("preview")}
            >
              <Eye className="size-3.5" /> 2. Preview
              {editedCount > 0 ? ` (${editedCount})` : ""}
            </Button>
          </div>
          {editedCount > 0 ? (
            <button
              type="button"
              onClick={() => setDraft(cloneDraft(autoSnapshot))}
              className="text-xs font-medium text-orange-700 underline hover:text-orange-900"
            >
              Reset edits
            </button>
          ) : null}
        </div>

        {/* Body */}
        <div className="flex-1 space-y-3.5 overflow-x-hidden overflow-y-auto p-3 sm:p-5">
          {step === "edit" ? (
            <>
              {/* Templates + Live Search Auto-Fill */}
              <div className="space-y-2 rounded-xl border border-amber-200/80 bg-amber-50/40 p-3">
                <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                  Quick Templates or Type Any Place
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {PRESETS.map((p) => (
                    <Button
                      key={p.id}
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-7 bg-white px-2.5 text-[11px]"
                      onClick={() => applyPreset(p.data, p.label)}
                    >
                      {p.label}
                    </Button>
                  ))}
                </div>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <Input
                    value={quickNote}
                    onChange={(e) => setQuickNote(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        void handleAutoFillNote();
                      }
                    }}
                    placeholder="e.g. Gokarna beach trip, Hampi heritage, Mysuru to Ooty"
                    className="h-9 min-w-0 flex-1 bg-white text-xs"
                  />
                  <Button
                    type="button"
                    size="sm"
                    disabled={autoFilling}
                    className="h-9 shrink-0 gap-1.5 bg-orange-600 text-xs text-white hover:bg-orange-700"
                    onClick={() => void handleAutoFillNote()}
                  >
                    {autoFilling ? (
                      <Loader2 className="size-3.5 animate-spin" />
                    ) : (
                      <Sparkles className="size-3.5" />
                    )}
                    {autoFilling ? "Finding place..." : "Auto-Fill"}
                  </Button>
                </div>
              </div>

              {infoMsg ? (
                <p className="flex items-start gap-1.5 text-xs font-medium text-emerald-700">
                  <CheckCircle2 className="mt-0.5 size-3.5 shrink-0" />
                  <span className="min-w-0 break-words">{infoMsg}</span>
                </p>
              ) : null}

              {errorMsg ? (
                <p className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-xs font-medium text-destructive break-words">
                  {errorMsg}
                </p>
              ) : null}

              {/* Core Fields */}
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                <div className="space-y-1 sm:col-span-2">
                  <Label className="text-xs">Trip title</Label>
                  <Input
                    className="h-9 w-full text-xs"
                    placeholder="e.g. Gokarna Beach Trip"
                    value={draft.title}
                    onChange={(e) => setDraft({ ...draft, title: e.target.value })}
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Category</Label>
                  <select
                    value={draft.category}
                    onChange={(e) =>
                      setDraft({ ...draft, category: e.target.value as RoadTripCategory })
                    }
                    className="flex h-9 w-full rounded-md border border-input bg-background px-2.5 text-xs"
                  >
                    {ROAD_TRIP_CATEGORIES.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1 sm:col-span-2 lg:col-span-3">
                  <Label className="text-xs">Description</Label>
                  <Textarea
                    rows={2}
                    className="w-full text-xs"
                    value={draft.description}
                    onChange={(e) => setDraft({ ...draft, description: e.target.value })}
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Starting location</Label>
                  <Input
                    className="h-9 w-full text-xs"
                    value={draft.startingLocation}
                    onChange={(e) =>
                      setDraft({ ...draft, startingLocation: e.target.value })
                    }
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1">
                    <Label className="text-xs">Start Lat</Label>
                    <Input
                      className="h-9 w-full text-xs"
                      type="number"
                      step="any"
                      value={draft.startingLat}
                      onChange={(e) => setDraft({ ...draft, startingLat: e.target.value })}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Start Lng</Label>
                    <Input
                      className="h-9 w-full text-xs"
                      type="number"
                      step="any"
                      value={draft.startingLng}
                      onChange={(e) => setDraft({ ...draft, startingLng: e.target.value })}
                    />
                  </div>
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Destination</Label>
                  <Input
                    className="h-9 w-full text-xs"
                    value={draft.destination}
                    onChange={(e) => setDraft({ ...draft, destination: e.target.value })}
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1">
                    <Label className="text-xs">Dest Lat</Label>
                    <Input
                      className="h-9 w-full text-xs"
                      type="number"
                      step="any"
                      value={draft.latitude}
                      onChange={(e) => setDraft({ ...draft, latitude: e.target.value })}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Dest Lng</Label>
                    <Input
                      className="h-9 w-full text-xs"
                      type="number"
                      step="any"
                      value={draft.longitude}
                      onChange={(e) => setDraft({ ...draft, longitude: e.target.value })}
                    />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1">
                    <Label className="text-xs">Distance (km)</Label>
                    <Input
                      className="h-9 w-full text-xs"
                      type="number"
                      step="any"
                      value={draft.totalDistanceKm}
                      onChange={(e) =>
                        setDraft({ ...draft, totalDistanceKm: e.target.value })
                      }
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Time (min)</Label>
                    <Input
                      className="h-9 w-full text-xs"
                      type="number"
                      value={draft.estimatedDurationMinutes}
                      onChange={(e) =>
                        setDraft({ ...draft, estimatedDurationMinutes: e.target.value })
                      }
                    />
                  </div>
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Seats (optional)</Label>
                  <Input
                    className="h-9 w-full text-xs"
                    type="number"
                    min={0}
                    value={draft.seatAvailability}
                    onChange={(e) =>
                      setDraft({ ...draft, seatAvailability: e.target.value })
                    }
                  />
                </div>
                <div className="sm:col-span-2 lg:col-span-3">
                  <CoverImageUploadField
                    id="easy-trip-cover"
                    label="Cover image (upload or URL)"
                    value={draft.coverImage}
                    onChange={(val) => setDraft({ ...draft, coverImage: val })}
                    compact
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-4 text-xs">
                <label className="flex items-center gap-2">
                  <Switch
                    checked={draft.isSpecialTrip}
                    onCheckedChange={(v) => setDraft({ ...draft, isSpecialTrip: v })}
                  />
                  <span>Today&apos;s Special</span>
                </label>
                <label className="flex items-center gap-2">
                  <Switch
                    checked={draft.isActive}
                    onCheckedChange={(v) => setDraft({ ...draft, isActive: v })}
                  />
                  <span>Active</span>
                </label>
                <label className="flex items-center gap-2">
                  <Switch
                    checked={draft.evFriendly}
                    onCheckedChange={(v) => setDraft({ ...draft, evFriendly: v })}
                  />
                  <span>EV-Friendly</span>
                </label>
              </div>

              {/* Offer Details */}
              <div className="grid grid-cols-1 gap-2.5 rounded-xl border border-amber-200/80 bg-amber-50/40 p-3 sm:grid-cols-3">
                <div className="space-y-1">
                  <Label className="text-xs">Offer title (optional)</Label>
                  <Input
                    className="h-8 w-full bg-white text-xs"
                    placeholder="e.g. Weekend Early Bird"
                    value={draft.offerTitle}
                    onChange={(e) => setDraft({ ...draft, offerTitle: e.target.value })}
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Offer description</Label>
                  <Input
                    className="h-8 w-full bg-white text-xs"
                    placeholder="Only if a real offer applies"
                    value={draft.offerDescription}
                    onChange={(e) =>
                      setDraft({ ...draft, offerDescription: e.target.value })
                    }
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Discount %</Label>
                  <Input
                    className="h-8 w-full bg-white text-xs"
                    type="number"
                    min={0}
                    max={100}
                    placeholder="e.g. 15"
                    value={draft.discountPercentage}
                    onChange={(e) =>
                      setDraft({ ...draft, discountPercentage: e.target.value })
                    }
                  />
                </div>
              </div>

              {/* Intermediate Stops */}
              <div className="space-y-2 rounded-xl border border-border bg-background/60 p-3">
                <div className="flex items-center justify-between gap-2">
                  <Label className="text-xs font-semibold">
                    Intermediate stops ({draft.stops.length})
                  </Label>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-7 gap-1 text-xs"
                    onClick={() =>
                      setDraft({
                        ...draft,
                        stops: [
                          ...draft.stops,
                          {
                            stopName: "",
                            stopType: "attraction",
                            address: "",
                            latitude: "",
                            longitude: "",
                          },
                        ],
                      })
                    }
                  >
                    <Plus className="size-3" /> Add stop
                  </Button>
                </div>
                {draft.stops.map((s, idx) => (
                  <div
                    key={idx}
                    className="space-y-1.5 rounded-lg border border-border/70 bg-card p-2.5"
                  >
                    <div className="flex items-center justify-between text-[11px] font-semibold text-muted-foreground">
                      <span>Stop {idx + 1}</span>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="size-6 text-destructive"
                        onClick={() =>
                          setDraft({
                            ...draft,
                            stops: draft.stops.filter((_, i) => i !== idx),
                          })
                        }
                      >
                        <Trash2 className="size-3.5" />
                      </Button>
                    </div>
                    <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                      <Input
                        className="h-8 w-full text-xs"
                        placeholder="Stop name"
                        value={s.stopName}
                        onChange={(e) =>
                          setDraft({
                            ...draft,
                            stops: draft.stops.map((it, i) =>
                              i === idx ? { ...it, stopName: e.target.value } : it,
                            ),
                          })
                        }
                      />
                      <Input
                        className="h-8 w-full text-xs"
                        placeholder="Type (beach, temple...)"
                        value={s.stopType}
                        onChange={(e) =>
                          setDraft({
                            ...draft,
                            stops: draft.stops.map((it, i) =>
                              i === idx ? { ...it, stopType: e.target.value } : it,
                            ),
                          })
                        }
                      />
                      <Input
                        className="h-8 w-full text-xs sm:col-span-2"
                        placeholder="Address"
                        value={s.address}
                        onChange={(e) =>
                          setDraft({
                            ...draft,
                            stops: draft.stops.map((it, i) =>
                              i === idx ? { ...it, address: e.target.value } : it,
                            ),
                          })
                        }
                      />
                      <Input
                        className="h-8 w-full text-xs"
                        placeholder="Lat"
                        value={s.latitude}
                        onChange={(e) =>
                          setDraft({
                            ...draft,
                            stops: draft.stops.map((it, i) =>
                              i === idx ? { ...it, latitude: e.target.value } : it,
                            ),
                          })
                        }
                      />
                      <Input
                        className="h-8 w-full text-xs"
                        placeholder="Lng"
                        value={s.longitude}
                        onChange={(e) =>
                          setDraft({
                            ...draft,
                            stops: draft.stops.map((it, i) =>
                              i === idx ? { ...it, longitude: e.target.value } : it,
                            ),
                          })
                        }
                      />
                    </div>
                  </div>
                ))}
              </div>
            </>
          ) : (
            /* Step 2: Live Preview Before Publishing */
            <div className="space-y-3">
              <div className="overflow-hidden rounded-2xl border border-border bg-card shadow-sm">
                {draft.coverImage ? (
                  <img
                    src={draft.coverImage}
                    alt={draft.title || "Road trip cover"}
                    className="h-44 w-full object-cover"
                  />
                ) : null}
                <div className="bg-gradient-to-r from-orange-600 to-amber-600 px-4 py-4 text-white">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {draft.isSpecialTrip ? (
                      <Badge className="bg-white/20 text-[10px] text-white">
                        Today&apos;s Special
                      </Badge>
                    ) : null}
                    <Badge className="bg-white/20 text-[10px] text-white">
                      {getCategoryLabel(draft.category)}
                    </Badge>
                    {draft.evFriendly ? (
                      <Badge className="gap-0.5 bg-emerald-500 text-[10px] text-white">
                        <Zap className="size-3" /> EV-Friendly
                      </Badge>
                    ) : null}
                    <Badge className="bg-black/25 text-[10px] text-white">
                      Preview (Not Live Yet)
                    </Badge>
                  </div>
                  <h3 className="mt-2 text-base font-bold leading-tight sm:text-lg">
                    {draft.title || "Untitled Road Trip"}
                  </h3>
                  <p className="mt-1 text-xs text-amber-50">
                    {draft.startingLocation || "—"} → {draft.destination || "—"}
                  </p>
                </div>

                <div className="space-y-3 p-4">
                  <div className="flex flex-wrap gap-3 text-xs text-muted-foreground">
                    <span className="flex items-center gap-1 font-medium text-foreground">
                      <Route className="size-3.5 text-orange-600" />
                      {formatDistanceKm(Number(draft.totalDistanceKm) || 0)}
                    </span>
                    <span className="flex items-center gap-1 font-medium text-foreground">
                      <Clock className="size-3.5 text-orange-600" />
                      {formatDurationMinutes(Number(draft.estimatedDurationMinutes) || 0)}
                    </span>
                    <span className="flex items-center gap-1 font-medium text-foreground">
                      <MapPin className="size-3.5 text-orange-600" />
                      {validStops.length} stop{validStops.length === 1 ? "" : "s"}
                    </span>
                  </div>

                  {draft.description ? (
                    <p className="text-xs leading-relaxed text-muted-foreground">
                      {draft.description}
                    </p>
                  ) : null}

                  {draft.offerTitle.trim() ? (
                    <div className="flex items-center gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-950">
                      <Tag className="size-3.5 shrink-0 text-amber-700" />
                      <span>
                        <strong>{draft.offerTitle}</strong>
                        {draft.discountPercentage ? ` · ${draft.discountPercentage}% off` : ""}
                        {draft.offerDescription ? ` — ${draft.offerDescription}` : ""}
                      </span>
                    </div>
                  ) : null}

                  <div className="space-y-1.5">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                      Route Stops Preview
                    </p>
                    {validStops.length ? (
                      validStops.map((s, idx) => (
                        <div
                          key={idx}
                          className="rounded-lg border border-border/70 bg-background/60 px-3 py-2 text-xs"
                        >
                          <div className="font-semibold">
                            {idx + 1}. {s.stopName}{" "}
                            <span className="font-normal text-muted-foreground">
                              ({s.stopType})
                            </span>
                          </div>
                          {s.address ? (
                            <p className="text-[11px] text-muted-foreground">{s.address}</p>
                          ) : null}
                          <p className="text-[10px] text-muted-foreground">
                            {s.latitude}, {s.longitude}
                          </p>
                        </div>
                      ))
                    ) : (
                      <p className="text-xs text-muted-foreground">
                        No valid intermediate stops added yet.
                      </p>
                    )}
                  </div>
                </div>
              </div>

              {errorMsg ? (
                <p className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-xs font-medium text-destructive break-words">
                  {errorMsg}
                </p>
              ) : null}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border bg-background/80 px-3 py-2.5 sm:px-5">
          <Button type="button" variant="outline" size="sm" className="h-8 text-xs" onClick={onClose}>
            Cancel
          </Button>
          <div className="flex flex-wrap items-center gap-1.5">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-8 text-xs"
              onClick={() => {
                onApplyToForm(draft);
                onClose();
              }}
            >
              Load into Form
            </Button>
            {step === "edit" ? (
              <Button
                type="button"
                size="sm"
                className="h-8 gap-1 text-xs"
                onClick={() => setStep("preview")}
              >
                <Eye className="size-3.5" /> Preview
              </Button>
            ) : (
              <Button
                type="button"
                size="sm"
                disabled={publishing}
                className="h-8 gap-1 bg-orange-600 text-xs text-white hover:bg-orange-700"
                onClick={() => void handlePublish()}
              >
                {publishing ? (
                  <Loader2 className="size-3.5 animate-spin" />
                ) : (
                  <Plus className="size-3.5" />
                )}
                Publish to Live
              </Button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
