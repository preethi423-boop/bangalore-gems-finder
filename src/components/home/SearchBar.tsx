import { useState } from "react";
import {
  Search,
  Crosshair,
  Loader2,
  X,
  MapPin,
  Clock,
  Star,
  Plus,
  Trash2,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import type { PlaceLite, PlaceSuggestion } from "@/lib/places.functions";

export type EnhancedSuggestion = PlaceSuggestion & {
  place?: PlaceLite;
  detourKm?: number;
  distanceKm?: number;
};
import type { RecentSearchItem } from "@/lib/recent-searches";
import type { HomeCopy } from "@/lib/i18n";

type SearchBarProps = {
  query: string;
  onQueryChange: (value: string) => void;
  onSubmit: (query: string) => void;
  isSearching: boolean;
  suggestions: EnhancedSuggestion[];
  showSuggestions: boolean;
  suggestionsLoading: boolean;
  activeSuggestionIndex: number;
  onActiveSuggestionIndexChange: (updater: (prev: number) => number) => void;
  onSelectSuggestion: (item: EnhancedSuggestion) => void;
  onCloseSuggestions: () => void;
  results: PlaceLite[];
  showResults: boolean;
  resultDistances: Record<string, number>;
  onTheWayTargetName?: string | null;
  onTheWayDetours?: Record<string, number>;
  routePlaceIds: Set<string>;
  onSelectResult: (place: PlaceLite) => void;
  onAddToRoute: (place: PlaceLite) => void;
  onCloseResults: () => void;
  recentSearches: RecentSearchItem[];
  onSelectRecent: (item: RecentSearchItem) => void;
  onRemoveRecent: (query: string) => void;
  onClearRecents: () => void;
  t: HomeCopy;
  inputRef?: React.RefObject<HTMLInputElement | null>;
};

export function SearchBar({
  query,
  onQueryChange,
  onSubmit,
  isSearching,
  suggestions,
  showSuggestions,
  suggestionsLoading,
  activeSuggestionIndex,
  onActiveSuggestionIndexChange,
  onSelectSuggestion,
  onCloseSuggestions,
  results,
  showResults,
  resultDistances,
  onTheWayTargetName,
  onTheWayDetours,
  routePlaceIds,
  onSelectResult,
  onAddToRoute,
  onCloseResults,
  recentSearches,
  onSelectRecent,
  onRemoveRecent,
  onClearRecents,
  t,
  inputRef,
}: SearchBarProps) {
  const [focused, setFocused] = useState(false);

  const showRecentDropdown =
    focused &&
    !showResults &&
    !showSuggestions &&
    query.trim().length < 3 &&
    recentSearches.length > 0;

  return (
    <div className="pointer-events-auto relative w-full">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          setFocused(false);
          onSubmit(query);
        }}
        className={`flex w-full items-center gap-2 rounded-full bg-white p-1 pl-3.5 transition-all duration-200 sm:p-1.5 sm:pl-4 ${
          focused
            ? "shadow-[0_10px_28px_-8px_rgba(143,58,0,0.28)] ring-2 ring-[#8F3A00]/35"
            : "shadow-[0_8px_22px_-10px_rgba(15,23,42,0.18)] ring-1 ring-slate-200/80"
        }`}
      >
        <Search
          className={`size-4 shrink-0 transition-colors sm:size-[18px] ${
            focused ? "text-[#8F3A00]" : "text-slate-400"
          }`}
        />
        <input
          ref={inputRef}
          type="text"
          value={query}
          onChange={(e) => onQueryChange(e.target.value)}
          onFocus={() => setFocused(true)}
          onBlur={() => {
            window.setTimeout(() => setFocused(false), 160);
          }}
          onKeyDown={(e) => {
            if (!showSuggestions || suggestions.length === 0) return;
            if (e.key === "ArrowDown") {
              e.preventDefault();
              onActiveSuggestionIndexChange((prev) => (prev + 1) % suggestions.length);
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              onActiveSuggestionIndexChange((prev) =>
                prev <= 0 ? suggestions.length - 1 : prev - 1,
              );
            } else if (e.key === "Enter" && activeSuggestionIndex >= 0) {
              e.preventDefault();
              const chosen = suggestions[activeSuggestionIndex];
              if (chosen) {
                setFocused(false);
                onSelectSuggestion(chosen);
              }
            }
          }}
          autoComplete="off"
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={
            showRecentDropdown ||
            (showSuggestions && !showResults && (suggestionsLoading || suggestions.length > 0))
          }
          aria-controls="place-search-suggestions"
          placeholder={t.searchPlaceholder}
          aria-label={t.searchPlaceholder}
          className="h-8 min-w-0 flex-1 bg-transparent text-[13px] text-[#0F172A] placeholder:text-slate-400 focus:outline-none sm:h-9 sm:text-[14px]"
        />

        {query.trim().length > 0 ? (
          <button
            type="button"
            onClick={() => {
              onQueryChange("");
              onCloseSuggestions();
              onCloseResults();
            }}
            aria-label="Clear search"
            className="flex size-6 shrink-0 items-center justify-center rounded-full text-slate-400 transition hover:bg-slate-100 hover:text-slate-600 sm:size-7"
          >
            <X className="size-3.5" />
          </button>
        ) : null}

        <button
          type="submit"
          disabled={isSearching}
          className="inline-flex h-8 shrink-0 items-center gap-1 rounded-full bg-gradient-to-b from-[#A34400] to-[#873500] px-3.5 text-xs font-semibold text-white shadow-[0_4px_12px_-3px_rgba(143,58,0,0.5)] transition-all duration-200 hover:brightness-105 active:scale-95 disabled:opacity-70 sm:h-9 sm:gap-1.5 sm:px-4 sm:text-sm"
        >
          {isSearching ? (
            <Loader2 className="size-3.5 animate-spin sm:size-4" />
          ) : (
            <Crosshair className="size-3.5 text-[#FFD6AD] sm:size-4" />
          )}
          <span>{t.go}</span>
        </button>
      </form>

      {/* Recent Searches Dropdown */}
      {showRecentDropdown ? (
        <div
          id="place-search-suggestions"
          role="listbox"
          aria-label={t.recentSearches}
          className="ns-animate-pop absolute left-0 right-0 top-full z-40 mt-1.5 overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-[0_18px_40px_-14px_rgba(15,23,42,0.22)]"
        >
          <div className="flex items-center justify-between border-b border-slate-100 px-3.5 py-2 text-[11px] text-slate-500">
            <span className="inline-flex items-center gap-1.5 font-medium">
              <Clock className="size-3.5 text-[#8F3A00]" />
              {t.recentSearches}
            </span>
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={onClearRecents}
              className="text-[11px] font-medium text-[#8F3A00] hover:underline"
            >
              {t.clearAll}
            </button>
          </div>
          <ul className="max-h-56 overflow-y-auto divide-y divide-slate-100">
            {recentSearches.map((item) => (
              <li key={item.query} className="flex items-center gap-2 px-3.5 py-2 hover:bg-orange-50/50">
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    setFocused(false);
                    onSelectRecent(item);
                  }}
                  className="flex min-w-0 flex-1 items-center gap-2 text-left"
                >
                  <Clock className="size-3.5 shrink-0 text-slate-400" />
                  <span className="truncate text-[13px] font-medium text-slate-700">{item.query}</span>
                </button>
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => onRemoveRecent(item.query)}
                  aria-label={`Remove ${item.query}`}
                  className="rounded-full p-1 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600"
                >
                  <Trash2 className="size-3.5" />
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {/* Autocomplete Suggestions Dropdown */}
      {showSuggestions && !showResults && (suggestionsLoading || suggestions.length > 0) ? (
        <div
          id="place-search-suggestions"
          role="listbox"
          aria-label={t.suggestions}
          className="ns-animate-pop absolute left-0 right-0 top-full z-40 mt-1.5 overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-[0_18px_40px_-14px_rgba(15,23,42,0.22)]"
        >
          <div className="flex items-center justify-between border-b border-slate-100 px-3.5 py-2 text-[11px] text-slate-500">
            <span className="inline-flex items-center gap-1.5 font-medium">
              {suggestionsLoading ? (
                <>
                  <Loader2 className="size-3.5 animate-spin text-[#8F3A00]" />
                  {t.findingSuggestions}
                </>
              ) : onTheWayTargetName && suggestions.some((s) => s.place) ? (
                <span className="font-semibold text-[#8F3A00]">
                  On the way to {onTheWayTargetName}
                </span>
              ) : (
                t.suggestions
              )}
            </span>
            <button
              type="button"
              onClick={onCloseSuggestions}
              aria-label="Close suggestions"
              className="rounded-full p-1 transition hover:bg-slate-100 hover:text-slate-700"
            >
              <X className="size-3.5" />
            </button>
          </div>

          {suggestions.length > 0 ? (
            <ul className="max-h-64 overflow-y-auto divide-y divide-slate-100">
              {suggestions.map((item, idx) => (
                <li
                  key={item.placeId}
                  role="option"
                  aria-selected={idx === activeSuggestionIndex}
                  className={`flex items-center gap-1.5 pr-2.5 ${
                    idx === activeSuggestionIndex ? "bg-orange-50/70" : "hover:bg-orange-50/40"
                  }`}
                >
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      setFocused(false);
                      onSelectSuggestion(item);
                    }}
                    className="flex min-w-0 flex-1 items-start gap-2.5 px-3.5 py-2 text-left"
                  >
                    <span className="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full bg-[#8F3A00]/10 text-[#8F3A00]">
                      <MapPin className="size-3.5" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[13px] font-semibold text-slate-800">
                        {item.mainText}
                      </span>
                      {item.secondaryText ? (
                        <span className="block truncate text-[11px] text-slate-500">
                          {item.secondaryText}
                        </span>
                      ) : null}
                    </span>
                  </button>
                  {item.place ? (
                    <div className="flex shrink-0 items-center gap-1.5">
                      {item.detourKm != null ? (
                        <Badge
                          variant="secondary"
                          className="rounded-full bg-[#FDF0E3] px-2 py-0.5 text-[10px] font-semibold text-[#8F3A00]"
                        >
                          {item.detourKm <= 0.5 ? "On route" : `+${item.detourKm} km`}
                        </Badge>
                      ) : null}
                      <button
                        type="button"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          setFocused(false);
                          onAddToRoute(item.place!);
                        }}
                        aria-label={`Add ${item.mainText} on the way`}
                        title="Add stop on route"
                        className={`rounded-full border p-1 transition active:scale-95 ${
                          routePlaceIds.has(item.place.id)
                            ? "border-[#8F3A00] bg-[#8F3A00] text-white"
                            : "border-slate-200 text-[#8F3A00] hover:border-[#8F3A00]/50 hover:bg-[#FDF0E3]"
                        }`}
                      >
                        <Plus className="size-3.5" />
                      </button>
                    </div>
                  ) : null}
                </li>
              ))}
            </ul>
          ) : null}

          {!suggestionsLoading && query.trim().length >= 3 ? (
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                setFocused(false);
                onSubmit(query);
              }}
              className="flex w-full items-center gap-2 border-t border-slate-100 bg-orange-50/40 px-3.5 py-2 text-left text-xs font-semibold text-[#8F3A00] transition hover:bg-orange-50"
            >
              <Search className="size-3.5 shrink-0" />
              <span className="truncate">Search all results for “{query.trim()}”</span>
            </button>
          ) : null}
        </div>
      ) : null}

      {/* Search Results Dropdown */}
      {showResults && results.length > 0 ? (
        <div className="ns-animate-pop absolute left-0 right-0 top-full z-40 mt-1.5 overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-[0_20px_44px_-12px_rgba(15,23,42,0.24)]">
          <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-3.5 py-2 text-[11px] text-slate-500">
            <span className="truncate font-medium">
              {onTheWayTargetName ? (
                <span className="font-semibold text-[#8F3A00]">
                  On the way to {onTheWayTargetName} ·{" "}
                </span>
              ) : null}
              {results.length} {results.length === 1 ? "result" : "results"}
            </span>
            <button
              type="button"
              onClick={onCloseResults}
              aria-label="Close search results"
              className="rounded-full p-1 transition hover:bg-slate-100 hover:text-slate-700"
            >
              <X className="size-3.5" />
            </button>
          </div>
          <ul className="max-h-72 overflow-y-auto divide-y divide-slate-100">
            {results.map((r) => {
              const inRoute = routePlaceIds.has(r.id);
              return (
                <li
                  key={r.id}
                  className="flex items-center gap-2 px-3.5 py-2.5 transition hover:bg-orange-50/40"
                >
                  <button
                    type="button"
                    onClick={() => {
                      onCloseResults();
                      onSelectResult(r);
                    }}
                    className="flex min-w-0 flex-1 items-start gap-2.5 text-left"
                  >
                    <span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full bg-[#8F3A00]/10 text-[#8F3A00]">
                      <MapPin className="size-3.5" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[13px] font-semibold text-slate-800">
                        {r.name}
                      </span>
                      <span className="block truncate text-[11px] text-slate-500">{r.address}</span>
                    </span>
                  </button>
                  <div className="flex shrink-0 items-center gap-1.5">
                    {onTheWayDetours?.[r.id] != null ? (
                      <Badge
                        variant="secondary"
                        className="rounded-full bg-[#FDF0E3] text-[10px] font-semibold text-[#8F3A00]"
                      >
                        {onTheWayDetours[r.id] <= 0.5
                          ? "On route"
                          : `+${onTheWayDetours[r.id]} km detour`}
                      </Badge>
                    ) : null}
                    {resultDistances[r.id] != null ? (
                      <Badge variant="secondary" className="rounded-full text-[10px] font-semibold">
                        {resultDistances[r.id]} km
                      </Badge>
                    ) : null}
                    {r.rating ? (
                      <span className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-slate-700">
                        <Star className="size-3 fill-amber-400 text-amber-400" />
                        {r.rating.toFixed(1)}
                      </span>
                    ) : null}
                    <button
                      type="button"
                      aria-label={`Add ${r.name} to full route`}
                      title="Add to full route"
                      onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        onAddToRoute(r);
                      }}
                      className={`rounded-full border p-1 transition active:scale-95 ${
                        inRoute
                          ? "border-[#8F3A00] bg-[#8F3A00] text-white"
                          : "border-slate-200 text-slate-500 hover:border-[#8F3A00]/50 hover:text-[#8F3A00]"
                      }`}
                    >
                      <Plus className="size-3.5" />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
