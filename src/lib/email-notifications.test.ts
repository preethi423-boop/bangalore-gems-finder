import { describe, expect, it, afterEach } from "vitest";
import {
  buildNotificationEmail,
  deduplicateRecipients,
  getEmailProviderStatus,
  isValidEmail,
} from "./email-notifications.server";

describe("email-notifications.server", () => {
  const originalEnv = { ...process.env };

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  it("validates and deduplicates recipient emails case-insensitively", () => {
    expect(isValidEmail("user@example.com")).toBe(true);
    expect(isValidEmail("invalid-email")).toBe(false);
    expect(isValidEmail("")).toBe(false);

    const unique = deduplicateRecipients([
      { email: "Alice@Example.com", displayName: "Alice" },
      { email: "alice@example.com ", displayName: "Alice Dup" },
      { email: "not-an-email", displayName: "Bad" },
      { email: "bob@example.com", displayName: "Bob" },
    ]);

    expect(unique).toEqual([
      { email: "alice@example.com", displayName: "Alice" },
      { email: "bob@example.com", displayName: "Bob" },
    ]);
  });

  it("builds escaped HTML and plain-text notification emails with resolved action URLs", () => {
    const built = buildNotificationEmail(
      {
        id: "11111111-1111-4111-8111-111111111111",
        title: "Road Trips Today <Live>",
        message: "Explore weekend drives.\n\nTap below to view routes.",
        category: "version_update",
        appVersion: "v2.4",
        actionUrl: "/road-trips",
        actionLabel: "Explore Trips",
      },
      "Preethi",
    );

    expect(built.subject).toBe("Road Trips Today <Live> (v2.4) – Namma Spot");
    expect(built.html).toContain("Hi Preethi,");
    expect(built.html).toContain("Road Trips Today &lt;Live&gt;");
    expect(built.html).toContain("https://godinexus.com/road-trips");
    expect(built.html).toContain("Explore Trips");
    expect(built.text).toContain("Explore Trips: https://godinexus.com/road-trips");
  });

  it("detects Resend, Brevo, SMTP, or unconfigured provider status", () => {
    delete process.env.RESEND_API_KEY;
    delete process.env.BREVO_API_KEY;
    delete process.env.SMTP_HOST;
    delete process.env.SMTP_USER;
    delete process.env.SMTP_PASS;
    expect(getEmailProviderStatus().configured).toBe(false);

    process.env.SMTP_HOST = "smtp.hostinger.com";
    process.env.SMTP_PORT = "465";
    process.env.SMTP_USER = "discover@godinexus.com";
    process.env.SMTP_PASS = "secret";
    const smtp = getEmailProviderStatus();
    expect(smtp.configured).toBe(true);
    expect(smtp.provider).toBe("smtp");
    expect(smtp.fromEmail).toBe("discover@godinexus.com");

    process.env.RESEND_API_KEY = "re_test_123";
    expect(getEmailProviderStatus().provider).toBe("resend");
  });
});
