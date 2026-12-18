import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  CheckCircle2,
  ExternalLink,
  Loader2,
  MapPin,
  Pencil,
  Plus,
  RefreshCw,
  Save,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import {
  adminCreateSeasonalTour,
  adminDeleteSeasonalTour,
  adminListSeasonalTours,
  adminToggleSeasonalTour,
  adminUpdateSeasonalTour,
  type SeasonalTourRow,
} from "@/lib/seasonal-tours.functions";
import {
  SEASON_OPTIONS,
  TOUR_GROUP_OPTIONS,
  type TourGroupType,
  type TourItineraryDay,
  type TravelSeason,
} from "@/lib/seasonal-tours";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { AdminPlaceSearchPicker } from "@/components/AdminPlaceSearchPicker";

function getErrorMessage(err: unknown, fallback = "Something went wrong."): string {
  if (err instanceof Error && err.message) return err.message;
  if (err && typeof err === "object" && "message" in err && typeof (err as any).message === "string") {
    return (err as any).message;
  }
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

type StopDraft = {
  id?: string;
  name: string;
  address: string;
  lat: string;
  lng: string;
  primaryType: string;
};

type TourFormState = {
  title: string;
  season: TravelSeason;
  category: TourGroupType;
  region: string;
  destination_query: string;
  days: number;
  nights: number;
  price_inr: number;
  price_unit: string;
  unit_noun: string;
  default_qty: number;
  window_label: string;
  group_fit: string;
  ev_ready: boolean;
  parking_verified: boolean;
  hotel_included: boolean;
  is_active: boolean;
  sort_order: number;
  highlightsText: string;
  stops: StopDraft[];
  itinerary: TourItineraryDay[];
};

const EMPTY_STOP: StopDraft = {
  name: "",
  address: "",
  lat: "",
  lng: "",
  primaryType: "Tourist Attraction",
};

const EMPTY_FORM: TourFormState = {
  title: "",
  season: "winter",
  category: "family",
  region: "",
  destination_query: "",
  days: 3,
  nights: 2,
  price_inr: 12000,
  price_unit: "per person",
  unit_noun: "person",
  default_qty: 2,
  window_label: "Dec – Jan",
  group_fit: "2–6 Travelers",
  ev_ready: true,
  parking_verified: true,
  hotel_included: true,
  is_active: true,
  sort_order: 0,
  highlightsText: "",
  stops: [{ ...EMPTY_STOP }],
  itinerary: [{ day: "Day 1", title: "", desc: "" }],
};

export function AdminSeasonalToursPanel() {
  const queryClient = useQueryClient();
  const listFn = useServerFn(adminListSeasonalTours);
  const createFn = useServerFn(adminCreateSeasonalTour);
  const updateFn = useServerFn(adminUpdateSeasonalTour);
  const toggleFn = useServerFn(adminToggleSeasonalTour);
  const deleteFn = useServerFn(adminDeleteSeasonalTour);

  const [form, setForm] = useState<TourFormState>(EMPTY_FORM);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const toursQuery = useQuery({
    queryKey: ["admin", "seasonal-tours"],
    queryFn: async () => {
      const accessToken = await getAccessToken();
      return listFn({ data: { accessToken } });
    },
  });

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ["admin", "seasonal-tours"] });
    void queryClient.invalidateQueries({ queryKey: ["seasonal-tours", "public"] });
  };

  const resetForm = () => {
    setForm(EMPTY_FORM);
    setEditingId(null);
    setFormError(null);
  };

  const startEdit = (row: SeasonalTourRow) => {
    setEditingId(row.id);
    setStatusMessage(null);
    setFormError(null);
    setForm({
      title: row.title,
      season: row.season,
      category: row.category,
      region: row.region,
      destination_query: row.destination_query,
      days: row.days,
      nights: row.nights,
      price_inr: row.price_inr,
      price_unit: row.price_unit,
      unit_noun: row.unit_noun,
      default_qty: row.default_qty,
      window_label: row.window_label,
      group_fit: row.group_fit,
      ev_ready: row.ev_ready,
      parking_verified: row.parking_verified,
      hotel_included: row.hotel_included,
      is_active: row.is_active,
      sort_order: row.sort_order,
      highlightsText: (row.highlights ?? []).join("\n"),
      stops:
        row.stops && row.stops.length > 0
          ? row.stops.map((s) => ({
              id: s.id,
              name: s.name,
              address: s.address ?? "",
              lat: String(s.lat),
              lng: String(s.lng),
              primaryType: s.primaryType ?? "Tourist Attraction",
            }))
          : [{ ...EMPTY_STOP }],
      itinerary:
        row.itinerary && row.itinerary.length > 0
          ? row.itinerary
          : [{ day: "Day 1", title: "", desc: "" }],
    });
  };

  const saveMutation = useMutation({
    mutationFn: async () => {
      setFormError(null);
      setStatusMessage(null);
      const accessToken = await getAccessToken();

      const validStops = form.stops
        .filter((s) => s.name.trim() && s.lat.trim() && s.lng.trim())
        .map((s) => ({
          id: s.id,
          name: s.name.trim(),
          address: s.address.trim(),
          lat: Number(s.lat),
          lng: Number(s.lng),
          primaryType: s.primaryType.trim() || "Tourist Attraction",
          rating: 4.6,
        }));

      if (validStops.length === 0) {
        throw new Error("Please add at least one stop with Name, Latitude, and Longitude.");
      }

      const validItinerary = form.itinerary
        .filter((d) => d.day.trim() && d.title.trim())
        .map((d) => ({
          day: d.day.trim(),
          title: d.title.trim(),
          desc: d.desc.trim(),
        }));

      const highlights = form.highlightsText
        .split("\n")
        .map((line) => line.trim())
        .filter(Boolean);

      const payload = {
        accessToken,
        title: form.title.trim(),
        season: form.season,
        category: form.category,
        region: form.region.trim(),
        destination_query: form.destination_query.trim() || form.title.trim(),
        days: Number(form.days) || 1,
        nights: Number(form.nights) || 0,
        price_inr: Number(form.price_inr) || 0,
        price_unit: form.price_unit.trim() || "per person",
        unit_noun: form.unit_noun.trim() || "person",
        default_qty: Number(form.default_qty) || 1,
        window_label: form.window_label.trim() || "All season",
        group_fit: form.group_fit.trim() || "2–6 Travelers",
        ev_ready: form.ev_ready,
        parking_verified: form.parking_verified,
        hotel_included: form.hotel_included,
        is_active: form.is_active,
        sort_order: Number(form.sort_order) || 0,
        stops: validStops,
        highlights,
        itinerary: validItinerary,
        recommended_tour_categories: ["hill_stations", "famous"] as (
          | "hill_stations"
          | "famous"
        )[],
      };

      if (editingId) {
        return updateFn({ data: { ...payload, id: editingId } });
      }
      return createFn({ data: payload });
    },
    onSuccess: () => {
      setStatusMessage(
        editingId
          ? "Seasonal tour updated and published."
          : "Seasonal tour added! It now appears on the Seasonal Tours page.",
      );
      resetForm();
      invalidate();
    },
    onError: (err) => {
      setFormError(getErrorMessage(err, "Could not save seasonal tour."));
    },
  });

  const toggleMutation = useMutation({
    mutationFn: async (row: SeasonalTourRow) => {
      const accessToken = await getAccessToken();
      return toggleFn({
        data: { accessToken, id: row.id, is_active: !row.is_active },
      });
    },
    onSuccess: invalidate,
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      const accessToken = await getAccessToken();
      return deleteFn({ data: { accessToken, id } });
    },
    onSuccess: () => {
      if (editingId) resetForm();
      invalidate();
    },
  });

  const updateStop = (index: number, patch: Partial<StopDraft>) => {
    setForm((prev) => ({
      ...prev,
      stops: prev.stops.map((s, i) => (i === index ? { ...s, ...patch } : s)),
    }));
  };

  const updateDay = (index: number, patch: Partial<TourItineraryDay>) => {
    setForm((prev) => ({
      ...prev,
      itinerary: prev.itinerary.map((d, i) => (i === index ? { ...d, ...patch } : d)),
    }));
  };

  return (
    <div className="space-y-6">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          saveMutation.mutate();
        }}
        className="space-y-4 rounded-2xl border border-border bg-card p-4 sm:p-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="flex items-center gap-1.5 text-base font-semibold">
              <Sparkles className="size-4 text-primary" />
              {editingId ? "Edit seasonal tour plan" : "Add seasonal tour plan"}
            </h2>
            <p className="text-xs text-muted-foreground">
              Tours added here automatically appear for users on the Seasonal Tours page and open exclusively on godinexus.com or the Namma Spot app.
            </p>
          </div>
          {editingId ? (
            <Button type="button" variant="ghost" size="sm" onClick={resetForm}>
              <X className="size-4" /> Cancel edit
            </Button>
          ) : null}
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="st-title">Tour title</Label>
            <Input
              id="st-title"
              required
              placeholder="e.g. Hampi & Badami Heritage Escape"
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="st-region">Region / State</Label>
            <Input
              id="st-region"
              required
              placeholder="e.g. Karnataka"
              value={form.region}
              onChange={(e) => setForm({ ...form, region: e.target.value })}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="st-season">Season</Label>
            <select
              id="st-season"
              value={form.season}
              onChange={(e) => setForm({ ...form, season: e.target.value as TravelSeason })}
              className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm"
            >
              {SEASON_OPTIONS.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label} ({s.months})
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="st-category">Group type</Label>
            <select
              id="st-category"
              value={form.category}
              onChange={(e) => setForm({ ...form, category: e.target.value as TourGroupType })}
              className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm"
            >
              {TOUR_GROUP_OPTIONS.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.label}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="st-dest-query">Destination search query</Label>
            <Input
              id="st-dest-query"
              required
              placeholder="e.g. Hampi, Karnataka"
              value={form.destination_query}
              onChange={(e) => setForm({ ...form, destination_query: e.target.value })}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="st-days">Days</Label>
            <Input
              id="st-days"
              type="number"
              min={1}
              max={30}
              value={form.days}
              onChange={(e) => setForm({ ...form, days: Number(e.target.value) })}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="st-nights">Nights</Label>
            <Input
              id="st-nights"
              type="number"
              min={0}
              max={30}
              value={form.nights}
              onChange={(e) => setForm({ ...form, nights: Number(e.target.value) })}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="st-price">Price (INR)</Label>
            <Input
              id="st-price"
              type="number"
              min={0}
              value={form.price_inr}
              onChange={(e) => setForm({ ...form, price_inr: Number(e.target.value) })}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="st-price-unit">Price unit</Label>
            <Input
              id="st-price-unit"
              placeholder="per couple / per person"
              value={form.price_unit}
              onChange={(e) => setForm({ ...form, price_unit: e.target.value })}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="st-window">Travel window</Label>
            <Input
              id="st-window"
              placeholder="e.g. Dec 20 – Jan 18"
              value={form.window_label}
              onChange={(e) => setForm({ ...form, window_label: e.target.value })}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="st-group-fit">Group fit</Label>
            <Input
              id="st-group-fit"
              placeholder="e.g. 2 Adults (Private)"
              value={form.group_fit}
              onChange={(e) => setForm({ ...form, group_fit: e.target.value })}
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-5 pt-1 text-xs">
          <label className="flex items-center gap-2">
            <Switch
              checked={form.is_active}
              onCheckedChange={(v) => setForm({ ...form, is_active: v })}
            />
            <span>Visible to users</span>
          </label>
          <label className="flex items-center gap-2">
            <Switch
              checked={form.ev_ready}
              onCheckedChange={(v) => setForm({ ...form, ev_ready: v })}
            />
            <span>EV-friendly</span>
          </label>
          <label className="flex items-center gap-2">
            <Switch
              checked={form.parking_verified}
              onCheckedChange={(v) => setForm({ ...form, parking_verified: v })}
            />
            <span>Parking verified</span>
          </label>
          <label className="flex items-center gap-2">
            <Switch
              checked={form.hotel_included}
              onCheckedChange={(v) => setForm({ ...form, hotel_included: v })}
            />
            <span>Stay options</span>
          </label>
        </div>

        {/* Stops builder */}
        <div className="space-y-2 rounded-xl border border-border bg-background/60 p-3">
          <div className="flex items-center justify-between gap-2">
            <Label className="text-xs font-semibold">Route stops (search &amp; pick — last stop is destination)</Label>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-7 gap-1 text-xs"
              onClick={() => setForm({ ...form, stops: [...form.stops, { ...EMPTY_STOP }] })}
            >
              <Plus className="size-3" /> Manual stop
            </Button>
          </div>
          <AdminPlaceSearchPicker
            placeholder="Search a place to add as tour stop (e.g. Virupaksha Temple, Hampi)..."
            buttonLabel="Add Stop"
            onSelectPlace={(place) =>
              setForm((prev) => {
                const cleaned = prev.stops.filter(
                  (s) => s.name.trim() || s.lat.trim() || s.lng.trim(),
                );
                return {
                  ...prev,
                  stops: [
                    ...cleaned,
                    {
                      id: place.id,
                      name: place.name,
                      address: place.address || "",
                      lat: String(place.lat),
                      lng: String(place.lng),
                      primaryType: place.primaryType || "Tourist Attraction",
                    },
                  ],
                };
              })
            }
          />
          {form.stops.map((stop, idx) => (
            <div key={idx} className="grid gap-2 rounded-lg border border-border/70 bg-card p-2.5 sm:grid-cols-12">
              <Input
                placeholder="Place name"
                className="h-8 text-xs sm:col-span-3"
                value={stop.name}
                onChange={(e) => updateStop(idx, { name: e.target.value })}
              />
              <Input
                placeholder="Address / town"
                className="h-8 text-xs sm:col-span-3"
                value={stop.address}
                onChange={(e) => updateStop(idx, { address: e.target.value })}
              />
              <Input
                placeholder="Lat (e.g. 15.335)"
                type="number"
                step="any"
                className="h-8 text-xs sm:col-span-2"
                value={stop.lat}
                onChange={(e) => updateStop(idx, { lat: e.target.value })}
              />
              <Input
                placeholder="Lng (e.g. 76.46)"
                type="number"
                step="any"
                className="h-8 text-xs sm:col-span-2"
                value={stop.lng}
                onChange={(e) => updateStop(idx, { lng: e.target.value })}
              />
              <div className="flex items-center gap-1 sm:col-span-2">
                <Input
                  placeholder="Type"
                  className="h-8 text-xs"
                  value={stop.primaryType}
                  onChange={(e) => updateStop(idx, { primaryType: e.target.value })}
                />
                {form.stops.length > 1 ? (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="size-8 shrink-0 text-destructive"
                    onClick={() =>
                      setForm({
                        ...form,
                        stops: form.stops.filter((_, i) => i !== idx),
                      })
                    }
                  >
                    <Trash2 className="size-3.5" />
                  </Button>
                ) : null}
              </div>
            </div>
          ))}
        </div>

        {/* Itinerary builder */}
        <div className="space-y-2 rounded-xl border border-border bg-background/60 p-3">
          <div className="flex items-center justify-between gap-2">
            <Label className="text-xs font-semibold">Day-by-day itinerary</Label>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-7 gap-1 text-xs"
              onClick={() =>
                setForm({
                  ...form,
                  itinerary: [
                    ...form.itinerary,
                    { day: `Day ${form.itinerary.length + 1}`, title: "", desc: "" },
                  ],
                })
              }
            >
              <Plus className="size-3" /> Add day
            </Button>
          </div>
          {form.itinerary.map((step, idx) => (
            <div key={idx} className="grid gap-2 rounded-lg border border-border/70 bg-card p-2.5 sm:grid-cols-12">
              <Input
                placeholder="Day 1"
                className="h-8 text-xs sm:col-span-2"
                value={step.day}
                onChange={(e) => updateDay(idx, { day: e.target.value })}
              />
              <Input
                placeholder="Title"
                className="h-8 text-xs sm:col-span-4"
                value={step.title}
                onChange={(e) => updateDay(idx, { title: e.target.value })}
              />
              <Input
                placeholder="Description"
                className="h-8 text-xs sm:col-span-5"
                value={step.desc}
                onChange={(e) => updateDay(idx, { desc: e.target.value })}
              />
              <div className="flex justify-end sm:col-span-1">
                {form.itinerary.length > 1 ? (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="size-8 text-destructive"
                    onClick={() =>
                      setForm({
                        ...form,
                        itinerary: form.itinerary.filter((_, i) => i !== idx),
                      })
                    }
                  >
                    <Trash2 className="size-3.5" />
                  </Button>
                ) : null}
              </div>
            </div>
          ))}
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="st-highlights">Highlights (one per line)</Label>
          <Textarea
            id="st-highlights"
            rows={3}
            placeholder={"Sunrise viewpoint\nHeritage temple walk\nEV charging hubs mapped"}
            value={form.highlightsText}
            onChange={(e) => setForm({ ...form, highlightsText: e.target.value })}
          />
        </div>

        {formError ? <p className="text-xs font-medium text-destructive">{formError}</p> : null}
        {statusMessage ? (
          <p className="flex items-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400">
            <CheckCircle2 className="size-3.5" />
            {statusMessage}
          </p>
        ) : null}

        <div className="flex items-center gap-2">
          <Button type="submit" size="sm" disabled={saveMutation.isPending}>
            {saveMutation.isPending ? (
              <Loader2 className="size-4 animate-spin" />
            ) : editingId ? (
              <Save className="size-4" />
            ) : (
              <Plus className="size-4" />
            )}
            {editingId ? "Save changes" : "Add seasonal tour"}
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => toursQuery.refetch()}
            disabled={toursQuery.isFetching}
          >
            <RefreshCw className={`size-3.5 ${toursQuery.isFetching ? "animate-spin" : ""}`} />
            Refresh
          </Button>
        </div>
      </form>

      <div className="space-y-2">
        <h3 className="text-sm font-semibold">Admin-added seasonal tours</h3>
        {toursQuery.isLoading ? (
          <p className="text-sm text-muted-foreground">Loading seasonal tours…</p>
        ) : toursQuery.isError ? (
          <p className="rounded-xl border border-destructive/30 bg-destructive/5 p-3 text-xs text-destructive">
            {getErrorMessage(
              toursQuery.error,
              "Run drizzle/migrations/0014_seasonal_tours.sql in Supabase SQL Editor first.",
            )}
          </p>
        ) : !toursQuery.data?.length ? (
          <p className="rounded-xl border border-border bg-card p-4 text-xs text-muted-foreground">
            No custom seasonal tours added yet. Use the form above to publish a new tour to the Seasonal Tours page.
          </p>
        ) : (
          toursQuery.data.map((row) => (
            <div
              key={row.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card p-3.5"
            >
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="truncate text-sm font-semibold">{row.title}</span>
                  <Badge variant="secondary" className="text-[10px] capitalize">
                    {row.season}
                  </Badge>
                  <Badge variant="outline" className="text-[10px] capitalize">
                    {row.category}
                  </Badge>
                  {!row.is_active ? (
                    <Badge variant="destructive" className="text-[10px]">
                      Hidden
                    </Badge>
                  ) : null}
                </div>
                <p className="flex items-center gap-1 text-xs text-muted-foreground">
                  <MapPin className="size-3 text-primary" />
                  {row.region} · {row.days}D/{row.nights}N · ₹{row.price_inr.toLocaleString("en-IN")} {row.price_unit} · {row.stops?.length ?? 0} stops
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Switch
                  checked={row.is_active}
                  onCheckedChange={() => toggleMutation.mutate(row)}
                  aria-label="Toggle visibility"
                />
                <Button asChild variant="outline" size="sm" className="h-8 gap-1 text-xs">
                  <a href={`/seasonal-tour/${row.id}`} target="_blank" rel="noreferrer">
                    <ExternalLink className="size-3.5" /> View
                  </a>
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-8 gap-1 text-xs"
                  onClick={() => startEdit(row)}
                >
                  <Pencil className="size-3.5" /> Edit
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="size-8 text-destructive"
                  disabled={deleteMutation.isPending}
                  onClick={() => deleteMutation.mutate(row.id)}
                  aria-label="Delete tour"
                >
                  <Trash2 className="size-4" />
                </Button>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
