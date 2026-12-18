import type { PlaceLite } from "./places.functions";
import type { TourCategory } from "./tour-route";

export type TravelSeason = "winter" | "summer" | "monsoon" | "festive";

export type TourGroupType = "couples" | "family" | "bachelor" | "school";

export type SeasonalMeta = {
  id: TravelSeason;
  label: string;
  months: string;
  badge: string;
  tagline: string;
};

export type TourGroupMeta = {
  id: TourGroupType;
  label: string;
  shortLabel: string;
  tagline: string;
  accentClass: string;
  dotClass: string;
};

export type TourItineraryDay = {
  day: string;
  title: string;
  desc: string;
};

export type SeasonalTourPlan = {
  id: string;
  season: TravelSeason;
  category: TourGroupType;
  title: string;
  region: string;
  destinationQuery: string;
  days: number;
  nights: number;
  priceInr: number;
  priceUnit: string;
  unitNoun: string;
  defaultQty: number;
  windowLabel: string;
  groupFit: string;
  evReady: boolean;
  parkingVerified: boolean;
  hotelIncluded: boolean;
  recommendedTourCategories: TourCategory[];
  /** Ordered list of all places included in this tour; last stop is the final destination. */
  stops: PlaceLite[];
  highlights: string[];
  itinerary: TourItineraryDay[];
  isAdminCustom?: boolean;
};

export const NAMMA_SPOT_ORIGIN = "https://godinexus.com";
export const NAMMA_SPOT_APP_SCHEME = "nammaspot://";

/** Returns the canonical share URL locked to godinexus.com / Namma Spot app. */
export function getTourShareUrl(tourId: string): string {
  return `${NAMMA_SPOT_ORIGIN}/seasonal-tour/${encodeURIComponent(tourId)}?source=share&app=godinexus`;
}

/** Returns the Android/Capacitor deep link to open a tour directly inside the app. */
export function getTourAppDeepLink(tourId: string): string {
  return `${NAMMA_SPOT_APP_SCHEME}seasonal-tour/${encodeURIComponent(tourId)}`;
}

export function getTourShareText(tour: SeasonalTourPlan): string {
  return `Explore "${tour.title}" (${tour.days}D/${tour.nights}N in ${tour.region}) on Namma Spot. Open exclusively on godinexus.com or the Namma Spot app:`;
}

/** Checks whether the tour is opened on godinexus.com, inside the Namma Spot app/WebView, or an authorized preview/local host. */
export function isAllowedTourHost(): boolean {
  if (typeof window === "undefined") return true;
  const win = window as typeof window & {
    Capacitor?: { isNativePlatform?: () => boolean };
  };
  if (win.Capacitor?.isNativePlatform?.()) return true;

  const protocol = window.location.protocol.toLowerCase();
  if (protocol === "capacitor:" || protocol === "ionic:" || protocol === "file:") {
    return true;
  }

  // Android WebView user-agent check in case Capacitor bridge initializes slightly after mount
  const ua = typeof navigator !== "undefined" ? navigator.userAgent : "";
  if (/;\s*wv\)/i.test(ua)) return true;

  const host = window.location.hostname.toLowerCase();
  if (
    host === "godinexus.com" ||
    host.endsWith(".godinexus.com") ||
    host === "localhost" ||
    host === "127.0.0.1" ||
    host.startsWith("192.168.") ||
    host.startsWith("10.") ||
    host.endsWith(".lovable.app") ||
    host.endsWith(".lovableproject.com") ||
    host.endsWith(".hostingersite.com")
  ) {
    return true;
  }

  // Only enforce the external-host lock on explicitly shared links opened outside godinexus.com
  const params = new URLSearchParams(window.location.search);
  return params.get("source") !== "share";
}

/** Shares a tour link locked strictly to godinexus.com / Namma Spot app. Returns 'shared' | 'copied' | 'failed'. */
export async function shareTourPlan(
  tour: SeasonalTourPlan,
): Promise<"shared" | "copied" | "failed"> {
  const url = getTourShareUrl(tour.id);
  const text = getTourShareText(tour);
  try {
    if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
      await navigator.share({
        title: `${tour.title} — Namma Spot`,
        text,
        url,
      });
      return "shared";
    }
  } catch (err) {
    if (err instanceof Error && err.name === "AbortError") {
      return "failed";
    }
  }
  try {
    if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(`${text} ${url}`);
      return "copied";
    }
  } catch {
    // ignore clipboard fallback error
  }
  return "failed";
}

export type SeasonalTourAction = {
  mode: "build" | "search";
  tour: SeasonalTourPlan;
};

const SEASONAL_TOUR_HANDOFF_KEY = "namma_spot_seasonal_tour_handoff_v1";

export function saveSeasonalTourAction(action: SeasonalTourAction): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(SEASONAL_TOUR_HANDOFF_KEY, JSON.stringify(action));
  } catch {
    // Ignore restricted WebView storage errors.
  }
}

export function consumeSeasonalTourAction(): SeasonalTourAction | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.sessionStorage.getItem(SEASONAL_TOUR_HANDOFF_KEY);
    if (!raw) return null;
    window.sessionStorage.removeItem(SEASONAL_TOUR_HANDOFF_KEY);
    return JSON.parse(raw) as SeasonalTourAction;
  } catch {
    return null;
  }
}

function makeStop(
  id: string,
  name: string,
  address: string,
  lat: number,
  lng: number,
  primaryType: string,
  rating = 4.6,
): PlaceLite {
  return {
    id: `seasonal-${id}`,
    name,
    address,
    lat,
    lng,
    rating,
    primaryType,
  };
}

export const SEASON_OPTIONS: SeasonalMeta[] = [
  {
    id: "winter",
    label: "Winter",
    months: "Dec–Jan",
    badge: "Peak Season",
    tagline: "Christmas, New Year Eve & Sankranti escapes across hills, beaches & heritage",
  },
  {
    id: "summer",
    label: "Summer",
    months: "Apr–Jun",
    badge: "Cool Hills",
    tagline: "High-altitude retreats, misty tea estates & adventure camps",
  },
  {
    id: "monsoon",
    label: "Monsoon",
    months: "Jul–Sep",
    badge: "Lush & Misty",
    tagline: "Waterfalls, Western Ghats coffee drives & rainforest excursions",
  },
  {
    id: "festive",
    label: "Festive",
    months: "Oct–Nov",
    badge: "Dasara & Diwali",
    tagline: "Illuminated palaces, post-monsoon skies & cultural circuits",
  },
];

export const TOUR_GROUP_OPTIONS: TourGroupMeta[] = [
  {
    id: "couples",
    label: "Couples",
    shortLabel: "Couples",
    tagline: "Misty hills, boutique stays & private sunsets",
    accentClass: "border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-300",
    dotClass: "bg-rose-500",
  },
  {
    id: "family",
    label: "Family Tours",
    shortLabel: "Family",
    tagline: "Relaxed pace, heritage & scenic backwaters",
    accentClass: "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
    dotClass: "bg-emerald-500",
  },
  {
    id: "bachelor",
    label: "Bachelor Parties",
    shortLabel: "Bachelor",
    tagline: "Beach bonfires, NYE vibes & group adventure",
    accentClass: "border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300",
    dotClass: "bg-amber-500",
  },
  {
    id: "school",
    label: "School Outings",
    shortLabel: "School",
    tagline: "Safe group buses, UNESCO heritage & eco-learning",
    accentClass: "border-indigo-500/40 bg-indigo-500/10 text-indigo-700 dark:text-indigo-300",
    dotClass: "bg-indigo-500",
  },
];

export function detectCurrentSeason(date: Date = new Date()): TravelSeason {
  const month = date.getMonth();
  if (month === 11 || month <= 2) return "winter";
  if (month >= 3 && month <= 5) return "summer";
  if (month >= 6 && month <= 8) return "monsoon";
  return "festive";
}

export const SEASONAL_TOUR_PLANS: SeasonalTourPlan[] = [
  // ---- WINTER (DEC–JAN) ----
  {
    id: "munnar-alleppey-winter-couple",
    season: "winter",
    category: "couples",
    title: "Munnar & Alleppey Misty Escape",
    region: "Kerala",
    destinationQuery: "Munnar, Kerala",
    days: 4,
    nights: 3,
    priceInr: 18500,
    priceUnit: "per couple",
    unitNoun: "couple",
    defaultQty: 1,
    windowLabel: "Dec 20 – Jan 18",
    groupFit: "2 Adults (Private)",
    evReady: true,
    parkingVerified: true,
    hotelIncluded: true,
    recommendedTourCategories: ["hill_stations", "waterfalls", "famous"],
    stops: [
      makeStop("eravikulam", "Eravikulam National Park", "Munnar, Kerala", 10.2007, 77.0566, "National Park", 4.7),
      makeStop("munnar-tea-museum", "Tata Tea Museum", "Nullatanni, Munnar, Kerala", 10.0956, 77.0595, "Museum", 4.5),
      makeStop("mattupetty-dam", "Mattupetty Dam", "Mattupetty, Munnar, Kerala", 10.1066, 77.1235, "Viewpoint", 4.5),
      makeStop("kolukkumalai", "Kolukkumalai Tea Estate", "Suryanelli, Munnar, Kerala", 10.0793, 77.2206, "Hill Station", 4.8),
      makeStop("alleppey-backwaters", "Alleppey Backwaters Finishing Point", "Alappuzha, Kerala", 9.5004, 76.3496, "Backwaters", 4.7),
    ],
    highlights: [
      "Private tea-estate veranda stay",
      "Kolukkumalai sunrise & candlelight dinner",
      "Private 1BR Alleppey houseboat cruise",
    ],
    itinerary: [
      { day: "Day 1", title: "Scenic Drive to Munnar", desc: "Check in with mapped EV & cafe rest stops along NH-44." },
      { day: "Day 2", title: "Eravikulam & Tea Gardens", desc: "Sunrise jeep viewpoint, spice walk & cozy hill-view dinner." },
      { day: "Day 3", title: "Alleppey Private Houseboat", desc: "Noon check-in for a calm Kerala backwater cruise." },
      { day: "Day 4", title: "Morning Mist & Return", desc: "Breakfast on deck and relaxed drive back." },
    ],
  },
  {
    id: "coorg-kabini-winter-couple",
    season: "winter",
    category: "couples",
    title: "Coorg & Kabini Coffee Retreat",
    region: "Karnataka",
    destinationQuery: "Madikeri, Coorg",
    days: 3,
    nights: 2,
    priceInr: 14900,
    priceUnit: "per couple",
    unitNoun: "couple",
    defaultQty: 1,
    windowLabel: "Dec 20 – Jan 31",
    groupFit: "2 Adults (Private)",
    evReady: true,
    parkingVerified: true,
    hotelIncluded: true,
    recommendedTourCategories: ["hill_stations", "waterfalls"],
    stops: [
      makeStop("abbey-falls", "Abbey Falls", "Madikeri, Kodagu, Karnataka", 12.4572, 75.7164, "Waterfall", 4.5),
      makeStop("rajas-seat", "Raja's Seat", "Stuart Hill, Madikeri, Karnataka", 12.4151, 75.7368, "Viewpoint", 4.5),
      makeStop("mandalpatti", "Mandalpatti Viewpoint", "Kodagu, Karnataka", 12.5484, 75.7003, "Hill Station", 4.7),
      makeStop("dubare-camp", "Dubare Elephant Camp", "Kushalnagar, Kodagu, Karnataka", 12.3712, 75.9022, "Eco Camp", 4.4),
      makeStop("kabini-backwaters", "Kabini Backwaters", "Karapura, Mysuru, Karnataka", 11.9333, 76.2564, "Wildlife Sanctuary", 4.7),
    ],
    highlights: [
      "Boutique coffee plantation villa",
      "Mandalpatti golden-hour ridge",
      "Kabini backwater wildlife boat safari",
    ],
    itinerary: [
      { day: "Day 1", title: "Madikeri Estate Check-in", desc: "Smooth expressway drive with Mysuru EV hubs & bonfire evening." },
      { day: "Day 2", title: "Abbey Falls & Mandalpatti", desc: "Scenic jeep climb and authentic Kodava dinner." },
      { day: "Day 3", title: "Kabini Safari & Return", desc: "Morning boat safari followed by scenic return drive." },
    ],
  },
  {
    id: "kerala-backwaters-winter-family",
    season: "winter",
    category: "family",
    title: "Kerala Backwaters & Thekkady Loop",
    region: "Kerala",
    destinationQuery: "Alleppey, Kerala",
    days: 5,
    nights: 4,
    priceInr: 12800,
    priceUnit: "per person",
    unitNoun: "traveler",
    defaultQty: 4,
    windowLabel: "Dec 20 – Jan 28",
    groupFit: "4–12 Members (All Ages)",
    evReady: true,
    parkingVerified: true,
    hotelIncluded: true,
    recommendedTourCategories: ["famous", "hill_stations", "waterfalls"],
    stops: [
      makeStop("munnar-echo-point", "Echo Point Munnar", "Munnar, Kerala", 10.1235, 77.1528, "Scenic Spot", 4.4),
      makeStop("periyar-lake", "Periyar Wildlife Sanctuary", "Thekkady, Kumily, Kerala", 9.6031, 77.1615, "Wildlife Sanctuary", 4.6),
      makeStop("kumarakom-bird", "Kumarakom Bird Sanctuary", "Kumarakom, Kerala", 9.6274, 76.4285, "Bird Sanctuary", 4.5),
      makeStop("alleppey-houseboat", "Alleppey Backwaters Jetty", "Alappuzha, Kerala", 9.5004, 76.3496, "Backwaters", 4.7),
      makeStop("fort-kochi", "Fort Kochi Beach", "Fort Kochi, Kerala", 9.9658, 76.2421, "Heritage Coast", 4.6),
    ],
    highlights: [
      "Kid & senior-friendly sightseeing pace",
      "Full-day Alleppey houseboat stay",
      "Periyar wildlife boat & Kathakali show",
    ],
    itinerary: [
      { day: "Day 1", title: "Kochi to Munnar Drive", desc: "Waterfall stops and family mountain resort check-in." },
      { day: "Day 2", title: "Tea Museum & Mattupetty", desc: "Gentle viewpoints suitable for kids and grandparents." },
      { day: "Day 3", title: "Thekkady Spice & Culture", desc: "Spice plantation tour and evening Kathakali show." },
      { day: "Day 4", title: "Alleppey Backwaters", desc: "Calm canal cruise with freshly prepared family meals." },
      { day: "Day 5", title: "Kochi & Return", desc: "Jew Town souvenir walk and departure." },
    ],
  },
  {
    id: "mysuru-ooty-winter-family",
    season: "winter",
    category: "family",
    title: "Mysuru, Ooty & Coonoor Heritage",
    region: "Karnataka & Tamil Nadu",
    destinationQuery: "Ooty, Tamil Nadu",
    days: 4,
    nights: 3,
    priceInr: 9600,
    priceUnit: "per person",
    unitNoun: "traveler",
    defaultQty: 4,
    windowLabel: "All Dec – Jan",
    groupFit: "4–10 Members (Family SUV)",
    evReady: true,
    parkingVerified: true,
    hotelIncluded: true,
    recommendedTourCategories: ["hill_stations", "famous", "temples"],
    stops: [
      makeStop("mysuru-palace", "Mysuru Palace", "Sayyaji Rao Rd, Mysuru, Karnataka", 12.3052, 76.6552, "Heritage Palace", 4.7),
      makeStop("bandipur", "Bandipur Tiger Reserve", "Bandipur, Karnataka", 11.6664, 76.6292, "National Park", 4.6),
      makeStop("ooty-botanical", "Government Botanical Garden", "Ooty, Tamil Nadu", 11.4189, 76.7114, "Botanical Garden", 4.5),
      makeStop("doddabetta", "Doddabetta Peak", "Ooty, Tamil Nadu", 11.4008, 76.7358, "Mountain Peak", 4.5),
      makeStop("sims-park-coonoor", "Sim's Park Coonoor", "Coonoor, Tamil Nadu", 11.3536, 76.7959, "Hill Park", 4.5),
    ],
    highlights: [
      "Mysuru Palace evening illumination",
      "Nilgiri Heritage Toy Train ride",
      "Bandipur forest scenic corridor",
    ],
    itinerary: [
      { day: "Day 1", title: "Mysuru Palace & Gardens", desc: "Expressway drive, palace tour, and Brindavan fountain." },
      { day: "Day 2", title: "Bandipur to Ooty Lake", desc: "Forest drive, Botanical Gardens & evening boating." },
      { day: "Day 3", title: "Coonoor Toy Train", desc: "Classic mountain rail ride, tea tasting & Sim’s Park." },
      { day: "Day 4", title: "Doddabetta & Return", desc: "Crisp morning valley views and drive home." },
    ],
  },
  {
    id: "north-goa-winter-bachelor",
    season: "winter",
    category: "bachelor",
    title: "North Goa NYE Pool Villa & Beach Bash",
    region: "Goa",
    destinationQuery: "Baga Beach, North Goa",
    days: 4,
    nights: 3,
    priceInr: 13500,
    priceUnit: "per person",
    unitNoun: "friend",
    defaultQty: 6,
    windowLabel: "Dec 22 – Jan 15",
    groupFit: "6–14 Friends (Private Villa)",
    evReady: true,
    parkingVerified: true,
    hotelIncluded: true,
    recommendedTourCategories: ["famous"],
    stops: [
      makeStop("fort-aguada", "Fort Aguada", "Sinquerim, Candolim, Goa", 15.4926, 73.7736, "Historic Fort", 4.5),
      makeStop("baga-beach", "Baga Beach", "Baga, North Goa", 15.5553, 73.7517, "Beach", 4.5),
      makeStop("anjuna-beach", "Anjuna Beach", "Anjuna, North Goa", 15.5736, 73.7407, "Beach", 4.5),
      makeStop("chapora-fort", "Chapora Fort & Vagator Cliff", "Vagator, North Goa", 15.6063, 73.7366, "Sunset Fort", 4.6),
      makeStop("assagao", "Assagao Cafe Strip", "Assagao, North Goa", 15.5955, 73.7755, "Dining Hub", 4.7),
    ],
    highlights: [
      "Private pool villa near Vagator/Anjuna",
      "Sunset catamaran cruise & water sports",
      "Verified scooter & group parking pins",
    ],
    itinerary: [
      { day: "Day 1", title: "Villa Check-in & Vagator Sunset", desc: "Poolside welcome and cliffside sunset shacks." },
      { day: "Day 2", title: "Water Sports & Club Crawl", desc: "Parasailing, Fort Aguada & top coastal clubs." },
      { day: "Day 3", title: "Catamaran Cruise & Gala Night", desc: "Afternoon sea cruise and beach bonfire party." },
      { day: "Day 4", title: "Assagao Brunch & Return", desc: "Late recovery brunch and checkout." },
    ],
  },
  {
    id: "gokarna-dandeli-winter-bachelor",
    season: "winter",
    category: "bachelor",
    title: "Gokarna Beach & Dandeli Rafting Squad",
    region: "Karnataka",
    destinationQuery: "Gokarna, Karnataka",
    days: 3,
    nights: 2,
    priceInr: 8400,
    priceUnit: "per person",
    unitNoun: "friend",
    defaultQty: 6,
    windowLabel: "All Dec – Jan",
    groupFit: "6–16 Friends (Tempo / Cars)",
    evReady: true,
    parkingVerified: true,
    hotelIncluded: true,
    recommendedTourCategories: ["waterfalls", "famous"],
    stops: [
      makeStop("dandeli-rafting", "Kali River Rafting Point", "Dandeli, Uttara Kannada, Karnataka", 15.2465, 74.6186, "Adventure Sports", 4.6),
      makeStop("mirjan-fort", "Mirjan Fort", "Kumta, Uttara Kannada, Karnataka", 14.4872, 74.4184, "Historic Fort", 4.6),
      makeStop("kudle-beach", "Kudle Beach", "Gokarna, Karnataka", 14.5305, 74.3168, "Beach", 4.6),
      makeStop("om-beach", "Om Beach", "Gokarna, Karnataka", 14.5194, 74.3227, "Beach", 4.6),
    ],
    highlights: [
      "Kali River white-water rafting",
      "Kudle & Om Beach cliffside sunset cafes",
      "Jungle camp bonfire & DJ night",
    ],
    itinerary: [
      { day: "Day 1", title: "Dandeli Rafting & Jungle Camp", desc: "River rapids, kayaking, zip-line & evening bonfire." },
      { day: "Day 2", title: "Gokarna 5-Beach Trail", desc: "Explore Kudle & Om beaches with sunset shack session." },
      { day: "Day 3", title: "Mirjan Fort & Return", desc: "Morning swim, heritage fort stop & return drive." },
    ],
  },
  {
    id: "hampi-badami-winter-school",
    season: "winter",
    category: "school",
    title: "Hampi & Badami UNESCO Heritage Study",
    region: "Karnataka",
    destinationQuery: "Hampi, Karnataka",
    days: 3,
    nights: 2,
    priceInr: 4800,
    priceUnit: "per student",
    unitNoun: "student",
    defaultQty: 40,
    windowLabel: "Dec 18 – Jan 31",
    groupFit: "30–120 Students + Teachers",
    evReady: false,
    parkingVerified: true,
    hotelIncluded: true,
    recommendedTourCategories: ["famous", "temples"],
    stops: [
      makeStop("vittala-temple", "Vittala Temple Stone Chariot", "Hampi, Karnataka", 15.3422, 76.4754, "UNESCO Heritage", 4.8),
      makeStop("lotus-mahal", "Lotus Mahal", "Hampi, Karnataka", 15.3186, 76.4694, "Heritage Monument", 4.7),
      makeStop("tungabhadra-dam", "Tungabhadra Dam", "Hosapete, Karnataka", 15.2633, 76.3338, "Hydroelectric Dam", 4.5),
      makeStop("pattadakal", "Pattadakal UNESCO Temples", "Pattadakal, Bagalkot, Karnataka", 15.9482, 75.8165, "UNESCO Heritage", 4.7),
      makeStop("badami-caves", "Badami Cave Temples", "Badami, Bagalkot, Karnataka", 15.9186, 75.6852, "Cave Temples", 4.7),
    ],
    highlights: [
      "ASI-certified history storytellers",
      "45-seater coach parking pre-mapped",
      "Hygienic veg buffet & 1:12 chaperone stays",
    ],
    itinerary: [
      { day: "Day 1", title: "Hampi Vittala Stone Chariot", desc: "Musical pillars acoustics session & Lotus Mahal study." },
      { day: "Day 2", title: "Badami Caves & Pattadakal", desc: "Chalukyan rock-cut architecture field quiz." },
      { day: "Day 3", title: "Tungabhadra Dam & Return", desc: "Hydroelectric science stop & tracked return bus." },
    ],
  },
  {
    id: "mysuru-srirangapatna-winter-school",
    season: "winter",
    category: "school",
    title: "Mysuru, Srirangapatna & Bird Sanctuary",
    region: "Karnataka",
    destinationQuery: "Mysuru Palace, Mysuru",
    days: 2,
    nights: 1,
    priceInr: 3200,
    priceUnit: "per student",
    unitNoun: "student",
    defaultQty: 45,
    windowLabel: "Dec 15 – Jan 31",
    groupFit: "35–150 Students (Grades 5–12)",
    evReady: true,
    parkingVerified: true,
    hotelIncluded: true,
    recommendedTourCategories: ["famous", "temples"],
    stops: [
      makeStop("ranganathittu", "Ranganathittu Bird Sanctuary", "Srirangapatna, Karnataka", 12.4244, 76.6563, "Bird Sanctuary", 4.6),
      makeStop("tipu-palace", "Tipu Sultan Summer Palace", "Daria Daulat Bagh, Srirangapatna", 12.4203, 76.6976, "History Museum", 4.5),
      makeStop("mysuru-palace-school", "Mysuru Palace", "Sayyaji Rao Rd, Mysuru, Karnataka", 12.3052, 76.6552, "Heritage Palace", 4.7),
      makeStop("mysuru-zoo", "Sri Chamarajendra Zoological Gardens", "Mysuru, Karnataka", 12.3022, 76.6641, "Conservation Zoo", 4.6),
    ],
    highlights: [
      "Ranganathittu winter migratory birds",
      "Tipu Sultan Summer Palace history",
      "Dedicated school bus parking & first-aid",
    ],
    itinerary: [
      { day: "Day 1", title: "Srirangapatna & Bird Sanctuary", desc: "Anglo-Mysore history talk & guided boat study." },
      { day: "Day 2", title: "Mysuru Palace, Zoo & Return", desc: "Conservation walk & timely evening drop." },
    ],
  },

  // ---- SUMMER (APR–JUN) ----
  {
    id: "kodaikanal-summer-couple",
    season: "summer",
    category: "couples",
    title: "Kodaikanal Pine Mist & Lake Retreat",
    region: "Tamil Nadu",
    destinationQuery: "Kodaikanal, Tamil Nadu",
    days: 3,
    nights: 2,
    priceInr: 15800,
    priceUnit: "per couple",
    unitNoun: "couple",
    defaultQty: 1,
    windowLabel: "Apr – Jun",
    groupFit: "2 Adults (Private)",
    evReady: true,
    parkingVerified: true,
    hotelIncluded: true,
    recommendedTourCategories: ["hill_stations", "waterfalls"],
    stops: [
      makeStop("silver-cascade", "Silver Cascade Falls", "Kodaikanal, Tamil Nadu", 10.2491, 77.5236, "Waterfall", 4.4),
      makeStop("coakers-walk", "Coaker's Walk", "Kodaikanal, Tamil Nadu", 10.2297, 77.4937, "Viewpoint", 4.5),
      makeStop("pillar-rocks", "Pillar Rocks Viewpoint", "Kodaikanal, Tamil Nadu", 10.2102, 77.4682, "Hill Viewpoint", 4.5),
      makeStop("kodaikanal-lake", "Kodaikanal Lake", "Kodaikanal, Tamil Nadu", 10.2345, 77.4861, "Hill Lake", 4.6),
    ],
    highlights: ["Cool 18°C pine forest cottage", "Kodai Lake boating & Coaker’s Walk", "EV fast chargers on NH-44"],
    itinerary: [
      { day: "Day 1", title: "Pine Forest Check-in", desc: "Cool mountain climb and cozy bonfire evening." },
      { day: "Day 2", title: "Pillar Rocks & Lakeside", desc: "Viewpoints, Guna Caves & homemade chocolate cafes." },
      { day: "Day 3", title: "Valley Morning & Return", desc: "Relaxed breakfast and scenic return." },
    ],
  },
  {
    id: "shimla-manali-summer-family",
    season: "summer",
    category: "family",
    title: "Shimla, Kullu & Manali Summer Escape",
    region: "Himachal Pradesh",
    destinationQuery: "Manali, Himachal Pradesh",
    days: 5,
    nights: 4,
    priceInr: 16900,
    priceUnit: "per person",
    unitNoun: "traveler",
    defaultQty: 4,
    windowLabel: "Apr – Jun",
    groupFit: "4–10 Members",
    evReady: true,
    parkingVerified: true,
    hotelIncluded: true,
    recommendedTourCategories: ["hill_stations", "famous", "temples"],
    stops: [
      makeStop("shimla-ridge", "The Ridge Shimla", "Mall Rd, Shimla, Himachal Pradesh", 31.1048, 77.1734, "Hill Station", 4.7),
      makeStop("kufri", "Kufri Fun World & Peak", "Kufri, Himachal Pradesh", 31.0979, 77.2678, "Mountain View", 4.4),
      makeStop("hadimba-temple", "Hidimba Devi Temple", "Manali, Himachal Pradesh", 32.2484, 77.1809, "Heritage Temple", 4.7),
      makeStop("solang-valley", "Solang Valley", "Manali, Himachal Pradesh", 32.3161, 77.1574, "Snow Valley", 4.7),
    ],
    highlights: ["Atal Tunnel & Solang Valley snow play", "Apple orchard family resort", "Mountain SUV & verified stays"],
    itinerary: [
      { day: "Day 1", title: "Shimla Ridge Arrival", desc: "Pine valley drive & Mall Road stroll." },
      { day: "Day 2", title: "Kufri to Manali", desc: "Scenic Beas river valley drive." },
      { day: "Day 3", title: "Solang Valley & Atal Tunnel", desc: "Cable car ride and snow views for all ages." },
      { day: "Day 4", title: "Hadimba Temple & Cafes", desc: "Cedar forest temple walk and local cuisine." },
      { day: "Day 5", title: "Departure Transfer", desc: "Comfortable drop to Chandigarh." },
    ],
  },
  {
    id: "rishikesh-summer-bachelor",
    season: "summer",
    category: "bachelor",
    title: "Rishikesh Rafting & Riverside Camp",
    region: "Uttarakhand",
    destinationQuery: "Rishikesh, Uttarakhand",
    days: 4,
    nights: 3,
    priceInr: 11200,
    priceUnit: "per person",
    unitNoun: "friend",
    defaultQty: 6,
    windowLabel: "Apr – Jun",
    groupFit: "6–14 Friends",
    evReady: false,
    parkingVerified: true,
    hotelIncluded: true,
    recommendedTourCategories: ["waterfalls", "famous"],
    stops: [
      makeStop("shivpuri-rafting", "Shivpuri Rafting Point", "Shivpuri, Rishikesh, Uttarakhand", 30.1369, 78.3894, "Rafting Hub", 4.7),
      makeStop("neer-garh", "Neer Garh Waterfall", "Tapovan, Rishikesh, Uttarakhand", 30.1419, 78.3347, "Waterfall", 4.5),
      makeStop("laxman-jhula", "Tapovan & Laxman Jhula", "Rishikesh, Uttarakhand", 30.1265, 78.3298, "Riverside Cafes", 4.6),
      makeStop("triveni-ghat", "Triveni Ghat", "Rishikesh, Uttarakhand", 30.1033, 78.2994, "Ganga Aarti", 4.7),
    ],
    highlights: ["16 km Ganga Grade-III rafting", "Cliff jumping & riverside camp", "Tapovan sunset cafe hop"],
    itinerary: [
      { day: "Day 1", title: "Shivpuri Camp & Ganga Aarti", desc: "Camp check-in and riverside acoustic evening." },
      { day: "Day 2", title: "White-Water Rafting", desc: "16 km rapids run and Tapovan cafe crawl." },
      { day: "Day 3", title: "Waterfall Trek & Bonfire", desc: "Neer Garh waterfall dip and group party." },
      { day: "Day 4", title: "Morning Checkout", desc: "Relaxed breakfast and departure." },
    ],
  },
  {
    id: "nilgiris-summer-school",
    season: "summer",
    category: "school",
    title: "Ooty & Mudumalai Eco-Biology Camp",
    region: "Tamil Nadu",
    destinationQuery: "Mudumalai National Park, Ooty",
    days: 3,
    nights: 2,
    priceInr: 4600,
    priceUnit: "per student",
    unitNoun: "student",
    defaultQty: 40,
    windowLabel: "Apr – May",
    groupFit: "30–100 Students",
    evReady: true,
    parkingVerified: true,
    hotelIncluded: true,
    recommendedTourCategories: ["hill_stations", "famous"],
    stops: [
      makeStop("mudumalai", "Mudumalai Tiger Reserve", "Theppakadu, Nilgiris, Tamil Nadu", 11.5924, 76.5656, "Wildlife Sanctuary", 4.6),
      makeStop("pykara-falls", "Pykara Waterfalls & Lake", "Pykara, Ooty, Tamil Nadu", 11.4622, 76.5979, "Waterfall", 4.5),
      makeStop("ooty-tea-factory", "Ooty Tea Factory & Museum", "Doddabetta Rd, Ooty, Tamil Nadu", 11.4046, 76.7267, "Educational Museum", 4.4),
      makeStop("coonoor-station", "Coonoor Heritage Railway Station", "Coonoor, Tamil Nadu", 11.3446, 76.7931, "UNESCO Railway", 4.6),
    ],
    highlights: ["Botanical garden taxonomy walk", "Mudumalai conservation talk", "Safe dorms & bus parking"],
    itinerary: [
      { day: "Day 1", title: "Mudumalai Eco-Drive", desc: "Biodiversity briefing and Ooty campus check-in." },
      { day: "Day 2", title: "Botany & Astronomy Night", desc: "Tea factory demo & clear-sky telescope session." },
      { day: "Day 3", title: "Toy Train & Return", desc: "Heritage engineering talk and tracked bus return." },
    ],
  },

  // ---- MONSOON (JUL–SEP) ----
  {
    id: "chikmagalur-monsoon-couple",
    season: "monsoon",
    category: "couples",
    title: "Chikmagalur Mist & Coffee Retreat",
    region: "Karnataka",
    destinationQuery: "Chikmagalur, Karnataka",
    days: 3,
    nights: 2,
    priceInr: 13800,
    priceUnit: "per couple",
    unitNoun: "couple",
    defaultQty: 1,
    windowLabel: "Jul – Sep",
    groupFit: "2 Adults (Private)",
    evReady: true,
    parkingVerified: true,
    hotelIncluded: true,
    recommendedTourCategories: ["hill_stations", "waterfalls"],
    stops: [
      makeStop("mullayanagiri", "Mullayanagiri Peak", "Chikmagalur, Karnataka", 13.3909, 75.7213, "Mountain Peak", 4.7),
      makeStop("jhari-falls", "Jhari Waterfalls", "Chikmagalur, Karnataka", 13.4167, 75.7536, "Waterfall", 4.6),
      makeStop("baba-budangiri", "Baba Budangiri", "Chikmagalur, Karnataka", 13.4375, 75.7647, "Hill Range", 4.6),
      makeStop("coffee-museum-ckm", "Coffee Museum Chikmagalur", "Dasarahalli, Chikmagalur, Karnataka", 13.3372, 75.7885, "Museum", 4.5),
    ],
    highlights: ["Mullayanagiri cloud deck", "Private estate filter coffee tasting", "NH-75 EV fast chargers"],
    itinerary: [
      { day: "Day 1", title: "Monsoon Ghat Drive", desc: "Malnad lunch and mist-deck estate check-in." },
      { day: "Day 2", title: "Baba Budangiri & Falls", desc: "4x4 jeep to Jhari waterfalls & fireplace dinner." },
      { day: "Day 3", title: "Coffee Roastery & Return", desc: "Fresh estate beans & scenic drive home." },
    ],
  },
  {
    id: "wayanad-monsoon-family",
    season: "monsoon",
    category: "family",
    title: "Wayanad & Athirappilly Falls Trip",
    region: "Kerala",
    destinationQuery: "Wayanad, Kerala",
    days: 4,
    nights: 3,
    priceInr: 11400,
    priceUnit: "per person",
    unitNoun: "traveler",
    defaultQty: 4,
    windowLabel: "Jul – Sep",
    groupFit: "4–10 Members",
    evReady: true,
    parkingVerified: true,
    hotelIncluded: true,
    recommendedTourCategories: ["waterfalls", "hill_stations", "famous"],
    stops: [
      makeStop("edakkal-caves", "Edakkal Caves", "Nenmeni, Wayanad, Kerala", 11.6269, 76.2344, "Heritage Caves", 4.5),
      makeStop("banasura-dam", "Banasura Sagar Dam", "Padinjarathara, Wayanad, Kerala", 11.6704, 75.9577, "Reservoir", 4.6),
      makeStop("pookode-lake", "Pookode Lake", "Vythiri, Wayanad, Kerala", 11.5425, 76.0273, "Hill Lake", 4.4),
      makeStop("athirappilly", "Athirappilly Waterfalls", "Athirappilly, Thrissur, Kerala", 10.2851, 76.5698, "Waterfall", 4.7),
    ],
    highlights: ["Banasura Sagar misty dam", "Athirappilly safe viewing decks", "Family resort with indoor games"],
    itinerary: [
      { day: "Day 1", title: "Bandipur to Wayanad", desc: "Lush monsoon canopy drive & resort check-in." },
      { day: "Day 2", title: "Banasura & Karlad Lake", desc: "Umbrella-friendly boardwalks & spice stops." },
      { day: "Day 3", title: "Athirappilly Waterfall", desc: "Safe family viewing of Kerala’s grandest falls." },
      { day: "Day 4", title: "Spice Market & Return", desc: "Fresh spice shopping & drive home." },
    ],
  },
  {
    id: "sakleshpur-monsoon-bachelor",
    season: "monsoon",
    category: "bachelor",
    title: "Sakleshpur & Coorg Rain Roadtrip",
    region: "Karnataka",
    destinationQuery: "Sakleshpur, Karnataka",
    days: 3,
    nights: 2,
    priceInr: 7900,
    priceUnit: "per person",
    unitNoun: "friend",
    defaultQty: 6,
    windowLabel: "Jul – Sep",
    groupFit: "6–14 Friends",
    evReady: true,
    parkingVerified: true,
    hotelIncluded: true,
    recommendedTourCategories: ["hill_stations", "waterfalls"],
    stops: [
      makeStop("manjarabad-fort", "Manjarabad Fort", "Sakleshpur, Hassan, Karnataka", 12.9182, 75.7582, "Star Fort", 4.5),
      makeStop("bisle-ghat", "Bisle Viewpoint", "Sakleshpur, Karnataka", 12.7244, 75.6894, "Ghat Viewpoint", 4.7),
      makeStop("mallalli-falls", "Mallalli Falls", "Somwarpet, Kodagu, Karnataka", 12.6904, 75.7579, "Waterfall", 4.6),
    ],
    highlights: ["4x4 mud-trail off-roading", "Private hillside villa with BBQ", "Manjarabad star-shaped fort"],
    itinerary: [
      { day: "Day 1", title: "Shiradi Ghat Convoy", desc: "Manjarabad fort mist walk & rain BBQ night." },
      { day: "Day 2", title: "Off-Roading & Waterfall Dip", desc: "Guided estate trails & bonfire lounge." },
      { day: "Day 3", title: "Estate Brunch & Return", desc: "Group photos & smooth drive back." },
    ],
  },
  {
    id: "agumbe-monsoon-school",
    season: "monsoon",
    category: "school",
    title: "Agumbe & Jog Falls Rainforest Study",
    region: "Karnataka",
    destinationQuery: "Jog Falls, Shivamogga",
    days: 3,
    nights: 2,
    priceInr: 4200,
    priceUnit: "per student",
    unitNoun: "student",
    defaultQty: 35,
    windowLabel: "Jul – Sep",
    groupFit: "30–80 Students",
    evReady: false,
    parkingVerified: true,
    hotelIncluded: true,
    recommendedTourCategories: ["waterfalls", "famous"],
    stops: [
      makeStop("sakrebailu", "Sakrebailu Elephant Camp", "Shivamogga, Karnataka", 13.8482, 75.5159, "Eco Camp", 4.5),
      makeStop("kuppalli", "Kuvempu Kuppalli Museum", "Thirthahalli, Shivamogga, Karnataka", 13.6056, 75.3182, "Literary Museum", 4.7),
      makeStop("agumbe-sunset", "Agumbe Rainforest Viewpoint", "Agumbe, Shivamogga, Karnataka", 13.5029, 75.0879, "Rainforest", 4.6),
      makeStop("jog-falls", "Jog Falls Viewpoint", "Sagara, Shivamogga, Karnataka", 14.2294, 74.8126, "Waterfall", 4.7),
    ],
    highlights: ["Western Ghats rainforest ecology talk", "Jog Falls safe viewing pavilion", "Sakrebailu Elephant Camp"],
    itinerary: [
      { day: "Day 1", title: "Sakrebailu Elephant Camp", desc: "Conservation session & Shivamogga hotel stay." },
      { day: "Day 2", title: "Jog Falls & Ecology Center", desc: "Hydrology & monsoon biodiversity workshop." },
      { day: "Day 3", title: "Kuppalli Museum & Return", desc: "Literary heritage visit & safe return." },
    ],
  },

  // ---- FESTIVE (OCT–NOV) ----
  {
    id: "udaipur-festive-couple",
    season: "festive",
    category: "couples",
    title: "Udaipur Diwali Lights & Lake Palace",
    region: "Rajasthan",
    destinationQuery: "Lake Pichola, Udaipur",
    days: 4,
    nights: 3,
    priceInr: 22900,
    priceUnit: "per couple",
    unitNoun: "couple",
    defaultQty: 1,
    windowLabel: "Oct – Nov",
    groupFit: "2 Adults (Private)",
    evReady: true,
    parkingVerified: true,
    hotelIncluded: true,
    recommendedTourCategories: ["famous", "temples"],
    stops: [
      makeStop("city-palace-udr", "City Palace Udaipur", "Old City, Udaipur, Rajasthan", 24.5764, 73.6835, "Heritage Palace", 4.7),
      makeStop("lake-pichola", "Lake Pichola Boating Point", "Udaipur, Rajasthan", 24.572, 73.679, "Lake", 4.7),
      makeStop("sajjangarh", "Sajjangarh Monsoon Palace", "Udaipur, Rajasthan", 24.5937, 73.6391, "Sunset Palace", 4.5),
      makeStop("fateh-sagar", "Fateh Sagar Lake", "Udaipur, Rajasthan", 24.6005, 73.6736, "Lake Promenade", 4.7),
    ],
    highlights: ["Lake Pichola lantern boat ride", "Illuminated Old City rooftop dining", "Heritage boutique haveli"],
    itinerary: [
      { day: "Day 1", title: "Lake Pichola Cruise", desc: "Heritage welcome & sunset lantern views." },
      { day: "Day 2", title: "City Palace & Bazaars", desc: "Craft lanes & candlelit courtyard dinner." },
      { day: "Day 3", title: "Badi Lake & Sajjangarh", desc: "Post-monsoon hills & sunset viewpoint." },
      { day: "Day 4", title: "Lakeside Departure", desc: "Breakfast & airport drop." },
    ],
  },
  {
    id: "mysuru-dasara-festive-family",
    season: "festive",
    category: "family",
    title: "Mysuru Dasara Royal Illumination",
    region: "Karnataka",
    destinationQuery: "Mysuru Palace, Mysuru",
    days: 3,
    nights: 2,
    priceInr: 8900,
    priceUnit: "per person",
    unitNoun: "traveler",
    defaultQty: 4,
    windowLabel: "Oct – Nov",
    groupFit: "4–12 Members",
    evReady: true,
    parkingVerified: true,
    hotelIncluded: true,
    recommendedTourCategories: ["famous", "temples"],
    stops: [
      makeStop("chamundi-hill", "Chamundeshwari Temple", "Chamundi Hill, Mysuru, Karnataka", 12.2724, 76.6708, "Hill Temple", 4.7),
      makeStop("mysuru-palace-dasara", "Mysuru Palace", "Sayyaji Rao Rd, Mysuru, Karnataka", 12.3052, 76.6552, "Heritage Palace", 4.7),
      makeStop("brindavan-gardens", "Brindavan Gardens", "KRS Dam, Mandya, Karnataka", 12.4217, 76.5728, "Gardens", 4.4),
    ],
    highlights: ["100,000-bulb palace illumination", "Chamundi Hill sunrise darshan", "Pre-mapped festive parking zones"],
    itinerary: [
      { day: "Day 1", title: "Palace Lighting Evening", desc: "Skip traffic with Namma Spot parking pins." },
      { day: "Day 2", title: "Chamundi Hill & Zoo", desc: "Family heritage loop & Mysore Pak tasting." },
      { day: "Day 3", title: "Ranganathittu & Return", desc: "Morning boat ride & expressway drive." },
    ],
  },
  {
    id: "goa-festive-bachelor",
    season: "festive",
    category: "bachelor",
    title: "Goa Post-Monsoon Squad & Dudhsagar",
    region: "Goa",
    destinationQuery: "Panaji, Goa",
    days: 4,
    nights: 3,
    priceInr: 10900,
    priceUnit: "per person",
    unitNoun: "friend",
    defaultQty: 6,
    windowLabel: "Oct – Nov",
    groupFit: "6–14 Friends",
    evReady: true,
    parkingVerified: true,
    hotelIncluded: true,
    recommendedTourCategories: ["waterfalls", "famous"],
    stops: [
      makeStop("dudhsagar", "Dudhsagar Falls Jeep Point", "Kulem, Goa", 15.3144, 74.3143, "Waterfall", 4.7),
      makeStop("fontainhas", "Fontainhas Latin Quarter", "Panaji, Goa", 15.4959, 73.8303, "Heritage Quarter", 4.6),
      makeStop("morjim-beach", "Morjim Beach", "Morjim, North Goa", 15.6317, 73.7336, "Beach", 4.6),
    ],
    highlights: ["Opening-season beach shacks", "Dudhsagar Falls 4x4 jeep trip", "Pool villa with private parking"],
    itinerary: [
      { day: "Day 1", title: "Morjim Sunset & Villa", desc: "Beach club dinner & squad pool night." },
      { day: "Day 2", title: "Dudhsagar Jeep Adventure", desc: "Post-monsoon falls & Panjim nightlife." },
      { day: "Day 3", title: "Water Sports & Live Music", desc: "Jet-skiing & Anjuna sundowner." },
      { day: "Day 4", title: "Brunch & Return", desc: "Relaxed checkout & return." },
    ],
  },
  {
    id: "hampi-festive-school",
    season: "festive",
    category: "school",
    title: "Hampi & Aihole Post-Monsoon Study",
    region: "Karnataka",
    destinationQuery: "Aihole, Karnataka",
    days: 3,
    nights: 2,
    priceInr: 4500,
    priceUnit: "per student",
    unitNoun: "student",
    defaultQty: 40,
    windowLabel: "Oct – Nov",
    groupFit: "30–120 Students",
    evReady: false,
    parkingVerified: true,
    hotelIncluded: true,
    recommendedTourCategories: ["famous", "temples"],
    stops: [
      makeStop("virupaksha", "Virupaksha Temple Hampi", "Hampi, Karnataka", 15.335, 76.46, "Heritage Temple", 4.8),
      makeStop("pattadakal-festive", "Pattadakal UNESCO Temples", "Pattadakal, Karnataka", 15.9482, 75.8165, "UNESCO Heritage", 4.7),
      makeStop("aihole", "Aihole Durga Temple Complex", "Aihole, Bagalkot, Karnataka", 16.0192, 75.8825, "Heritage Temple", 4.7),
    ],
    highlights: ["Green boulder valley weather", "Vijayanagara architecture workbook", "Dedicated coach parking bays"],
    itinerary: [
      { day: "Day 1", title: "Vittala Temple & Royal Area", desc: "History storytelling & stone chariot sketching." },
      { day: "Day 2", title: "Aihole & Pattadakal", desc: "Compare Dravidian & Nagara temple styles." },
      { day: "Day 3", title: "Coracle River Study", desc: "Tungabhadra geography talk & return." },
    ],
  },
];
