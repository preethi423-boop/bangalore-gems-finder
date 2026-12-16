import { Home, Compass, Sparkles, Bookmark, User } from "lucide-react";
import type { HomeCopy } from "@/lib/i18n";

export type BottomNavTab = "home" | "explore" | "seasonal" | "saved" | "profile";

type BottomNavProps = {
  activeTab: BottomNavTab;
  onSelectTab: (tab: BottomNavTab) => void;
  savedCount?: number;
  t: HomeCopy;
};

export function BottomNav({ activeTab, onSelectTab, savedCount = 0, t }: BottomNavProps) {
  const items: Array<{
    id: BottomNavTab;
    label: string;
    icon: typeof Home;
    badge?: number;
  }> = [
    { id: "home", label: t.navHome, icon: Home },
    { id: "explore", label: t.navExplore, icon: Compass },
    { id: "seasonal", label: "Seasonal", icon: Sparkles },
    { id: "saved", label: t.navSaved, icon: Bookmark, badge: savedCount > 0 ? savedCount : undefined },
    { id: "profile", label: t.navProfile, icon: User },
  ];

  return (
    <nav
      aria-label="Primary mobile navigation"
      className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200/90 bg-white/98 pb-[env(safe-area-inset-bottom)] shadow-[0_-4px_18px_-10px_rgba(15,23,42,0.14)] backdrop-blur-md md:hidden"
    >
      <div className="mx-auto grid h-[54px] max-w-lg grid-cols-5">
        {items.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              aria-current={active ? "page" : undefined}
              className="relative flex flex-col items-center justify-center gap-0.5 py-1.5 transition-all duration-200 active:scale-95"
            >
              <span className="relative flex items-center justify-center">
                <Icon
                  className={`size-[19px] transition-colors ${
                    active
                      ? item.id === "home"
                        ? "fill-[#8F3A00] text-[#8F3A00]"
                        : "text-[#8F3A00]"
                      : "text-slate-500"
                  }`}
                  strokeWidth={active ? 2.25 : 1.85}
                />
                {item.badge ? (
                  <span className="absolute -right-2.5 -top-1.5 flex h-3.5 min-w-3.5 items-center justify-center rounded-full bg-[#8F3A00] px-1 text-[8.5px] font-bold text-white">
                    {item.badge > 99 ? "99+" : item.badge}
                  </span>
                ) : null}
              </span>
              <span
                className={`text-[10.5px] font-semibold leading-none transition-colors ${
                  active ? "text-[#8F3A00]" : "text-slate-500"
                }`}
              >
                {item.label}
              </span>
              <span
                className={`absolute bottom-0 h-[2.5px] w-9 rounded-t-full bg-[#8F3A00] transition-all duration-200 ${
                  active ? "scale-x-100 opacity-100" : "scale-x-0 opacity-0"
                }`}
              />
            </button>
          );
        })}
      </div>
    </nav>
  );
}
