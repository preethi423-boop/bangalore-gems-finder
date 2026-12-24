import type { AdminUserDetail } from "./admin-users-details.functions";

export function escapeCsvCell(value: string | number | null | undefined): string {
  const raw = value == null ? "" : String(value);
  if (/[",\n\r]/.test(raw)) {
    return `"${raw.replace(/"/g, '""')}"`;
  }
  return raw;
}

export function buildUsersCsv(users: AdminUserDetail[]): string {
  const headers = [
    "User ID",
    "Display Name",
    "Email",
    "Account Tier",
    "Auth Provider",
    "First Login",
    "Last Login",
    "Google API Searches (Total)",
    "App/Admin Key Searches",
    "User Own Key Searches",
    "Total Google API Calls",
    "Requests to Admin (Total)",
    "Pending Admin Requests",
    "Deletion Requests",
    "Device Mismatch Logs",
    "Paid Orders",
    "Total Paid (INR)",
    "Registered Device",
  ];
  const rows = users.map((u) =>
    [
      u.userId,
      u.displayName,
      u.email,
      u.tier,
      u.authProvider,
      u.firstLoginAt ?? "",
      u.lastLoginAt ?? "",
      u.googleSearchCount,
      u.appKeySearchCount,
      u.userOwnKeySearchCount,
      u.googleTotalApiCalls,
      u.adminRequestsTotal,
      u.adminRequestsPending,
      u.deletionRequestsCount,
      u.deviceMismatchCount,
      u.paidOrdersCount,
      (u.totalPaidPaise / 100).toFixed(2),
      u.registeredDeviceLabel ?? "",
    ]
      .map(escapeCsvCell)
      .join(","),
  );
  return [headers.map(escapeCsvCell).join(","), ...rows].join("\n");
}
