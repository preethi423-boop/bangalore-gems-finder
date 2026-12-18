import type { RoadTripCategory } from "@/lib/road-trips";

export type ParsedGuideAttraction = {
  name: string;
  tag: string;
  description: string;
  imageUrl: string;
  latitude: string;
  longitude: string;
  address: string;
};

export type ParsedGuideDay = {
  dayTitle: string;
  rows: { time: string; plan: string }[];
  foodIdea: string;
};

export type ParsedGuideFood = {
  dish: string;
  description: string;
  whereToLook: string;
};

export type ParsedGuideBudgetRow = {
  expense: string;
  range: string;
  isTotal: boolean;
};

export type ParsedGuideSeason = {
  season: string;
  tag: string;
  description: string;
};

export type ParsedRoadTripGuide = {
  title: string;
  eyebrow: string;
  description: string;
  destination: string;
  startingLocation: string;
  distanceKm: string;
  estimatedDurationMinutes: string;
  budgetSummary: string;
  bestSeason: string;
  chips: string[];
  attractions: ParsedGuideAttraction[];
  itinerary: ParsedGuideDay[];
  transportNotes: string[];
  localFood: ParsedGuideFood[];
  seasons: ParsedGuideSeason[];
  budgetRows: ParsedGuideBudgetRow[];
  travelTips: string[];
  suggestedCategory: RoadTripCategory;
  coverImage: string;
};

function cleanText(el: Element | null | undefined): string {
  return (el?.textContent ?? "").replace(/\s+/g, " ").trim();
}

function extractNumberKm(text: string): string {
  const m = text.replace(/,/g, "").match(/(\d+(?:\.\d+)?)\s*km/i);
  return m ? m[1] : "";
}

function extractDaysCount(text: string): number {
  const m = text.match(/(\d+)\s*-?\s*day/i);
  return m ? Math.max(1, Number(m[1])) : 0;
}

function detectCategory(fullText: string): RoadTripCategory {
  const lower = fullText.toLowerCase();
  if (/\bev\b|electric|charging/.test(lower)) return "ev_friendly";
  if (/one\s*-?\s*day|1\s*-?\s*day/.test(lower)) return "one_day";
  if (/family/.test(lower)) return "family";
  if (/waterfall|trek|forest|wildlife|cave|hill/.test(lower)) return "nature_adventure";
  if (/weekend|2\s*-?\s*day|3\s*-?\s*day/.test(lower)) return "weekend";
  return "scenic";
}

function deriveDestination(title: string): string {
  const beforeColon = title.split(":")[0]?.trim();
  if (beforeColon && beforeColon.length >= 2 && beforeColon.length <= 45) {
    return beforeColon.replace(/\b\d+\s*-?\s*days?\b/gi, "").replace(/travel guide/gi, "").trim();
  }
  const match = title.match(/^([A-Za-z\s]+?)(?:\s+\d|\s*[-|•:])/);
  if (match?.[1]?.trim()) return match[1].trim();
  return title.slice(0, 40).trim();
}

function findSectionByHeading(doc: Document, pattern: RegExp): Element | null {
  const sections = Array.from(doc.querySelectorAll("section"));
  return (
    sections.find((sec) => {
      const h2 = cleanText(sec.querySelector("h2"));
      return pattern.test(h2);
    }) ?? null
  );
}

/**
 * Parses an uploaded destination HTML travel guide (like gokarna-travel-guide.html)
 * into structured Road Trip data including attractions, itinerary, food, budget, and tips.
 */
export function parseRoadTripHtmlGuide(htmlContent: string, fileName?: string): ParsedRoadTripGuide {
  const parser = new DOMParser();
  const doc = parser.parseFromString(htmlContent, "text/html");

  // Strip dangerous script tags before reading
  doc.querySelectorAll("script, iframe, object, embed").forEach((el) => el.remove());

  const hero = doc.querySelector("header.hero, .hero, header");
  const h1Text = cleanText(hero?.querySelector("h1") ?? doc.querySelector("h1"));
  const fallbackTitle = (fileName ?? "Uploaded Road Trip")
    .replace(/\.html?$/i, "")
    .replace(/[-_]+/g, " ")
    .trim();
  const title = h1Text || cleanText(doc.querySelector("title")) || fallbackTitle;
  const eyebrow = cleanText(hero?.querySelector(".eyebrow"));
  const description =
    cleanText(hero?.querySelector("p")) ||
    doc.querySelector('meta[name="description"]')?.getAttribute("content")?.trim() ||
    "";

  const chips = Array.from(hero?.querySelectorAll(".chip") ?? [])
    .map((c) => cleanText(c))
    .filter(Boolean);

  // Stats row
  let distanceKm = "";
  let budgetSummary = "";
  let daysCount = extractDaysCount(title) || extractDaysCount(chips.join(" "));
  const stats = Array.from(doc.querySelectorAll(".stat"));
  for (const st of stats) {
    const val = cleanText(st.querySelector("strong"));
    const lbl = cleanText(st.querySelector("span"));
    const combined = `${val} ${lbl}`;
    if (!distanceKm && /km/i.test(combined)) distanceKm = extractNumberKm(combined);
    if (!budgetSummary && /₹|budget|rs\.?|inr/i.test(combined)) budgetSummary = val;
    if (!daysCount && /day/i.test(combined)) daysCount = extractDaysCount(combined);
  }

  const bestSeasonChip = chips.find((c) => /season|oct|nov|dec|jan|feb|mar|sep/i.test(c));
  const bestSeason = bestSeasonChip ? bestSeasonChip.replace(/^best season:\s*/i, "").trim() : "";

  // Check if hero has an embedded cover image
  const heroImg = hero?.querySelector("img")?.getAttribute("src") ?? "";

  // Starting location
  const fullBodyText = cleanText(doc.body);
  let startingLocation = "Bengaluru";
  const startMatch = fullBodyText.match(
    /(?:Suggested start|Starting point assumed to be)[:\s]+([A-Za-z][A-Za-z\s]{1,30}?)(?:[.,;\n]|$)/i,
  );
  if (startMatch?.[1]?.trim()) {
    startingLocation = startMatch[1].trim();
  }

  // Fallback distance from transport section
  if (!distanceKm) {
    distanceKm = extractNumberKm(fullBodyText);
  }

  // Estimate drive time in minutes if distance is known (~55 km/h avg)
  const distNum = Number(distanceKm);
  const estimatedDurationMinutes =
    Number.isFinite(distNum) && distNum > 0
      ? String(Math.max(45, Math.round((distNum / 55) * 60)))
      : daysCount > 0
        ? String(daysCount * 120)
        : "240";

  // Top attractions
  const attractionsSec = findSectionByHeading(doc, /attraction|places to visit|highlights/i);
  const attractions: ParsedGuideAttraction[] = Array.from(
    attractionsSec?.querySelectorAll("article.card, .card") ?? [],
  )
    .map((card) => {
      const name = cleanText(card.querySelector("h3"));
      if (!name) return null;
      return {
        name,
        tag: cleanText(card.querySelector(".tag")) || "attraction",
        description: cleanText(card.querySelector("p")),
        imageUrl: card.querySelector("img")?.getAttribute("src") ?? "",
        latitude: "",
        longitude: "",
        address: "",
      };
    })
    .filter((a): a is ParsedGuideAttraction => a !== null);

  // Itinerary
  const itinerarySec = findSectionByHeading(doc, /itinerary|schedule|day-by-day/i);
  const itinerary: ParsedGuideDay[] = Array.from(
    itinerarySec?.querySelectorAll(".day") ?? [],
  ).map((dayEl) => {
    const dayTitle = cleanText(dayEl.querySelector("h3"));
    const rows = Array.from(dayEl.querySelectorAll("tbody tr")).map((tr) => {
      const cells = Array.from(tr.querySelectorAll("td"));
      return {
        time: cleanText(cells[0]),
        plan: cleanText(cells[1]),
      };
    });
    const foodPara = Array.from(dayEl.querySelectorAll("p")).find((p) =>
      /food/i.test(cleanText(p)),
    );
    return {
      dayTitle,
      rows: rows.filter((r) => r.time || r.plan),
      foodIdea: cleanText(foodPara).replace(/^food idea:\s*/i, "").trim(),
    };
  });

  // Transport notes
  const transportSec = findSectionByHeading(doc, /transport|road-trip|getting there/i);
  const transportNotes = Array.from(transportSec?.querySelectorAll("li") ?? [])
    .map((li) => cleanText(li))
    .filter(Boolean);

  // Local food
  const foodSec = findSectionByHeading(doc, /local food|what to taste|cuisine/i);
  const localFood: ParsedGuideFood[] = Array.from(foodSec?.querySelectorAll("tbody tr") ?? [])
    .map((tr) => {
      const cells = Array.from(tr.querySelectorAll("td"));
      const dish = cleanText(cells[0]);
      if (!dish) return null;
      return {
        dish,
        description: cleanText(cells[1]),
        whereToLook: cleanText(cells[2]),
      };
    })
    .filter((f): f is ParsedGuideFood => f !== null);

  // Best time to visit
  const seasonSec = findSectionByHeading(doc, /best time|season/i);
  const seasons: ParsedGuideSeason[] = Array.from(seasonSec?.querySelectorAll(".card") ?? [])
    .map((card) => {
      const season = cleanText(card.querySelector("h3"));
      if (!season) return null;
      return {
        season,
        tag: cleanText(card.querySelector(".tag")),
        description: cleanText(card.querySelector("p")),
      };
    })
    .filter((s): s is ParsedGuideSeason => s !== null);

  // Indicative budget
  const budgetSec = findSectionByHeading(doc, /budget|cost|estimate/i);
  const budgetRows: ParsedGuideBudgetRow[] = Array.from(
    budgetSec?.querySelectorAll("tbody tr") ?? [],
  )
    .map((tr) => {
      const cells = Array.from(tr.querySelectorAll("th, td"));
      const expense = cleanText(cells[0]);
      const range = cleanText(cells[1]);
      if (!expense && !range) return null;
      const isTotal =
        cells.some((c) => c.tagName.toLowerCase() === "th") || /total/i.test(expense);
      return { expense, range, isTotal };
    })
    .filter((r): r is ParsedGuideBudgetRow => r !== null);

  // Travel tips
  const tipsSec = findSectionByHeading(doc, /tips|safety|advisories/i);
  const travelTips = Array.from(tipsSec?.querySelectorAll("li") ?? [])
    .map((li) => cleanText(li))
    .filter(Boolean);

  return {
    title,
    eyebrow,
    description,
    destination: deriveDestination(title),
    startingLocation,
    distanceKm,
    estimatedDurationMinutes,
    budgetSummary,
    bestSeason,
    chips,
    attractions,
    itinerary,
    transportNotes,
    localFood,
    seasons,
    budgetRows,
    travelTips,
    suggestedCategory: detectCategory(`${title} ${chips.join(" ")} ${description}`),
    coverImage: heroImg,
  };
}

/**
 * Formats parsed guide details into a concise rich description for the live Road Trip card.
 */
export function buildGuideDescription(guide: ParsedRoadTripGuide): string {
  const parts: string[] = [];
  if (guide.description) parts.push(guide.description);
  if (guide.bestSeason) parts.push(`Best season: ${guide.bestSeason}.`);
  if (guide.budgetSummary) parts.push(`Indicative budget: ${guide.budgetSummary} per person.`);
  if (guide.itinerary.length > 0) {
    parts.push(
      `Itinerary: ${guide.itinerary.map((d) => d.dayTitle).join(" | ")}.`,
    );
  }
  return parts.join(" ").slice(0, 1180);
}
