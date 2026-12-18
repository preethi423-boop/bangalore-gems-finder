import React, { useMemo, useState } from "react";
import { formatRoadTripsError, type SupabaseLikeError } from "../../lib/road-trips-error";

export type IntermediateStop = {
  name: string;
  type: string;
  address: string;
  lat: string;
  lng: string;
};

export type EasyRoadTripDraft = {
  title: string;
  origin: string;
  destination: string;
  highway: string;
  days: number;
  distanceKm: number | "";
  driveTime: string;
  offerTitle: string;
  offerDescription: string;
  discountPercent: number | "";
  notes: string;
  categories: string[];
  stops: IntermediateStop[];
  options: {
    bestRoute: boolean;
    parking: boolean;
    evRoute: boolean;
    hotels: boolean;
  };
};

const PRESETS: Record<string, EasyRoadTripDraft> = {
  coorg: {
    title: "Coorg Coffee & Waterfalls Escape",
    origin: "Bengaluru",
    destination: "Coorg (Madikeri)",
    highway: "NH 275 via Mysuru & Hunsur",
    days: 3,
    distanceKm: 255,
    driveTime: "5–6 hrs",
    offerTitle: "Weekend Early Bird",
    offerDescription: "Only if a real offer applies",
    discountPercent: 15,
    notes: "Break at Kushalnagar before the Madikeri climb. Wet ghat roads during monsoon.",
    categories: ["hill station", "waterfall", "coffee estate"],
    stops: [
      { name: "Abbey Falls", type: "waterfall", address: "Abbey Falls Rd, Madikeri, Karnataka", lat: "12.4584", lng: "75.7166" },
      { name: "Raja's Seat", type: "attraction", address: "Stuart Hill, Madikeri, Karnataka", lat: "12.4148", lng: "75.7380" },
      { name: "Dubare Elephant Camp", type: "attraction", address: "Kushalnagar, Kodagu, Karnataka", lat: "12.3712", lng: "75.9022" },
    ],
    options: { bestRoute: true, parking: true, evRoute: true, hotels: true },
  },
  chikmagalur: {
    title: "Chikmagalur Heritage & Coffee Run",
    origin: "Bengaluru",
    destination: "Chikmagalur",
    highway: "NH 75 via Hassan & Belur",
    days: 3,
    distanceKm: 250,
    driveTime: "4.5–5.5 hrs",
    offerTitle: "",
    offerDescription: "",
    discountPercent: "",
    notes: "Fastest corridor via NH 75. Add Belur Temple & Yagachi Dam along the way.",
    categories: ["hill station", "temple", "heritage"],
    stops: [
      { name: "Yagachi Dam", type: "attraction", address: "Belur Taluk, Hassan, Karnataka", lat: "13.1539", lng: "75.8758" },
      { name: "Chennakeshava Temple", type: "temple", address: "Belur, Hassan, Karnataka", lat: "13.1623", lng: "75.8609" },
    ],
    options: { bestRoute: true, parking: true, evRoute: true, hotels: true },
  },
  nandi: {
    title: "Nandi Hills Quick Sunrise Trip",
    origin: "Bengaluru",
    destination: "Nandi Hills",
    highway: "NH 44 (Airport Road)",
    days: 1,
    distanceKm: 55,
    driveTime: "~2 hrs",
    offerTitle: "",
    offerDescription: "",
    discountPercent: "",
    notes: "Leave early before 4:30 AM for sunrise parking.",
    categories: ["hill station", "temple"],
    stops: [
      { name: "Nandi Hills Viewpoint", type: "hill station", address: "Nandi Hills, Chikkaballapur, Karnataka", lat: "13.3702", lng: "77.6835" },
      { name: "Bhoga Nandeeshwara Temple", type: "temple", address: "Nandi Village, Chikkaballapur, Karnataka", lat: "13.3812", lng: "77.6987" },
    ],
    options: { bestRoute: true, parking: true, evRoute: false, hotels: false },
  },
};

type Props = {
  onPublish: (draft: EasyRoadTripDraft) => Promise<{ error?: SupabaseLikeError | null }>;
  onRefresh?: () => Promise<void> | void;
};

export function EasyTripCreator({ onPublish, onRefresh }: Props) {
  const [draft, setDraft] = useState<EasyRoadTripDraft>(structuredClone(PRESETS.coorg));
  const [autoSnapshot, setAutoSnapshot] = useState<EasyRoadTripDraft>(structuredClone(PRESETS.coorg));
  const [prompt, setPrompt] = useState("");
  const [reviewMode, setReviewMode] = useState(false);
  const [stopQuery, setStopQuery] = useState("");
  const [publishing, setPublishing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const editedCount = useMemo(() => {
    const keys: (keyof EasyRoadTripDraft)[] = [
      "title", "origin", "destination", "highway", "days", "distanceKm",
      "driveTime", "offerTitle", "offerDescription", "discountPercent", "notes",
    ];
    return keys.filter((k) => String(draft[k]) !== String(autoSnapshot[k])).length;
  }, [draft, autoSnapshot]);

  const applyPreset = (key: keyof typeof PRESETS) => {
    const next = structuredClone(PRESETS[key]);
    setDraft(next);
    setAutoSnapshot(structuredClone(next));
    setErrorMsg(null);
    setSuccessMsg(`Auto-filled from "${next.title}"`);
  };

  const handleAutoFillFromPrompt = () => {
    const q = prompt.trim().toLowerCase();
    if (!q) return;
    let base = structuredClone(PRESETS.coorg);
    if (q.includes("chikmagalur") || q.includes("belur")) base = structuredClone(PRESETS.chikmagalur);
    else if (q.includes("nandi")) base = structuredClone(PRESETS.nandi);

    const pct = q.match(/(\d+)\s*%/);
    if (pct) {
      base.discountPercent = Number(pct[1]);
      base.offerTitle = base.offerTitle || "Weekend Early Bird";
    }
    if (q.includes("ev")) base.options.evRoute = true;

    setDraft(base);
    setAutoSnapshot(structuredClone(base));
    setErrorMsg(null);
    setSuccessMsg("Auto-filled all fields from your quick note.");
  };

  const addManualStop = (name = "") => {
    setDraft((prev) => ({
      ...prev,
      stops: [...prev.stops, { name, type: "attraction", address: name ? `${name}, Karnataka` : "", lat: "", lng: "" }],
    }));
  };

  const updateStop = (index: number, field: keyof IntermediateStop, value: string) => {
    setDraft((prev) => {
      const stops = [...prev.stops];
      stops[index] = { ...stops[index], [field]: value };
      return { ...prev, stops };
    });
  };

  const removeStop = (index: number) => {
    setDraft((prev) => ({ ...prev, stops: prev.stops.filter((_, i) => i !== index) }));
  };

  const handlePublish = async () => {
    setPublishing(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const res = await onPublish(draft);
      if (res?.error) {
        setErrorMsg(formatRoadTripsError(res.error));
      } else {
        setSuccessMsg("Road trip published successfully.");
        setReviewMode(false);
      }
    } catch (err) {
      setErrorMsg(formatRoadTripsError(err as SupabaseLikeError));
    } finally {
      setPublishing(false);
    }
  };

  const isEdited = (k: keyof EasyRoadTripDraft) => String(draft[k]) !== String(autoSnapshot[k]);

  return (
    <div className="space-y-4 rounded-2xl border border-stone-200 bg-white p-4 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-base font-bold text-stone-900">Easy Trip Creator (Auto-Fill)</h3>
          <p className="text-xs text-stone-500">Pick a preset or paste a note, then use 1-Click Review to tweak before publishing.</p>
        </div>
        <button
          type="button"
          onClick={() => setReviewMode((v) => !v)}
          className="rounded-xl border border-amber-800 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-900 hover:bg-amber-100"
        >
          {reviewMode ? "← Back to Edit" : `1-Click Review${editedCount ? ` (${editedCount} edited)` : ""}`}
        </button>
      </div>

      {/* Presets & Prompt Auto-Fill */}
      {!reviewMode && (
        <div className="space-y-2 rounded-xl bg-stone-50 p-3">
          <div className="flex flex-wrap gap-2">
            {(Object.keys(PRESETS) as (keyof typeof PRESETS)[]).map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => applyPreset(k)}
                className="rounded-full border border-stone-200 bg-white px-3 py-1 text-xs font-semibold text-stone-700 hover:border-amber-700"
              >
                {PRESETS[k].title}
              </button>
            ))}
          </div>
          <div className="flex gap-2">
            <input
              type="text"
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="e.g. 2-night Coorg trip with 15% offer and EV charging"
              className="flex-1 rounded-lg border border-stone-300 bg-white px-3 py-2 text-xs"
            />
            <button
              type="button"
              onClick={handleAutoFillFromPrompt}
              className="rounded-lg bg-amber-800 px-3 py-2 text-xs font-semibold text-white hover:bg-amber-900"
            >
              Auto-Fill All
            </button>
          </div>
        </div>
      )}

      {/* Review Mode Diff View */}
      {reviewMode ? (
        <div className="space-y-2 rounded-xl border border-amber-200 bg-amber-50/40 p-3">
          <div className="flex items-center justify-between text-xs">
            <span className="font-bold text-stone-900">1-Click Field Check (edit any field inline)</span>
            <button
              type="button"
              onClick={() => setDraft(structuredClone(autoSnapshot))}
              className="font-semibold text-amber-800 underline"
            >
              Reset edits
            </button>
          </div>
          {([
            ["title", "Trip Title"],
            ["origin", "Start Point"],
            ["destination", "Destination"],
            ["highway", "Highway"],
            ["offerTitle", "Offer title"],
            ["offerDescription", "Offer description"],
            ["discountPercent", "Discount %"],
          ] as [keyof EasyRoadTripDraft, string][]).map(([key, label]) => (
            <div key={key} className="flex items-center gap-2 text-xs">
              <span className="w-28 shrink-0 font-semibold text-stone-600">{label}</span>
              <span className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${isEdited(key) ? "bg-amber-100 text-amber-800" : "bg-emerald-100 text-emerald-800"}`}>
                {isEdited(key) ? "Edited" : "Auto"}
              </span>
              <input
                type="text"
                value={String(draft[key] ?? "")}
                onChange={(e) => setDraft((prev) => ({ ...prev, [key]: e.target.value }))}
                className="flex-1 rounded-lg border border-stone-200 bg-white px-2.5 py-1 text-xs"
              />
            </div>
          ))}
        </div>
      ) : (
        <>
          {/* Offer Section */}
          <div className="space-y-2 rounded-xl border border-yellow-300 bg-yellow-50/40 p-3">
            <label className="block text-xs font-semibold text-stone-700">Offer title (optional)</label>
            <input
              type="text"
              value={draft.offerTitle}
              onChange={(e) => setDraft({ ...draft, offerTitle: e.target.value })}
              placeholder="e.g. Weekend Early Bird"
              className="w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm"
            />
            <label className="block text-xs font-semibold text-stone-700">Offer description</label>
            <input
              type="text"
              value={draft.offerDescription}
              onChange={(e) => setDraft({ ...draft, offerDescription: e.target.value })}
              placeholder="Only if a real offer applies"
              className="w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm"
            />
            <label className="block text-xs font-semibold text-stone-700">Discount %</label>
            <input
              type="number"
              value={draft.discountPercent}
              onChange={(e) => setDraft({ ...draft, discountPercent: e.target.value === "" ? "" : Number(e.target.value) })}
              placeholder="e.g. 15"
              className="w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm"
            />
          </div>

          {/* Intermediate Stops Section */}
          <div className="space-y-2 rounded-xl border border-stone-200 bg-stone-50/60 p-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-stone-900">Intermediate stops (search to add)</span>
              <button
                type="button"
                onClick={() => addManualStop("")}
                className="rounded-lg border border-stone-300 bg-white px-2.5 py-1 text-xs font-semibold text-stone-800"
              >
                + Manual stop
              </button>
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                value={stopQuery}
                onChange={(e) => setStopQuery(e.target.value)}
                placeholder="Search a stop to add to route"
                className="flex-1 rounded-lg border border-stone-300 bg-white px-3 py-2 text-xs"
              />
              <button
                type="button"
                onClick={() => {
                  if (!stopQuery.trim()) return;
                  addManualStop(stopQuery.trim());
                  setStopQuery("");
                }}
                className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-900"
              >
                Search
              </button>
            </div>

            {draft.stops.map((s, i) => (
              <div key={i} className="space-y-1.5 rounded-lg border border-stone-200 bg-white p-2.5">
                <div className="flex justify-between text-[11px] font-semibold text-stone-600">
                  <span>Stop {i + 1}</span>
                  <button type="button" onClick={() => removeStop(i)} className="text-rose-600">Remove</button>
                </div>
                <input type="text" value={s.name} onChange={(e) => updateStop(i, "name", e.target.value)} placeholder="Stop name" className="w-full rounded border border-stone-300 px-2.5 py-1.5 text-xs" />
                <input type="text" value={s.type} onChange={(e) => updateStop(i, "type", e.target.value)} placeholder="attraction" className="w-full rounded border border-stone-300 px-2.5 py-1.5 text-xs" />
                <input type="text" value={s.address} onChange={(e) => updateStop(i, "address", e.target.value)} placeholder="Address" className="w-full rounded border border-stone-300 px-2.5 py-1.5 text-xs" />
                <div className="grid grid-cols-2 gap-2">
                  <input type="text" value={s.lat} onChange={(e) => updateStop(i, "lat", e.target.value)} placeholder="Lat" className="rounded border border-stone-300 px-2.5 py-1.5 text-xs" />
                  <input type="text" value={s.lng} onChange={(e) => updateStop(i, "lng", e.target.value)} placeholder="Lng" className="rounded border border-stone-300 px-2.5 py-1.5 text-xs" />
                </div>
              </div>
            ))}
          </div>
        </>
      )}

      {errorMsg && <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">{errorMsg}</div>}
      {successMsg && <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-700">{successMsg}</div>}

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          disabled={publishing}
          onClick={handlePublish}
          className="rounded-xl bg-amber-800 px-4 py-2 text-xs font-bold text-white hover:bg-amber-900 disabled:opacity-60"
        >
          {publishing ? "Publishing..." : "+ Publish road trip"}
        </button>
        {onRefresh && (
          <button
            type="button"
            onClick={() => onRefresh()}
            className="rounded-xl border border-stone-300 bg-white px-4 py-2 text-xs font-semibold text-stone-700 hover:bg-stone-50"
          >
            Refresh
          </button>
        )}
      </div>
    </div>
  );
}
