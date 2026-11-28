export function safeReturnTo(value: string | null | undefined): string {
  if (!value || !value.startsWith("/invite/")) return "/";
  if (value.startsWith("//") || value.includes("\\") || /[\u0000-\u001f]/.test(value)) return "/";
  return value;
}
