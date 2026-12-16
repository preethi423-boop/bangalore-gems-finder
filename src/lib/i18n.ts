import { useCallback, useEffect, useState } from "react";

export type LanguageCode = "en" | "kn" | "hi" | "te";

export type LanguageOption = {
  code: LanguageCode;
  shortLabel: string;
  label: string;
  nativeLabel: string;
};

export const LANGUAGES: LanguageOption[] = [
  { code: "en", shortLabel: "EN", label: "English", nativeLabel: "English" },
  { code: "kn", shortLabel: "KN", label: "Kannada", nativeLabel: "ಕನ್ನಡ" },
  { code: "hi", shortLabel: "HI", label: "Hindi", nativeLabel: "हिन्दी" },
  { code: "te", shortLabel: "TE", label: "Telugu", nativeLabel: "తెలుగు" },
];

export type HomeCopy = {
  greeting: string;
  heading: string;
  subtitle: string;
  searchPlaceholder: string;
  go: string;
  recentSearches: string;
  clearAll: string;
  suggestions: string;
  findingSuggestions: string;
  catFavourites: string;
  catNearMe: string;
  catFood: string;
  catHotels: string;
  catShopping: string;
  catParking: string;
  catEvCharging: string;
  catMustSee: string;
  catMore: string;
  nearbyPicks: string;
  nearbySubtitle: string;
  seeAll: string;
  showLess: string;
  viewDetails: string;
  saveTravelPlans: string;
  saveTravelSubtitle: string;
  openMaps: string;
  savedPlansCount: (n: number) => string;
  navHome: string;
  navExplore: string;
  navSaved: string;
  navProfile: string;
  findNearbyCta: string;
  emptyNearbyTitle: string;
  emptyNearbyDesc: string;
  loadingNearby: string;
  searchRange: string;
  satellite: string;
  normalMap: string;
  fullMap: string;
  exitFullMap: string;
  myLocation: string;
};

const DICTIONARY: Record<LanguageCode, HomeCopy> = {
  en: {
    greeting: "Hello!",
    heading: "Explore Your City",
    subtitle: "Discover more, travel better. Every journey starts with Namma-Spot",
    searchPlaceholder: "Search a place or nearby places...",
    go: "Go",
    recentSearches: "Recent searches",
    clearAll: "Clear all",
    suggestions: "Suggestions",
    findingSuggestions: "Finding suggestions…",
    catFavourites: "Favourites",
    catNearMe: "Near me",
    catFood: "Food",
    catHotels: "Hotels",
    catShopping: "Shopping",
    catParking: "Parking",
    catEvCharging: "EV Charging",
    catMustSee: "Must-See",
    catMore: "More",
    nearbyPicks: "Nearby Picks",
    nearbySubtitle: "Top spots around your location",
    seeAll: "See all",
    showLess: "Show less",
    viewDetails: "View Details",
    saveTravelPlans: "Save Your Travel Plans",
    saveTravelSubtitle: "Plan your next trip with ease",
    openMaps: "Open Maps",
    savedPlansCount: (n) => (n === 1 ? "1 saved plan" : `${n} saved plans`),
    navHome: "Home",
    navExplore: "Explore",
    navSaved: "Saved",
    navProfile: "Profile",
    findNearbyCta: "Discover spots near me",
    emptyNearbyTitle: "Explore places around you",
    emptyNearbyDesc:
      "Tap below to load top landmarks, restaurants, hotels, parking, and EV stations near your location — or search any place across India.",
    loadingNearby: "Finding top spots around you…",
    searchRange: "Search range",
    satellite: "Satellite",
    normalMap: "Normal",
    fullMap: "Full map",
    exitFullMap: "Show sheet",
    myLocation: "Current location",
  },
  kn: {
    greeting: "ನಮಸ್ಕಾರ!",
    heading: "ನಿಮ್ಮ ನಗರವನ್ನು ಅನ್ವೇಷಿಸಿ",
    subtitle: "ನಿಮ್ಮ ಸುತ್ತಮುತ್ತಲಿನ ಅದ್ಭುತ ಸ್ಥಳಗಳನ್ನು ಹುಡುಕಿ",
    searchPlaceholder: "ಸ್ಥಳ ಅಥವಾ ಹತ್ತಿರದ ಸ್ಥಳಗಳನ್ನು ಹುಡುಕಿ...",
    go: "ಹೋಗಿ",
    recentSearches: "ಇತ್ತೀಚಿನ ಹುಡುಕಾಟಗಳು",
    clearAll: "ಎಲ್ಲಾ ಅಳಿಸಿ",
    suggestions: "ಸಲಹೆಗಳು",
    findingSuggestions: "ಸಲಹೆಗಳನ್ನು ಹುಡುಕಲಾಗುತ್ತಿದೆ…",
    catFavourites: "ಮೆಚ್ಚಿನವು",
    catNearMe: "ನನ್ನ ಹತ್ತಿರ",
    catFood: "ಆಹಾರ",
    catHotels: "ಹೋಟೆಲ್‌ಗಳು",
    catShopping: "ಶಾಪಿಂಗ್",
    catParking: "ಪಾರ್ಕಿಂಗ್",
    catEvCharging: "EV ಚಾರ್ಜಿಂಗ್",
    catMustSee: "ನೋಡಲೇಬೇಕಾದ",
    catMore: "ಇನ್ನಷ್ಟು",
    nearbyPicks: "ಹತ್ತಿರದ ಆಯ್ಕೆಗಳು",
    nearbySubtitle: "ನಿಮ್ಮ ಸ್ಥಳದ ಸುತ್ತಮುತ್ತಲಿನ ಪ್ರಮುಖ ಸ್ಥಳಗಳು",
    seeAll: "ಎಲ್ಲಾ ನೋಡಿ",
    showLess: "ಕಡಿಮೆ ತೋರಿಸಿ",
    viewDetails: "ವಿವರ ನೋಡಿ",
    saveTravelPlans: "ಪ್ರವಾಸ ಯೋಜನೆ ಉಳಿಸಿ",
    saveTravelSubtitle: "ನಿಮ್ಮ ಮುಂದಿನ ಪ್ರವಾಸವನ್ನು ಸುಲಭವಾಗಿ ಯೋಜಿಸಿ",
    openMaps: "ಮ್ಯಾಪ್ ತೆರೆಯಿರಿ",
    savedPlansCount: (n) => `${n} ಉಳಿಸಿದ ಯೋಜನೆಗಳು`,
    navHome: "ಮುಖಪುಟ",
    navExplore: "ಅನ್ವೇಷಿಸಿ",
    navSaved: "ಉಳಿಸಿದವು",
    navProfile: "ಪ್ರೊಫೈಲ್",
    findNearbyCta: "ನನ್ನ ಹತ್ತಿರದ ಸ್ಥಳಗಳನ್ನು ತೋರಿಸಿ",
    emptyNearbyTitle: "ನಿಮ್ಮ ಸುತ್ತಮುತ್ತಲಿನ ಸ್ಥಳಗಳನ್ನು ಅನ್ವೇಷಿಸಿ",
    emptyNearbyDesc:
      "ನಿಮ್ಮ ಸ್ಥಳದ ಹತ್ತಿರದ ಪ್ರಮುಖ ಸ್ಥಳಗಳು, ಆಹಾರ, ಹೋಟೆಲ್‌ಗಳು, ಪಾರ್ಕಿಂಗ್ ಮತ್ತು EV ಕೇಂದ್ರಗಳನ್ನು ನೋಡಲು ಕೆಳಗೆ ಒತ್ತಿರಿ.",
    loadingNearby: "ಹತ್ತಿರದ ಸ್ಥಳಗಳನ್ನು ಹುಡುಕಲಾಗುತ್ತಿದೆ…",
    searchRange: "ಹುಡುಕಾಟ ವ್ಯಾಪ್ತಿ",
    satellite: "ಉಪಗ್ರಹ",
    normalMap: "ಸಾಮಾನ್ಯ",
    fullMap: "ಪೂರ್ಣ ನಕ್ಷೆ",
    exitFullMap: "ವಿವರ ತೋರಿಸಿ",
    myLocation: "ಪ್ರಸ್ತುತ ಸ್ಥಳ",
  },
  hi: {
    greeting: "नमस्ते!",
    heading: "अपना शहर एक्सप्लोर करें",
    subtitle: "अपने आस-पास की शानदार जगहें खोजें",
    searchPlaceholder: "कोई जगह या आस-पास की जगहें खोजें...",
    go: "खोजें",
    recentSearches: "हाल की खोजें",
    clearAll: "सब साफ़ करें",
    suggestions: "सुझाव",
    findingSuggestions: "सुझाव खोजे जा रहे हैं…",
    catFavourites: "पसंदीदा",
    catNearMe: "मेरे पास",
    catFood: "भोजन",
    catHotels: "होटल",
    catShopping: "शॉपिंग",
    catParking: "पार्किंग",
    catEvCharging: "EV चार्जिंग",
    catMustSee: "देखने योग्य",
    catMore: "और",
    nearbyPicks: "आस-पास के टॉप स्पॉट्स",
    nearbySubtitle: "आपकी लोकेशन के पास बेहतरीन जगहें",
    seeAll: "सभी देखें",
    showLess: "कम देखें",
    viewDetails: "विवरण देखें",
    saveTravelPlans: "अपनी यात्रा योजना सहेजें",
    saveTravelSubtitle: "अपनी अगली यात्रा आसानी से प्लान करें",
    openMaps: "मैप्स खोलें",
    savedPlansCount: (n) => `${n} सहेजी गई योजनाएं`,
    navHome: "होम",
    navExplore: "एक्सप्लोर",
    navSaved: "सहेजे गए",
    navProfile: "प्रोफ़ाइल",
    findNearbyCta: "मेरे पास की जगहें खोजें",
    emptyNearbyTitle: "अपने आस-पास की जगहें खोजें",
    emptyNearbyDesc:
      "अपनी लोकेशन के पास प्रसिद्ध स्थल, रेस्तरां, होटल, पार्किंग और EV स्टेशन देखने के लिए नीचे टैप करें।",
    loadingNearby: "आस-पास की जगहें लोड हो रही हैं…",
    searchRange: "खोज सीमा",
    satellite: "सैटेलाइट",
    normalMap: "सामान्य",
    fullMap: "पूर्ण मैप",
    exitFullMap: "विवरण देखें",
    myLocation: "मेरी लोकेशन",
  },
  te: {
    greeting: "నమస్కారం!",
    heading: "మీ నగరాన్ని అన్వేషించండి",
    subtitle: "మీ చుట్టూ ఉన్న అద్భుతమైన ప్రదేశాలను కనుగొనండి",
    searchPlaceholder: "ప్రదేశం లేదా సమీప ప్రదేశాలను శోధించండి...",
    go: "వెళ్ళండి",
    recentSearches: "ఇటీవలి శోధనలు",
    clearAll: "అన్నీ క్లియర్ చేయండి",
    suggestions: "సూచనలు",
    findingSuggestions: "సూచనలను కనుగొంటోంది…",
    catFavourites: "ఇష్టమైనవి",
    catNearMe: "నా దగ్గర",
    catFood: "ఆహారం",
    catHotels: "హోటళ్ళు",
    catShopping: "షాపింగ్",
    catParking: "పార్కింగ్",
    catEvCharging: "EV ఛార్జింగ్",
    catMustSee: "చూడదగినవి",
    catMore: "మరిన్ని",
    nearbyPicks: "సమీప ఎంపికలు",
    nearbySubtitle: "మీ లొకేషన్ చుట్టూ ఉన్న ఉత్తమ ప్రదేశాలు",
    seeAll: "అన్నీ చూడండి",
    showLess: "తక్కువ చూపించు",
    viewDetails: "వివరాలు చూడండి",
    saveTravelPlans: "మీ ప్రయాణ ప్రణాళికలను సేవ్ చేయండి",
    saveTravelSubtitle: "మీ తదుపరి యాత్రను సులభంగా ప్లాన్ చేయండి",
    openMaps: "మ్యాప్స్ తెరవండి",
    savedPlansCount: (n) => `${n} సేవ్ చేసిన ప్లాన్‌లు`,
    navHome: "హోమ్",
    navExplore: "అన్వేషించు",
    navSaved: "సేవ్ చేసినవి",
    navProfile: "ప్రొఫైల్",
    findNearbyCta: "నా దగ్గర ఉన్న ప్రదేశాలను చూడండి",
    emptyNearbyTitle: "మీ చుట్టూ ఉన్న ప్రదేశాలను అన్వేషించండి",
    emptyNearbyDesc:
      "మీ లొకేషన్ సమీపంలోని ప్రసిద్ధ ప్రదేశాలు, ఆహారం, హోటళ్ళు, పార్కింగ్ మరియు EV స్టేషన్లను చూడటానికి క్రింద ట్యాప్ చేయండి.",
    loadingNearby: "సమీప ప్రదేశాలను లోడ్ చేస్తోంది…",
    searchRange: "శోధన పరిధి",
    satellite: "శాటిలైట్",
    normalMap: "సాధారణ",
    fullMap: "పూర్తి మ్యాప్",
    exitFullMap: "వివరాలు చూపించు",
    myLocation: "ప్రస్తుత లొకేషన్",
  },
};

const STORAGE_KEY = "namma-spot.language";

export function useLanguage() {
  const [lang, setLangState] = useState<LanguageCode>("en");

  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      const stored = window.localStorage.getItem(STORAGE_KEY) as LanguageCode | null;
      if (stored && stored in DICTIONARY) {
        setLangState(stored);
      }
    } catch {
      /* storage unavailable */
    }
  }, []);

  const setLang = useCallback((next: LanguageCode) => {
    setLangState(next);
    if (typeof window !== "undefined") {
      try {
        window.localStorage.setItem(STORAGE_KEY, next);
      } catch {
        /* ignore */
      }
    }
  }, []);

  const option = LANGUAGES.find((l) => l.code === lang) ?? LANGUAGES[0];
  return { lang, setLang, option, t: DICTIONARY[lang] };
}
