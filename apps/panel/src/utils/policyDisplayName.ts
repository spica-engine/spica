export function policyDisplayName(name: string | undefined): string {
  if (!name) return "";
  return name.replace(/\bapi\s?key\b/gi, "API Key").replace(/\s+/g, " ").trim();
}
