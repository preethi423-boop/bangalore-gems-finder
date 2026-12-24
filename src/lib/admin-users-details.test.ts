import { describe, expect, it } from "vitest";
import { SEARCH_ACTION_TYPES, resolveClientKeySource } from "./google-api-usage";
import { buildUsersCsv, escapeCsvCell } from "./admin-users-csv";
import type { AdminUserDetail } from "./admin-users-details.functions";

describe("google-api-usage helpers", () => {
  it("classifies search actions separately from details/routing calls", () => {
    expect(SEARCH_ACTION_TYPES.has("search")).toBe(true);
    expect(SEARCH_ACTION_TYPES.has("autocomplete")).toBe(true);
    expect(SEARCH_ACTION_TYPES.has("nearby")).toBe(true);
    expect(SEARCH_ACTION_TYPES.has("on_the_way")).toBe(true);
    expect(SEARCH_ACTION_TYPES.has("place_details")).toBe(false);
    expect(SEARCH_ACTION_TYPES.has("route")).toBe(false);
  });

  it("defaults to app_key when no browser storage user key exists", () => {
    expect(resolveClientKeySource("AIza-app-key")).toBe("app_key");
  });
});

describe("AdminUserDetailsPanel CSV helpers", () => {
  it("escapes commas, quotes, and newlines safely", () => {
    expect(escapeCsvCell("Alice, Jr.")).toBe('"Alice, Jr."');
    expect(escapeCsvCell('Said "hi"')).toBe('"Said ""hi"""');
    expect(escapeCsvCell(null)).toBe("");
  });

  it("builds a complete CSV with login, Google API search, and admin request columns", () => {
    const sample: AdminUserDetail = {
      userId: "u-1",
      displayName: "Preethi",
      email: "preethi@example.com",
      authProvider: "google",
      tier: "paid",
      accountCreatedAt: "2026-12-01T10:00:00Z",
      firstLoginAt: "2026-12-01T10:05:00Z",
      lastLoginAt: "2026-12-24T08:30:00Z",
      subscriptionEndsAt: "2027-01-01T00:00:00Z",
      freeTrialEndsAt: null,
      effectiveTrialDays: 2,
      daysRemaining: 8,
      paidOrdersCount: 1,
      totalPaidPaise: 9900,
      registeredDeviceLabel: "Pixel 9",
      googleSearchCount: 14,
      googleTotalApiCalls: 21,
      appKeySearchCount: 10,
      userOwnKeySearchCount: 4,
      appKeyTotalApiCalls: 15,
      userOwnKeyTotalApiCalls: 6,
      lastSearchAt: "2026-12-24T08:25:00Z",
      apiBreakdown: {
        search: 8,
        autocomplete: 3,
        nearby: 3,
        on_the_way: 0,
        place_details: 5,
        route: 2,
        tour_plan: 0,
      },
      recentSearches: [],
      adminRequestsTotal: 2,
      adminRequestsPending: 1,
      deletionRequestsCount: 1,
      pendingDeletionRequestsCount: 1,
      deviceMismatchCount: 1,
      latestAdminRequestAt: "2026-12-20T12:00:00Z",
      adminRequests: [],
    };

    const csv = buildUsersCsv([sample]);
    const lines = csv.split("\n");
    expect(lines).toHaveLength(2);
    expect(lines[0]).toContain("First Login");
    expect(lines[0]).toContain("Last Login");
    expect(lines[0]).toContain("Google API Searches (Total)");
    expect(lines[0]).toContain("Requests to Admin (Total)");
    expect(lines[1]).toContain("Preethi");
    expect(lines[1]).toContain(",14,10,4,21,2,1,1,1,1,99.00,Pixel 9");
  });
});
