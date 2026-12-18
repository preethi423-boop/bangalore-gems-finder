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
import {
  ROAD_TRIP_CATEGORIES,
  formatDistanceKm,
  formatDurationMinutes,
  getCategoryLabel,
  type RoadTripCategory,
} from "@/lib/road-trips";
import { formatRoadTripsError } from "@/lib/road-trips-error";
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
    label: "Chikmagalur Hills & Belur",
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
    label: "Mysuru Royal Getaway",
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
    label: "Nandi Hills Sunrise",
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
  const [draft, setDraft] = useState<EasyTripFormState>(() => cloneDraft(PRESETS[0].data));
  const [autoSnapshot, setAutoSnapshot] = useState<EasyTripFormState>(() =>
    cloneDraft(PRESETS[0].data),
  );
  const [quickNote, setQuickNote] = useState("");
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
    setInfoMsg(`Auto-filled all fields from "${label}". Review in Preview before publishing.`);
  };

  const handleAutoFillNote = () => {
    const q = quickNote.trim().toLowerCase();
    if (!q) {
      setInfoMsg("Type a short trip note (e.g. 'Coorg special 15% EV') or pick a template.");
      return;
    }
    let matched = PRESETS[0];
    if (q.includes("chikmagalur") || q.includes("belur")) matched = PRESETS[1];
    else if (q.includes("mysur") || q.includes("mysore") || q.includes("palace"))
      matched = PRESETS[2];
    else if (q.includes("nandi")) matched = PRESETS[3];

    const next = cloneDraft(matched.data);
    if (q.includes("special") || q.includes("today")) {
      next.isSpecialTrip = true;
      next.category = "today_special";
    }
    if (q.includes("ev")) next.evFriendly = true;
    const pct = q.match(/(\d+)\s*%/);
    if (pct) {
      next.discountPercentage = pct[1];
      next.offerTitle = next.offerTitle || "Weekend Early Bird";
      next.offerDescription = next.offerDescription || "Only if a real offer applies";
    }

    setDraft(next);
    setAutoSnapshot(cloneDraft(next));
    setErrorMsg(null);
    setInfoMsg(`Auto-filled all fields for ${next.destination}. Click Preview to review.`);
  };

  const handlePublish = async () => {
    if (!draft.title.trim() || !draft.startingLocation.trim() || !draft.destination.trim()) {
      setErrorMsg("Title, starting location, and destination are required.");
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
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 backdrop-blur-sm sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-labelledby="easy-trip-modal-heading"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-2xl">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-border bg-amber-50/60 px-4 py-3 sm:px-5">
          <div>
            <h2
              id="easy-trip-modal-heading"
              className="flex items-center gap-1.5 text-base font-bold text-foreground"
            >
              <Sparkles className="size-4 text-orange-600" />
              Easy Trip Creator
            </h2>
            <p className="text-xs text-muted-foreground">
              Auto-fill every Road Trip field, review the full live preview, then publish or load into the editor.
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
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-background/60 px-4 py-2 sm:px-5">
          <div className="flex items-center gap-1.5">
            <Button
              type="button"
              size="sm"
              variant={step === "edit" ? "default" : "outline"}
              className="h-8 gap-1 text-xs"
              onClick={() => setStep("edit")}
            >
              <Pencil className="size-3.5" /> 1. Auto-Fill &amp; Edit
            </Button>
            <Button
              type="button"
              size="sm"
              variant={step === "preview" ? "default" : "outline"}
              className="h-8 gap-1 text-xs"
              onClick={() => setStep("preview")}
            >
              <Eye className="size-3.5" /> 2. Preview Before Live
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
        <div className="flex-1 space-y-4 overflow-y-auto p-4 sm:p-5">
          {step === "edit" ? (
            <>
              {/* Templates + Quick note auto-fill */}
              <div className="space-y-2.5 rounded-xl border border-amber-200/80 bg-amber-50/40 p-3">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                  1-Click Auto-Fill Templates
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {PRESETS.map((p) => (
                    <Button
                      key={p.id}
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-7 bg-white text-xs"
                      onClick={() => applyPreset(p.data, p.label)}
                    >
                      {p.label}
                    </Button>
                  ))}
                </div>
                <div className="flex gap-2">
                  <Input
                    value={quickNote}
                    onChange={(e) => setQuickNote(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        handleAutoFillNote();
                      }
                    }}
                    placeholder="e.g. Coorg special trip 15% early bird EV"
                    className="h-8 bg-white text-xs"
                  />
                  <Button
                    type="button"
                    size="sm"
                    className="h-8 shrink-0 gap-1 text-xs"
                    onClick={handleAutoFillNote}
                  >
                    <Sparkles className="size-3.5" /> Auto-Fill
                  </Button>
                </div>
              </div>

              {infoMsg ? (
                <p className="flex items-center gap-1.5 text-xs font-medium text-emerald-700">
                  <CheckCircle2 className="size-3.5" /> {infoMsg}
                </p>
              ) : null}

              {/* Core Fields */}
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                <div className="space-y-1 sm:col-span-2">
                  <Label className="text-xs">Trip title</Label>
                  <Input
                    className="h-8 text-xs"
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
                    className="flex h-8 w-full rounded-md border border-input bg-background px-2.5 text-xs"
                  >
                    {ROAD_TRIP_CATEGORIES.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1 sm:col-span-3">
                  <Label className="text-xs">Description</Label>
                  <Textarea
                    rows={2}
                    className="text-xs"
                    value={draft.description}
                    onChange={(e) => setDraft({ ...draft, description: e.target.value })}
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Starting location</Label>
                  <Input
                    className="h-8 text-xs"
                    value={draft.startingLocation}
                    onChange={(e) =>
                      setDraft({ ...draft, startingLocation: e.target.value })
                    }
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Start Lat</Label>
                  <Input
                    className="h-8 text-xs"
                    type="number"
                    step="any"
                    value={draft.startingLat}
                    onChange={(e) => setDraft({ ...draft, startingLat: e.target.value })}
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Start Lng</Label>
                  <Input
                    className="h-8 text-xs"
                    type="number"
                    step="any"
                    value={draft.startingLng}
                    onChange={(e) => setDraft({ ...draft, startingLng: e.target.value })}
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Destination</Label>
                  <Input
                    className="h-8 text-xs"
                    value={draft.destination}
                    onChange={(e) => setDraft({ ...draft, destination: e.target.value })}
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Dest Lat</Label>
                  <Input
                    className="h-8 text-xs"
                    type="number"
                    step="any"
                    value={draft.latitude}
                    onChange={(e) => setDraft({ ...draft, latitude: e.target.value })}
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Dest Lng</Label>
                  <Input
                    className="h-8 text-xs"
                    type="number"
                    step="any"
                    value={draft.longitude}
                    onChange={(e) => setDraft({ ...draft, longitude: e.target.value })}
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Distance (km)</Label>
                  <Input
                    className="h-8 text-xs"
                    type="number"
                    step="any"
                    value={draft.totalDistanceKm}
                    onChange={(e) =>
                      setDraft({ ...draft, totalDistanceKm: e.target.value })
                    }
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Drive time (minutes)</Label>
                  <Input
                    className="h-8 text-xs"
                    type="number"
                    value={draft.estimatedDurationMinutes}
                    onChange={(e) =>
                      setDraft({ ...draft, estimatedDurationMinutes: e.target.value })
                    }
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Seat availability (optional)</Label>
                  <Input
                    className="h-8 text-xs"
                    type="number"
                    min={0}
                    value={draft.seatAvailability}
                    onChange={(e) =>
                      setDraft({ ...draft, seatAvailability: e.target.value })
                    }
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-5 text-xs">
                <label className="flex items-center gap-2">
                  <Switch
                    checked={draft.isSpecialTrip}
                    onCheckedChange={(v) => setDraft({ ...draft, isSpecialTrip: v })}
                  />
                  <span>Today&apos;s Special Trip</span>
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
              <div className="grid gap-2.5 rounded-xl border border-amber-200/80 bg-amber-50/40 p-3 sm:grid-cols-3">
                <div className="space-y-1">
                  <Label className="text-xs">Offer title (optional)</Label>
                  <Input
                    className="h-8 bg-white text-xs"
                    placeholder="e.g. Weekend Early Bird"
                    value={draft.offerTitle}
                    onChange={(e) => setDraft({ ...draft, offerTitle: e.target.value })}
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">Offer description</Label>
                  <Input
                    className="h-8 bg-white text-xs"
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
                    className="h-8 bg-white text-xs"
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
                    className="grid gap-1.5 rounded-lg border border-border/70 bg-card p-2 sm:grid-cols-12"
                  >
                    <Input
                      className="h-7 text-xs sm:col-span-3"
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
                      className="h-7 text-xs sm:col-span-2"
                      placeholder="Type"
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
                      className="h-7 text-xs sm:col-span-3"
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
                      className="h-7 text-xs sm:col-span-2"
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
                    <div className="flex items-center gap-1 sm:col-span-2">
                      <Input
                        className="h-7 text-xs"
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
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="size-7 shrink-0 text-destructive"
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
                  </div>
                ))}
              </div>
            </>
          ) : (
            /* Step 2: Live Preview Before Publishing */
            <div className="space-y-4">
              <div className="overflow-hidden rounded-2xl border border-border bg-card shadow-sm">
                <div className="bg-gradient-to-r from-orange-600 to-amber-600 px-5 py-4 text-white">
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
                    <Badge className="ml-auto bg-black/25 text-[10px] text-white">
                      Preview (Not Live Yet)
                    </Badge>
                  </div>
                  <h3 className="mt-2 text-lg font-bold leading-tight">
                    {draft.title || "Untitled Road Trip"}
                  </h3>
                  <p className="mt-1 text-xs text-amber-50">
                    {draft.startingLocation} → {draft.destination}
                  </p>
                </div>

                <div className="space-y-3 p-4">
                  <div className="flex flex-wrap gap-4 text-xs text-muted-foreground">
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
                      {validStops.length} intermediate stop{validStops.length === 1 ? "" : "s"}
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
                          className="flex items-center justify-between gap-2 rounded-lg border border-border/70 bg-background/60 px-3 py-2 text-xs"
                        >
                          <div>
                            <span className="font-semibold">
                              {idx + 1}. {s.stopName}
                            </span>{" "}
                            <span className="text-muted-foreground">({s.stopType})</span>
                            {s.address ? (
                              <p className="text-[11px] text-muted-foreground">{s.address}</p>
                            ) : null}
                          </div>
                          <span className="shrink-0 text-[10px] text-muted-foreground">
                            {s.latitude}, {s.longitude}
                          </span>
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
            </div>
          )}

          {errorMsg ? (
            <p className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-xs font-medium text-destructive">
              {errorMsg}
            </p>
          ) : null}
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border bg-background/80 px-4 py-3 sm:px-5">
          <Button type="button" variant="outline" size="sm" onClick={onClose}>
            Cancel
          </Button>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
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
                className="gap-1"
                onClick={() => setStep("preview")}
              >
                <Eye className="size-3.5" /> Preview Before Live
              </Button>
            ) : (
              <Button
                type="button"
                size="sm"
                disabled={publishing}
                className="gap-1 bg-orange-600 text-white hover:bg-orange-700"
                onClick={handlePublish}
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
