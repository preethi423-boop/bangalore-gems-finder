import { Home, Compass, Bookmark, User } from "lucide-react";
import type { HomeCopy } from "@/lib/i18n";

export type BottomNavTab = "home" | "explore" | "saved" | "profile";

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
    { id: "saved", label: t.navSaved, icon: Bookmark, badge: savedCount > 0 ? savedCount : undefined },
    { id: "profile", label: t.navProfile, icon: User },
  ];

  return (
    <nav
      aria-label="Primary mobile navigation"
      className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200/90 bg-white/95 pb-[env(safe-area-inset-bottom)] shadow-[0_-6px_24px_-12px_rgba(15,23,42,0.14)] backdrop-blur-md md:hidden"
    >
      <div className="mx-auto grid max-w-lg grid-cols-4">
        {items.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              aria-current={active ? "page" : undefined}
              className="relative flex flex-col items-center justify-center gap-0.5 py-2.5 transition-all duration-200 active:scale-95"
            >
              <span className="relative flex items-center justify-center">
                <Icon
                  className={`size-[21px] transition-colors ${
                    active
                      ? item.id === "home"
                        ? "fill-[#8F3A00] text-[#8F3A00]"
                        : "text-[#8F3A00]"
                      : "text-slate-500"
                  }`}
                  strokeWidth={active ? 2.25 : 1.85}
                />
                {item.badge ? (
                  <span className="absolute -right-2.5 -top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-[#8F3A00] px-1 text-[9px] font-bold text-white">
                    {item.badge > 99 ? "99+" : item.badge}
                  </span>
                ) : null}
              </span>
              <span
                className={`text-[11px] font-semibold transition-colors ${
                  active ? "text-[#8F3A00]" : "text-slate-500"
                }`}
              >
                {item.label}
              </span>
              {/* Active bottom underline bar matching reference screenshot */}
              <span
                className={`absolute bottom-0 h-[3px] w-10 rounded-t-full bg-[#8F3A00] transition-all duration-200 ${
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
