import { ArrowRight, FolderOpen } from "lucide-react";
import type { HomeCopy } from "@/lib/i18n";

type SavedTravelPlansBannerProps = {
  savedCount: number;
  onOpenMaps: () => void;
  onOpenSavedPlans: () => void;
  t: HomeCopy;
};

export function SavedTravelPlansBanner({
  savedCount,
  onOpenMaps,
  onOpenSavedPlans,
  t,
}: SavedTravelPlansBannerProps) {
  return (
    <div className="mt-3 overflow-hidden rounded-2xl border border-[#F5DEC8] bg-gradient-to-r from-[#FFF5EB] via-[#FDEEE0] to-[#FBE5D1] p-2.5 shadow-[0_6px_18px_-12px_rgba(143,58,0,0.25)] sm:mt-4 sm:p-3.5">
      <div className="flex items-center justify-between gap-2.5 sm:gap-3">
        {/* Left: Mini illustrated map with red pin & photo thumbnails */}
        <button
          type="button"
          onClick={onOpenSavedPlans}
          aria-label="Open saved tour plans"
          className="relative flex size-12 shrink-0 items-center justify-center rounded-xl transition-transform duration-200 hover:scale-105 active:scale-95 sm:size-16"
        >
          <svg viewBox="0 0 88 72" className="h-full w-full drop-shadow-xs" aria-hidden="true">
            <path
              d="M8 22 L32 14 L56 22 L80 14 L80 56 L56 64 L32 56 L8 64 Z"
              fill="#FFFDF9"
              stroke="#E2D5C3"
              strokeWidth="1.5"
            />
            <path d="M12 24 L31 18 L31 53 L12 59 Z" fill="#E8F5E9" />
            <path d="M33 18 L55 24 L55 60 L33 53 Z" fill="#E3F2FD" />
            <path d="M57 24 L76 18 L76 53 L57 60 Z" fill="#FFF3E0" />
            <path
              d="M18 48 C28 32, 42 46, 52 34 C60 24, 68 38, 72 30"
              fill="none"
              stroke="#D97706"
              strokeWidth="2.5"
              strokeDasharray="4 3"
              strokeLinecap="round"
            />
            <g transform="translate(6 30) rotate(-10)">
              <rect width="20" height="22" rx="3" fill="#FFFFFF" stroke="#CBD5E1" strokeWidth="1" />
              <rect x="2.5" y="2.5" width="15" height="13" rx="1.5" fill="#F59E0B" />
              <path d="M2.5 14 L8 8 L12 12 L15 9 L17.5 14 Z" fill="#92400E" />
            </g>
            <g transform="translate(62 28) rotate(10)">
              <rect width="20" height="22" rx="3" fill="#FFFFFF" stroke="#CBD5E1" strokeWidth="1" />
              <rect x="2.5" y="2.5" width="15" height="13" rx="1.5" fill="#38BDF8" />
              <path d="M2.5 14 L9 9 L17.5 14 Z" fill="#15803D" />
            </g>
            <path
              d="M44 8 C37.4 8 32 13.3 32 19.8 C32 27.6 42.3 35.1 43.3 35.8 C43.7 36.1 44.3 36.1 44.7 35.8 C45.7 35.1 56 27.6 56 19.8 C56 13.3 50.6 8 44 8 Z"
              fill="#E53935"
            />
            <circle cx="44" cy="19.5" r="4.5" fill="#FFFFFF" />
          </svg>
        </button>

        {/* Middle: Heading, subtitle & saved plans counter pill */}
        <div className="min-w-0 flex-1">
          <h3 className="truncate text-[13px] font-extrabold leading-tight text-[#0F172A] sm:text-[14.5px]">
            {t.saveTravelPlans}
          </h3>
          <p className="mt-0.5 truncate text-[11px] font-medium text-[#5C4B3E] sm:text-[12px]">
            {t.saveTravelSubtitle}
          </p>
          <button
            type="button"
            onClick={onOpenSavedPlans}
            className="mt-1 inline-flex items-center gap-1 rounded-full bg-white/85 px-2 py-0.5 text-[10px] font-semibold text-[#8F3A00] ring-1 ring-[#8F3A00]/15 transition hover:bg-white sm:text-[11px]"
          >
            <FolderOpen className="size-2.5 sm:size-3" />
            <span>{t.savedPlansCount(savedCount)}</span>
          </button>
        </div>

        {/* Right: Primary burnt-orange CTA pill */}
        <button
          type="button"
          onClick={onOpenMaps}
          className="inline-flex h-8 shrink-0 items-center gap-1 rounded-full bg-gradient-to-b from-[#A34400] to-[#873500] px-3 text-[11px] font-bold text-white shadow-[0_4px_12px_-3px_rgba(143,58,0,0.48)] transition-all duration-200 hover:brightness-105 active:scale-95 sm:h-10 sm:px-4 sm:text-xs"
        >
          <span>{t.openMaps}</span>
          <ArrowRight className="size-3 sm:size-3.5" />
        </button>
      </div>
    </div>
  );
}
