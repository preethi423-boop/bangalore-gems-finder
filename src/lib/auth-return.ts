export function safeAuthReturn(value: unknown) {
  return value === "/" || value === "/subscription" || value === "/account" || value === "/admin"
    ? value
    : undefined;
}
