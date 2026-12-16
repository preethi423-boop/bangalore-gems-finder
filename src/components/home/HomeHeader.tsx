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
      className={`relative flex shrink-0 items-center justify-center rounded-full bg-white shadow-[0_4px_14px_-4px_rgba(15,23,42,0.22)] ring-1 ring-white/80 ${className}`}
      aria-label="Namma Spot — Godinexus.com"
    >
      <svg viewBox="0 0 64 64" className="h-[78%] w-[78%]" aria-hidden="true">
        {/* Folded colorful map base */}
        <path
          d="M12 42 L24 36 L38 44 L52 37 C53 45 45 53 32 54 C19 53 11 46 12 42 Z"
          fill="#22A7F0"
        />
        <path d="M12 42 L25 34 L34 42 L20 49 C15 47 12.5 44.5 12 42 Z" fill="#F5B700" />
        <path d="M32 42 L44 35 L52 38 C51 44 46 49 38 52 L32 42 Z" fill="#27AE60" />
        <path d="M22 48 L33 41 L43 50 C36 53 28 53 22 48 Z" fill="#0EA5E9" />
        {/* Red location pin */}
        <path
          d="M32 10 C23.7 10 17 16.5 17 24.6 C17 34.4 29.8 43.2 31.1 44.1 C31.6 44.5 32.4 44.5 32.9 44.1 C34.2 43.2 47 34.4 47 24.6 C47 16.5 40.3 10 32 10 Z"
          fill="#EF3E36"
        />
        <circle cx="32" cy="24.2" r="6.2" fill="#FFFFFF" />
      </svg>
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
  compact = false,
}: HomeHeaderProps) {
  return (
    <div className="relative flex items-center justify-between gap-2">
      {/* Left: Brand logo + Greeting + Title + Subtitle */}
      <div className="flex min-w-0 flex-1 items-center gap-2.5 sm:gap-3">
        <NammaSpotLogo className={compact ? "size-9 sm:size-11" : "size-10 sm:size-12"} />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1">
            <span className="text-[11px] font-bold leading-none tracking-tight text-[#0F172A] sm:text-[13px]">
              {t.greeting}
            </span>
            <span className="text-xs leading-none sm:text-sm" role="img" aria-label="wave">
              👋
            </span>
            <span className="hidden rounded-full bg-[#8F3A00]/10 px-2 py-0.5 text-[10px] font-semibold tracking-wide text-[#8F3A00] sm:inline-flex">
              Namma Spot · godinexus.com
            </span>
          </div>
          <h1 className="truncate text-[17px] font-extrabold leading-[1.15] tracking-tight text-[#0F172A] sm:text-[23px]">
            {t.heading}
          </h1>
          {!compact ? (
            <p className="mt-0.5 truncate text-[11px] font-medium leading-tight text-[#475569] sm:text-[12.5px]">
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
