import { useState } from "react";
import { Loader2, MapPin, Plus, Search, Star } from "lucide-react";
import { searchPlacesWithKey } from "@/lib/places-direct";
import { getDefaultMapsKey, type PlaceLite } from "@/lib/places.functions";
import { activeUserKey, effectiveMapsKey } from "@/lib/user-key";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

type Props = {
  placeholder?: string;
  buttonLabel?: string;
  onSelectPlace: (place: PlaceLite) => void;
};

export function AdminPlaceSearchPicker({
  placeholder = "Search a place (e.g. Kabini Backwaters, Mysuru Palace)...",
  buttonLabel = "Add",
  onSelectPlace,
}: Props) {
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(false);
  const [results, setResults] = useState<PlaceLite[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [searched, setSearched] = useState(false);

  const runSearch = async () => {
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setError("Type at least 2 characters to search.");
      return;
    }
    setLoading(true);
    setError(null);
    setSearched(true);
    try {
      const key =
        activeUserKey() ||
        effectiveMapsKey() ||
        (await getDefaultMapsKey().catch(() => ""));
      if (!key) {
        setError("Google Maps API key not found. Set your API key first.");
        setResults([]);
        return;
      }
      const places = await searchPlacesWithKey(key, trimmed);
      setResults(places.slice(0, 8));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Search failed. Please try again.");
      setResults([]);
    } finally {
      setLoading(false);
    }
  };

  const handlePick = (place: PlaceLite) => {
    onSelectPlace(place);
    setQuery("");
    setResults([]);
    setSearched(false);
    setError(null);
  };

  return (
    <div className="space-y-2">
      <div className="flex gap-2">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input
            placeholder={placeholder}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                void runSearch();
              }
            }}
            className="h-8 bg-card pl-8 text-xs"
          />
        </div>
        <Button
          type="button"
          size="sm"
          variant="secondary"
          className="h-8 shrink-0 gap-1 px-3 text-xs"
          disabled={loading}
          onClick={() => void runSearch()}
        >
          {loading ? (
            <Loader2 className="size-3.5 animate-spin" />
          ) : (
            <Search className="size-3.5" />
          )}
          Search
        </Button>
      </div>

      {error ? <p className="text-[11px] font-medium text-destructive">{error}</p> : null}

      {results.length > 0 ? (
        <ul className="max-h-52 divide-y divide-border overflow-y-auto rounded-lg border border-border bg-card shadow-sm">
          {results.map((place) => (
            <li
              key={place.id}
              className="flex items-center justify-between gap-2 px-3 py-2 text-xs hover:bg-accent/40"
            >
              <div className="min-w-0">
                <p className="flex items-center gap-1 truncate font-semibold text-foreground">
                  <MapPin className="size-3 shrink-0 text-orange-600" />
                  <span className="truncate">{place.name}</span>
                </p>
                <p className="truncate text-[10px] text-muted-foreground">
                  {place.address || `${place.lat.toFixed(4)}, ${place.lng.toFixed(4)}`}
                  {place.rating ? (
                    <span className="ml-1.5 inline-flex items-center gap-0.5 text-amber-600">
                      <Star className="size-2.5 fill-amber-500 text-amber-500" />
                      {place.rating}
                    </span>
                  ) : null}
                </p>
              </div>
              <Button
                type="button"
                size="sm"
                className="h-7 shrink-0 gap-1 bg-orange-600 px-2 text-[10px] text-white hover:bg-orange-700"
                onClick={() => handlePick(place)}
              >
                <Plus className="size-3" />
                {buttonLabel}
              </Button>
            </li>
          ))}
        </ul>
      ) : searched && !loading && !error ? (
        <p className="text-[11px] text-muted-foreground">No matching places found.</p>
      ) : null}
    </div>
  );
}
