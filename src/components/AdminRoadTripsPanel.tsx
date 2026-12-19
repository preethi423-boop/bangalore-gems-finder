import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  BarChart3,
  Car,
  CheckCircle2,
  ExternalLink,
  Eye,
  EyeOff,
  Power,
  FileCode2,
  Loader2,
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
  ROAD_TRIP_CATEGORIES,
  formatDistanceKm,
  formatDurationMinutes,
  getCategoryLabel,
  type RoadTrip,
  type RoadTripCategory,
} from "@/lib/road-trips";
import {
  adminCreateRoadTrip,
  adminDeleteRoadTrip,
  adminGetRoadTripAnalytics,
  adminListRoadTrips,
  adminSetRoadTripsFeatureStatus,
  adminToggleRoadTrip,
  adminUpdateRoadTrip,
  getRoadTripsFeatureStatus,
} from "@/lib/road-trips.functions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { AdminPlaceSearchPicker } from "@/components/AdminPlaceSearchPicker";
import { CoverImageUploadField } from "@/components/admin/CoverImageUploadField";
import {
  HtmlGuideUploadModal,
  type HtmlGuidePublishPayload,
} from "@/components/admin/HtmlGuideUploadModal";
import {
  EasyTripCreatorModal,
  type EasyTripFormState,
} from "@/components/admin/EasyTripCreatorModal";
import { formatRoadTripsError } from "@/lib/road-trips-error";

async function getAccessToken(): Promise<string> {
  const {
    data: { session },
  } = await supabase.auth.getSession();
  if (!session?.access_token) throw new Error("Admin session not found.");
  return session.access_token;
}

type StopDraft = {
  stopName: string;
  stopType: string;
  address: string;
  latitude: string;
  longitude: string;
};

type FormState = {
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
  stops: StopDraft[];
};

const EMPTY_STOP: StopDraft = {
  stopName: "",
  stopType: "attraction",
  address: "",
  latitude: "",
  longitude: "",
};

const EMPTY_FORM: FormState = {
  title: "",
  description: "",
  startingLocation: "",
  startingLat: "",
  startingLng: "",
  destination: "",
  latitude: "",
  longitude: "",
  totalDistanceKm: "",
  estimatedDurationMinutes: "",
  coverImage: "",
  category: "scenic",
  isSpecialTrip: false,
  isActive: true,
  evFriendly: false,
  seatAvailability: "",
  sortOrder: 0,
  offerTitle: "",
  offerDescription: "",
  discountPercentage: "",
  stops: [{ ...EMPTY_STOP }],
};

export function AdminRoadTripsPanel() {
  const queryClient = useQueryClient();
  const listFn = useServerFn(adminListRoadTrips);
  const createFn = useServerFn(adminCreateRoadTrip);
  const updateFn = useServerFn(adminUpdateRoadTrip);
  const toggleFn = useServerFn(adminToggleRoadTrip);
  const deleteFn = useServerFn(adminDeleteRoadTrip);
  const analyticsFn = useServerFn(adminGetRoadTripAnalytics);
  const featureStatusFn = useServerFn(getRoadTripsFeatureStatus);
  const setFeatureStatusFn = useServerFn(adminSetRoadTripsFeatureStatus);

  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [showEasyTripModal, setShowEasyTripModal] = useState(false);
  const [showHtmlGuideModal, setShowHtmlGuideModal] = useState(false);
  const [visibilityFilter, setVisibilityFilter] = useState<"all" | "visible" | "hidden">("all");
  const [featureNotice, setFeatureNotice] = useState<string | null>(null);
  const [featureError, setFeatureError] = useState<string | null>(null);

  const tripsQuery = useQuery({
    queryKey: ["admin", "road-trips"],
    queryFn: async () => listFn({ data: { accessToken: await getAccessToken() } }),
  });

  const analyticsQuery = useQuery({
    queryKey: ["admin", "road-trips-analytics"],
    queryFn: async () => analyticsFn({ data: { accessToken: await getAccessToken() } }),
  });

  const featureStatusQuery = useQuery({
    queryKey: ["road-trips", "feature-status"],
    queryFn: () => featureStatusFn(),
  });
  const isFeatureEnabled = featureStatusQuery.data?.enabled ?? true;

  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: ["admin", "road-trips"] });
    void queryClient.invalidateQueries({ queryKey: ["road-trips", "today"] });
    void queryClient.invalidateQueries({ queryKey: ["road-trips", "feature-status"] });
  };

  const resetForm = () => {
    setForm(EMPTY_FORM);
    setEditingId(null);
    setFormError(null);
  };

  const startEdit = (trip: RoadTrip) => {
    setEditingId(trip.id);
    setStatusMessage(null);
    setFormError(null);
    const offer = trip.offers?.[0];
    setForm({
      title: trip.title,
      description: trip.description,
      startingLocation: trip.startingLocation,
      startingLat: String(trip.startingLat),
      startingLng: String(trip.startingLng),
      destination: trip.destination,
      latitude: String(trip.latitude),
      longitude: String(trip.longitude),
      totalDistanceKm: trip.totalDistanceKm > 0 ? String(trip.totalDistanceKm) : "",
      estimatedDurationMinutes:
        trip.estimatedDurationMinutes > 0 ? String(trip.estimatedDurationMinutes) : "",
      coverImage: trip.coverImage,
      category: trip.category,
      isSpecialTrip: trip.isSpecialTrip,
      isActive: trip.isActive,
      evFriendly: trip.evFriendly,
      seatAvailability: trip.seatAvailability != null ? String(trip.seatAvailability) : "",
      sortOrder: trip.sortOrder,
      offerTitle: offer?.offerTitle ?? "",
      offerDescription: offer?.offerDescription ?? "",
      discountPercentage:
        offer?.discountPercentage != null ? String(offer.discountPercentage) : "",
      stops:
        trip.stops.length > 0
          ? trip.stops.map((s) => ({
              stopName: s.stopName,
              stopType: s.stopType,
              address: s.address,
              latitude: String(s.latitude),
              longitude: String(s.longitude),
            }))
          : [{ ...EMPTY_STOP }],
    });
  };

  const saveMutation = useMutation({
    mutationFn: async () => {
      setFormError(null);
      setStatusMessage(null);
      const accessToken = await getAccessToken();

      const validStops = form.stops
        .filter((s) => s.stopName.trim() && s.latitude.trim() && s.longitude.trim())
        .map((s, idx) => ({
          stopName: s.stopName.trim(),
          stopType: s.stopType.trim() || "attraction",
          address: s.address.trim(),
          latitude: Number(s.latitude),
          longitude: Number(s.longitude),
          sequenceNumber: idx + 1,
          distanceFromPreviousKm: 0,
        }));

      const payload = {
        accessToken,
        title: form.title.trim(),
        description: form.description.trim(),
        startingLocation: form.startingLocation.trim(),
        startingLat: Number(form.startingLat),
        startingLng: Number(form.startingLng),
        destination: form.destination.trim(),
        latitude: Number(form.latitude),
        longitude: Number(form.longitude),
        totalDistanceKm: form.totalDistanceKm ? Number(form.totalDistanceKm) : 0,
        estimatedDurationMinutes: form.estimatedDurationMinutes
          ? Number(form.estimatedDurationMinutes)
          : 0,
        coverImage: form.coverImage.trim(),
        category: form.category,
        isSpecialTrip: form.isSpecialTrip,
        isActive: form.isActive,
        evFriendly: form.evFriendly,
        seatAvailability: form.seatAvailability.trim()
          ? Number(form.seatAvailability)
          : null,
        sortOrder: Number(form.sortOrder) || 0,
        stops: validStops,
        offer: form.offerTitle.trim()
          ? {
              offerTitle: form.offerTitle.trim(),
              offerDescription: form.offerDescription.trim(),
              discountPercentage: form.discountPercentage.trim()
                ? Number(form.discountPercentage)
                : null,
              isActive: true,
            }
          : null,
      };

      if (editingId) {
        return updateFn({ data: { ...payload, id: editingId } });
      }
      return createFn({ data: payload });
    },
    onSuccess: () => {
      setStatusMessage(
        editingId
          ? "Road trip updated."
          : "Road trip published! It now appears in Road Trips Today.",
      );
      resetForm();
      invalidate();
    },
    onError: (err) => {
      setFormError(formatRoadTripsError(err));
    },
  });

  const featureToggleMutation = useMutation({
    mutationFn: async (nextEnabled: boolean) => {
      setFeatureError(null);
      setFeatureNotice(null);
      return setFeatureStatusFn({
        data: {
          accessToken: await getAccessToken(),
          enabled: nextEnabled,
        },
      });
    },
    onSuccess: (res) => {
      setFeatureNotice(
        res.enabled
          ? "Road Trips Today is now ACTIVE and visible to users."
          : "Road Trips Today is now DISABLED and hidden from all users.",
      );
      invalidate();
    },
    onError: (err) => {
      setFeatureError(formatRoadTripsError(err));
    },
  });

  const toggleMutation = useMutation({
    mutationFn: async (trip: RoadTrip) =>
      toggleFn({
        data: {
          accessToken: await getAccessToken(),
          id: trip.id,
          isActive: !trip.isActive,
        },
      }),
    onSuccess: (_res, trip) => {
      setStatusMessage(
        !trip.isActive
          ? `"${trip.title}" is now visible to users.`
          : `"${trip.title}" is now hidden from users.`,
      );
      invalidate();
    },
    onError: (err) => {
      setFormError(formatRoadTripsError(err));
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: string) =>
      deleteFn({ data: { accessToken: await getAccessToken(), id } }),
    onSuccess: () => {
      if (editingId) resetForm();
      invalidate();
    },
  });

  const stats = analyticsQuery.data;

  const allTrips = tripsQuery.data ?? [];
  const visibleTripsCount = allTrips.filter((t) => t.isActive).length;
  const hiddenTripsCount = allTrips.length - visibleTripsCount;
  const filteredAdminTrips = allTrips.filter((t) => {
    if (visibilityFilter === "visible") return t.isActive;
    if (visibilityFilter === "hidden") return !t.isActive;
    return true;
  });

  return (
    <div className="space-y-6">
      {/* Global Master Switch: Enable / Disable Road Trips Today feature for users */}
      <div
        className={`flex flex-wrap items-center justify-between gap-4 rounded-2xl border p-4 shadow-sm ${
          isFeatureEnabled
            ? "border-emerald-200 bg-emerald-50/60"
            : "border-amber-300 bg-amber-50/70"
        }`}
      >
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <Power
              className={`size-4 shrink-0 ${
                isFeatureEnabled ? "text-emerald-700" : "text-amber-700"
              }`}
            />
            <h2 className="text-sm font-bold text-foreground">
              Road Trips Today — Global User Visibility
            </h2>
            <Badge
              className={
                isFeatureEnabled
                  ? "bg-emerald-600 text-[10px] text-white"
                  : "bg-amber-600 text-[10px] text-white"
              }
            >
              {isFeatureEnabled ? "Active for Users" : "Disabled for Users"}
            </Badge>
          </div>
          <p className="text-xs text-muted-foreground">
            {isFeatureEnabled
              ? "Users can see the floating Trips icon, special popup, and all trips marked Visible below."
              : "The Trips icon, popup, and /road-trips pages are hidden from all users. You can still prepare and edit trips here."}
          </p>
          {featureNotice ? (
            <p className="text-xs font-medium text-emerald-700">{featureNotice}</p>
          ) : null}
          {featureError ? (
            <p className="text-xs font-medium text-destructive">{featureError}</p>
          ) : null}
        </div>
        <div className="flex items-center gap-2.5">
          <span className="text-xs font-semibold text-foreground">
            {isFeatureEnabled ? "Active" : "Disabled"}
          </span>
          <Switch
            checked={isFeatureEnabled}
            disabled={featureToggleMutation.isPending || featureStatusQuery.isLoading}
            onCheckedChange={(checked) => featureToggleMutation.mutate(checked)}
            aria-label="Toggle Road Trips Today feature visibility for all users"
          />
        </div>
      </div>

      {/* Analytics strip */}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
        {[
          { label: "Popup Opens", value: stats?.totalPopupOpens ?? 0 },
          { label: "CTA Clicks", value: stats?.totalCtaClicks ?? 0 },
          { label: "Trip Views", value: stats?.totalViews ?? 0 },
          { label: "Route Plans", value: stats?.totalRoutePlans ?? 0 },
          { label: "Saved Trips", value: stats?.totalSaves ?? 0 },
          { label: "Shares", value: stats?.totalShares ?? 0 },
        ].map((item) => (
          <div key={item.label} className="rounded-xl border border-border bg-card p-3">
            <p className="flex items-center gap-1 text-[10px] font-medium uppercase text-muted-foreground">
              <BarChart3 className="size-3 text-orange-600" />
              {item.label}
            </p>
            <p className="mt-1 text-xl font-bold">{item.value}</p>
          </div>
        ))}
      </div>

      {/* Create / Edit form */}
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
              <Car className="size-4 text-orange-600" />
              {editingId ? "Edit road trip" : "Create Road Trip Today"}
            </h2>
            <p className="text-xs text-muted-foreground">
              Active special trips power the homepage floating popup, bubble badge, and /road-trips discovery engine.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="sm"
              className="gap-1.5 bg-orange-600 text-white hover:bg-orange-700"
              onClick={() => setShowEasyTripModal(true)}
            >
              <Sparkles className="size-3.5" /> Easy Trip Creator
            </Button>
            <Button
              type="button"
              size="sm"
              className="gap-1.5 bg-teal-700 text-white hover:bg-teal-800"
              onClick={() => setShowHtmlGuideModal(true)}
            >
              <FileCode2 className="size-3.5" /> Upload HTML Guide
            </Button>
            {editingId ? (
              <Button type="button" variant="ghost" size="sm" onClick={resetForm}>
                <X className="size-4" /> Cancel edit
              </Button>
            ) : null}
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="rt-title">Trip title</Label>
            <Input
              id="rt-title"
              required
              placeholder="e.g. Kabini Nature Drive"
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="rt-cat">Category</Label>
            <select
              id="rt-cat"
              value={form.category}
              onChange={(e) =>
                setForm({ ...form, category: e.target.value as RoadTripCategory })
              }
              className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm"
            >
              {ROAD_TRIP_CATEGORIES.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5 sm:col-span-3">
            <Label htmlFor="rt-desc">Description</Label>
            <Textarea
              id="rt-desc"
              rows={2}
              placeholder="Short scenic description shown in the popup & card"
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
            />
          </div>

          <div className="space-y-1.5 sm:col-span-3 rounded-xl border border-border/70 bg-background/50 p-3">
            <Label className="text-xs font-semibold">Search Starting Location (auto-fills name &amp; coordinates)</Label>
            <AdminPlaceSearchPicker
              placeholder="Search starting point (e.g. Bengaluru, Majestic)..."
              buttonLabel="Set Start"
              onSelectPlace={(place) =>
                setForm((prev) => ({
                  ...prev,
                  startingLocation: place.name,
                  startingLat: String(place.lat),
                  startingLng: String(place.lng),
                }))
              }
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="rt-start">Starting location</Label>
            <Input
              id="rt-start"
              required
              placeholder="Bengaluru"
              value={form.startingLocation}
              onChange={(e) => setForm({ ...form, startingLocation: e.target.value })}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="rt-slat">Start Lat</Label>
            <Input
              id="rt-slat"
              required
              type="number"
              step="any"
              placeholder="12.9716"
              value={form.startingLat}
              onChange={(e) => setForm({ ...form, startingLat: e.target.value })}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="rt-slng">Start Lng</Label>
            <Input
              id="rt-slng"
              required
              type="number"
              step="any"
              placeholder="77.5946"
              value={form.startingLng}
              onChange={(e) => setForm({ ...form, startingLng: e.target.value })}
            />
          </div>

          <div className="space-y-1.5 sm:col-span-3 rounded-xl border border-border/70 bg-background/50 p-3">
            <Label className="text-xs font-semibold">Search Destination (auto-fills name &amp; coordinates)</Label>
            <AdminPlaceSearchPicker
              placeholder="Search destination (e.g. Kabini Backwaters, Ooty)..."
              buttonLabel="Set Dest"
              onSelectPlace={(place) =>
                setForm((prev) => ({
                  ...prev,
                  destination: place.name,
                  latitude: String(place.lat),
                  longitude: String(place.lng),
                }))
              }
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="rt-dest">Destination</Label>
            <Input
              id="rt-dest"
              required
              placeholder="Kabini Backwaters"
              value={form.destination}
              onChange={(e) => setForm({ ...form, destination: e.target.value })}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="rt-dlat">Dest Lat</Label>
            <Input
              id="rt-dlat"
              required
              type="number"
              step="any"
              placeholder="11.9333"
              value={form.latitude}
              onChange={(e) => setForm({ ...form, latitude: e.target.value })}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="rt-dlng">Dest Lng</Label>
            <Input
              id="rt-dlng"
              required
              type="number"
              step="any"
              placeholder="76.2564"
              value={form.longitude}
              onChange={(e) => setForm({ ...form, longitude: e.target.value })}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="rt-km">Road distance (km)</Label>
            <Input
              id="rt-km"
              type="number"
              step="any"
              min={0}
              placeholder="215"
              value={form.totalDistanceKm}
              onChange={(e) => setForm({ ...form, totalDistanceKm: e.target.value })}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="rt-mins">Drive time (minutes)</Label>
            <Input
              id="rt-mins"
              type="number"
              min={0}
              placeholder="270"
              value={form.estimatedDurationMinutes}
              onChange={(e) =>
                setForm({ ...form, estimatedDurationMinutes: e.target.value })
              }
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="rt-seats">Seat availability (optional)</Label>
            <Input
              id="rt-seats"
              type="number"
              min={0}
              placeholder="Leave blank if unlimited"
              value={form.seatAvailability}
              onChange={(e) => setForm({ ...form, seatAvailability: e.target.value })}
            />
          </div>

          <div className="sm:col-span-2">
            <CoverImageUploadField
              id="rt-img"
              label="Cover image (upload or URL)"
              value={form.coverImage}
              onChange={(val) => setForm({ ...form, coverImage: val })}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="rt-sort">Display order</Label>
            <Input
              id="rt-sort"
              type="number"
              value={form.sortOrder}
              onChange={(e) => setForm({ ...form, sortOrder: Number(e.target.value) })}
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-5 pt-1 text-xs">
          <label className="flex items-center gap-2">
            <Switch
              checked={form.isSpecialTrip}
              onCheckedChange={(v) => setForm({ ...form, isSpecialTrip: v })}
            />
            <span>Today&apos;s Special Trip (popup)</span>
          </label>
          <label className="flex items-center gap-2">
            <Switch
              checked={form.isActive}
              onCheckedChange={(v) => setForm({ ...form, isActive: v })}
            />
            <span>Active</span>
          </label>
          <label className="flex items-center gap-2">
            <Switch
              checked={form.evFriendly}
              onCheckedChange={(v) => setForm({ ...form, evFriendly: v })}
            />
            <span>EV-Friendly</span>
          </label>
        </div>

        {/* Optional Offer */}
        <div className="grid gap-3 rounded-xl border border-amber-200/80 bg-amber-50/40 p-3 sm:grid-cols-3">
          <div className="space-y-1">
            <Label htmlFor="rt-otitle" className="text-xs">
              Offer title (optional)
            </Label>
            <Input
              id="rt-otitle"
              className="h-8 bg-white text-xs"
              placeholder="e.g. Weekend Early Bird"
              value={form.offerTitle}
              onChange={(e) => setForm({ ...form, offerTitle: e.target.value })}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="rt-odesc" className="text-xs">
              Offer description
            </Label>
            <Input
              id="rt-odesc"
              className="h-8 bg-white text-xs"
              placeholder="Only if a real offer applies"
              value={form.offerDescription}
              onChange={(e) => setForm({ ...form, offerDescription: e.target.value })}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="rt-odisc" className="text-xs">
              Discount %
            </Label>
            <Input
              id="rt-odisc"
              type="number"
              min={0}
              max={100}
              className="h-8 bg-white text-xs"
              placeholder="e.g. 15"
              value={form.discountPercentage}
              onChange={(e) => setForm({ ...form, discountPercentage: e.target.value })}
            />
          </div>
        </div>

        {/* Stops */}
        <div className="space-y-2 rounded-xl border border-border bg-background/60 p-3">
          <div className="flex items-center justify-between gap-2">
            <Label className="text-xs font-semibold">Intermediate stops (search to add)</Label>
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
            placeholder="Search a stop to add to route (e.g. Ranganathittu, Bandipur)..."
            buttonLabel="Add Stop"
            onSelectPlace={(place) =>
              setForm((prev) => {
                const cleaned = prev.stops.filter(
                  (s) => s.stopName.trim() || s.latitude.trim() || s.longitude.trim(),
                );
                return {
                  ...prev,
                  stops: [
                    ...cleaned,
                    {
                      stopName: place.name,
                      stopType: place.primaryType || "attraction",
                      address: place.address || "",
                      latitude: String(place.lat),
                      longitude: String(place.lng),
                    },
                  ],
                };
              })
            }
          />
          {form.stops.map((s, idx) => (
            <div key={idx} className="grid gap-2 rounded-lg border border-border/70 bg-card p-2 sm:grid-cols-12">
              <Input
                placeholder="Stop name"
                className="h-8 text-xs sm:col-span-3"
                value={s.stopName}
                onChange={(e) =>
                  setForm({
                    ...form,
                    stops: form.stops.map((item, i) =>
                      i === idx ? { ...item, stopName: e.target.value } : item,
                    ),
                  })
                }
              />
              <Input
                placeholder="Type (waterfall, lake...)"
                className="h-8 text-xs sm:col-span-2"
                value={s.stopType}
                onChange={(e) =>
                  setForm({
                    ...form,
                    stops: form.stops.map((item, i) =>
                      i === idx ? { ...item, stopType: e.target.value } : item,
                    ),
                  })
                }
              />
              <Input
                placeholder="Address"
                className="h-8 text-xs sm:col-span-3"
                value={s.address}
                onChange={(e) =>
                  setForm({
                    ...form,
                    stops: form.stops.map((item, i) =>
                      i === idx ? { ...item, address: e.target.value } : item,
                    ),
                  })
                }
              />
              <Input
                placeholder="Lat"
                type="number"
                step="any"
                className="h-8 text-xs sm:col-span-2"
                value={s.latitude}
                onChange={(e) =>
                  setForm({
                    ...form,
                    stops: form.stops.map((item, i) =>
                      i === idx ? { ...item, latitude: e.target.value } : item,
                    ),
                  })
                }
              />
              <div className="flex items-center gap-1 sm:col-span-2">
                <Input
                  placeholder="Lng"
                  type="number"
                  step="any"
                  className="h-8 text-xs"
                  value={s.longitude}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      stops: form.stops.map((item, i) =>
                        i === idx ? { ...item, longitude: e.target.value } : item,
                      ),
                    })
                  }
                />
                {form.stops.length > 1 ? (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="size-8 shrink-0 text-destructive"
                    onClick={() =>
                      setForm({ ...form, stops: form.stops.filter((_, i) => i !== idx) })
                    }
                  >
                    <Trash2 className="size-3.5" />
                  </Button>
                ) : null}
              </div>
            </div>
          ))}
        </div>

        {formError ? <p className="text-xs font-medium text-destructive">{formError}</p> : null}
        {statusMessage ? (
          <p className="flex items-center gap-1.5 text-xs font-medium text-emerald-700">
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
            {editingId ? "Save changes" : "Publish road trip"}
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              void tripsQuery.refetch();
              void analyticsQuery.refetch();
            }}
          >
            <RefreshCw className="size-3.5" /> Refresh
          </Button>
        </div>
      </form>

      {/* List */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold">Manage Specific Road Trip Visibility</h3>
            <p className="text-xs text-muted-foreground">
              Toggle each road trip ON to show it to users, or OFF to keep it hidden as a draft.
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            {(
              [
                { id: "all", label: `All (${allTrips.length})` },
                { id: "visible", label: `Visible (${visibleTripsCount})` },
                { id: "hidden", label: `Hidden (${hiddenTripsCount})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setVisibilityFilter(tab.id)}
                className={`rounded-full border px-2.5 py-1 text-[11px] font-medium transition ${
                  visibilityFilter === tab.id
                    ? "border-orange-600 bg-orange-600 text-white"
                    : "border-border bg-card text-muted-foreground hover:border-orange-300"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>
        {tripsQuery.isLoading ? (
          <p className="text-sm text-muted-foreground">Loading road trips…</p>
        ) : tripsQuery.isError ? (
          <p className="rounded-xl border border-destructive/30 bg-destructive/5 p-3 text-xs text-destructive">
            {formatRoadTripsError(tripsQuery.error)}
          </p>
        ) : !filteredAdminTrips.length ? (
          <p className="rounded-xl border border-border bg-card p-4 text-xs text-muted-foreground">
            {allTrips.length === 0
              ? "No road trips published yet. Use the form above to add Today's Special Road Trip."
              : "No road trips match this visibility filter."}
          </p>
        ) : (
          filteredAdminTrips.map((trip) => (
            <div
              key={trip.id}
              className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border p-3.5 ${
                trip.isActive
                  ? "border-border bg-card"
                  : "border-dashed border-border/80 bg-muted/30"
              }`}
            >
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="truncate text-sm font-semibold">{trip.title}</span>
                  {trip.isActive ? (
                    <Badge className="gap-1 bg-emerald-600 text-[10px] text-white">
                      <Eye className="size-2.5" /> Visible to Users
                    </Badge>
                  ) : (
                    <Badge variant="destructive" className="gap-1 text-[10px]">
                      <EyeOff className="size-2.5" /> Hidden from Users
                    </Badge>
                  )}
                  {trip.isSpecialTrip ? (
                    <Badge className="bg-orange-600 text-[10px] text-white">Special</Badge>
                  ) : null}
                  <Badge variant="outline" className="text-[10px]">
                    {getCategoryLabel(trip.category)}
                  </Badge>
                </div>
                <p className="text-xs text-muted-foreground">
                  {trip.startingLocation} → {trip.destination} · {formatDistanceKm(trip.totalDistanceKm)} ·{" "}
                  {formatDurationMinutes(trip.estimatedDurationMinutes)} · {trip.stops.length} stops
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-background px-2.5 py-1 text-[11px] font-medium">
                  <Switch
                    checked={trip.isActive}
                    disabled={toggleMutation.isPending}
                    onCheckedChange={() => toggleMutation.mutate(trip)}
                    aria-label={`Toggle user visibility for ${trip.title}`}
                  />
                  <span>{trip.isActive ? "Visible" : "Hidden"}</span>
                </label>
                <Button asChild variant="outline" size="sm" className="h-8 gap-1 text-xs">
                  <a href={`/road-trips/${trip.id}`} target="_blank" rel="noreferrer">
                    <ExternalLink className="size-3.5" /> View
                  </a>
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-8 gap-1 text-xs"
                  onClick={() => startEdit(trip)}
                >
                  <Pencil className="size-3.5" /> Edit
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="size-8 text-destructive"
                  onClick={() => deleteMutation.mutate(trip.id)}
                >
                  <Trash2 className="size-4" />
                </Button>
              </div>
            </div>
          ))
        )}
      </div>

      <EasyTripCreatorModal
        open={showEasyTripModal}
        onClose={() => setShowEasyTripModal(false)}
        onApplyToForm={(draft: EasyTripFormState) => {
          setEditingId(null);
          setFormError(null);
          setForm({
            ...draft,
            stops: draft.stops.length > 0 ? draft.stops : [{ ...EMPTY_STOP }],
          });
          setStatusMessage(
            "Loaded Easy Trip Creator fields into the form. Review and click Publish road trip.",
          );
        }}
        onPublishLive={async (draft: EasyTripFormState) => {
          const accessToken = await getAccessToken();
          const validStops = draft.stops
            .filter((st) => st.stopName.trim() && st.latitude.trim() && st.longitude.trim())
            .map((st, idx) => ({
              stopName: st.stopName.trim(),
              stopType: st.stopType.trim() || "attraction",
              address: st.address.trim(),
              latitude: Number(st.latitude),
              longitude: Number(st.longitude),
              sequenceNumber: idx + 1,
              distanceFromPreviousKm: 0,
            }));

          await createFn({
            data: {
              accessToken,
              title: draft.title.trim(),
              description: draft.description.trim(),
              startingLocation: draft.startingLocation.trim(),
              startingLat: Number(draft.startingLat),
              startingLng: Number(draft.startingLng),
              destination: draft.destination.trim(),
              latitude: Number(draft.latitude),
              longitude: Number(draft.longitude),
              totalDistanceKm: draft.totalDistanceKm ? Number(draft.totalDistanceKm) : 0,
              estimatedDurationMinutes: draft.estimatedDurationMinutes
                ? Number(draft.estimatedDurationMinutes)
                : 0,
              coverImage: draft.coverImage.trim(),
              category: draft.category,
              isSpecialTrip: draft.isSpecialTrip,
              isActive: draft.isActive,
              evFriendly: draft.evFriendly,
              seatAvailability: draft.seatAvailability.trim()
                ? Number(draft.seatAvailability)
                : null,
              sortOrder: Number(draft.sortOrder) || 0,
              stops: validStops,
              offer: draft.offerTitle.trim()
                ? {
                    offerTitle: draft.offerTitle.trim(),
                    offerDescription: draft.offerDescription.trim(),
                    discountPercentage: draft.discountPercentage.trim()
                      ? Number(draft.discountPercentage)
                      : null,
                    isActive: true,
                  }
                : null,
            },
          });

          setStatusMessage("Road trip published! It now appears in Road Trips Today.");
          resetForm();
          invalidate();
        }}
      />

      <HtmlGuideUploadModal
        open={showHtmlGuideModal}
        onClose={() => setShowHtmlGuideModal(false)}
        onPublishGuide={async (payload: HtmlGuidePublishPayload) => {
          const accessToken = await getAccessToken();
          await createFn({
            data: {
              accessToken,
              title: payload.title,
              description: payload.description,
              startingLocation: payload.startingLocation,
              startingLat: payload.startingLat,
              startingLng: payload.startingLng,
              destination: payload.destination,
              latitude: payload.latitude,
              longitude: payload.longitude,
              totalDistanceKm: payload.totalDistanceKm,
              estimatedDurationMinutes: payload.estimatedDurationMinutes,
              coverImage: payload.coverImage,
              category: payload.category,
              isSpecialTrip: payload.isSpecialTrip,
              isActive: payload.isActive,
              evFriendly: payload.evFriendly,
              seatAvailability: null,
              sortOrder: 0,
              stops: payload.stops,
              offer: null,
            },
          });
          setStatusMessage(`Added "${payload.title}" from HTML guide to Road Trips Today.`);
          invalidate();
        }}
      />
    </div>
  );
}
