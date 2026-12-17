import { Globe, ChevronDown } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { UserNotificationsBell } from "@/components/UserNotificationsBell";
import { AccountMenu } from "@/components/AccountMenu";
import { LANGUAGES, type HomeCopy, type LanguageCode, type LanguageOption } from "@/lib/i18n";

/** Crisp circular Namma Spot / Godinexus brand emblem matching the reference design */
export function NammaSpotLogo({ className = "size-10 sm:size-12" }: { className?: string }) {
  return (
    <div
      className={`relative flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-white shadow-[0_4px_14px_-4px_rgba(15,23,42,0.22)] ring-1 ring-white/80 ${className}`}
      aria-label="Namma Spot — Godinexus.com"
    >
      <img
        src="/favicon.png"
        alt="Namma Spot"
        className="h-full w-full object-cover"
      />
    </div>
  );
}

type HomeHeaderProps = {
  lang: LanguageCode;
  langOption: LanguageOption;
  onLangChange: (lang: LanguageCode) => void;
  t: HomeCopy;
  signedIn: boolean;
  isAdmin: boolean;
  hasKey: boolean;
  userName?: string;
  compact?: boolean;
};

export function HomeHeader({
  lang,
  langOption,
  onLangChange,
  t,
  signedIn,
  isAdmin,
  hasKey,
  userName,
  compact = false,
}: HomeHeaderProps) {
  return (
    <div className="relative flex items-center justify-between gap-2">
      {/* Left: Brand logo + Greeting + Title + Subtitle */}
      <div className="flex min-w-0 flex-1 items-center gap-2.5 sm:gap-3">
        <NammaSpotLogo className={compact ? "size-9 sm:size-11" : "size-10 sm:size-12"} />
        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 items-center gap-1">
            <span className="shrink-0 text-[11px] font-bold leading-none tracking-tight text-[#0F172A] sm:text-[13px]">
              {t.greeting}
            </span>
            <span className="shrink-0 text-xs leading-none sm:text-sm" role="img" aria-label="wave">
              👋
            </span>
            {userName ? (
              <span className="truncate text-[11.5px] font-bold leading-none text-[#8F3A00] sm:text-[13px]">
                {userName}
              </span>
            ) : null}
          </div>
          <h1 className="truncate text-[17px] font-extrabold leading-[1.15] tracking-tight text-[#0F172A] sm:text-[23px]">
            {t.heading}
          </h1>
          {!compact ? (
            <p className="mt-0.5 line-clamp-2 text-[10.5px] font-medium leading-snug text-[#475569] sm:text-[12.5px]">
              {t.subtitle}
            </p>
          ) : null}
        </div>
      </div>

      {/* Right: Language Selector + Notifications Bell (+ Desktop AccountMenu) */}
      <div className="pointer-events-auto flex shrink-0 items-center gap-1.5 sm:gap-2">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              aria-label="Select language"
              className="inline-flex h-8 items-center gap-1 rounded-full bg-white/95 px-2.5 text-[11px] font-semibold text-[#0F172A] shadow-[var(--shadow-float)] ring-1 ring-slate-200/80 backdrop-blur transition-all duration-200 hover:bg-white active:scale-95 sm:h-9 sm:gap-1.5 sm:px-3 sm:text-xs"
            >
              <Globe className="size-3 text-[#0F172A] sm:size-3.5" />
              <span>{langOption.shortLabel}</span>
              <ChevronDown className="size-3 text-slate-500 sm:size-3.5" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-40 rounded-2xl p-1.5 shadow-lg">
            {LANGUAGES.map((item) => (
              <DropdownMenuItem
                key={item.code}
                onSelect={() => onLangChange(item.code)}
                className={`flex items-center justify-between rounded-xl px-3 py-2 text-xs font-medium ${
                  lang === item.code
                    ? "bg-[#8F3A00]/10 font-semibold text-[#8F3A00]"
                    : "text-slate-700"
                }`}
              >
                <span>{item.nativeLabel}</span>
                <span className="text-[10px] uppercase text-slate-400">{item.shortLabel}</span>
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>

        {/* Notifications bell on mobile; full AccountMenu (which includes bell) on desktop */}
        <div className="md:hidden [&_button]:size-8 [&_button]:rounded-full [&_button]:border-0 [&_button]:bg-white/95 [&_button]:shadow-[var(--shadow-float)] [&_button]:ring-1 [&_button]:ring-slate-200/80 [&_svg]:size-4">
          <UserNotificationsBell signedIn={signedIn} />
        </div>
        <div className="hidden md:flex [&_button]:size-9 [&_button]:rounded-full [&_button]:border-0 [&_button]:bg-white/95 [&_button]:shadow-[var(--shadow-float)] [&_button]:ring-1 [&_button]:ring-slate-200/80">
          <AccountMenu signedIn={signedIn} isAdmin={isAdmin} hasKey={hasKey} />
        </div>
      </div>
    </div>
  );
}
