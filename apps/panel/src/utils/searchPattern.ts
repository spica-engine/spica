const REGEX_SPECIALS = /[.*+?^${}()|[\]\\]/;

const DOTTED_I_FAMILY = new Set(["i", "I", "İ", "ı"]);

export function escapeRegex(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function caseVariants(char: string): string | null {
  if (DOTTED_I_FAMILY.has(char)) return "[iIİı]";
  if (char.charCodeAt(0) < 128) return null;
  const lower = char.toLocaleLowerCase("tr");
  const upper = char.toLocaleUpperCase("tr");
  const variants = new Set([char, lower, upper, char.toLowerCase(), char.toUpperCase()]);
  const single = [...variants].filter(v => Array.from(v).length === 1);
  return single.length > 1 ? `[${single.join("")}]` : null;
}

export function caseInsensitivePattern(text: string): string {
  return Array.from(text)
    .map(char => {
      if (REGEX_SPECIALS.test(char)) return `\\${char}`;
      return caseVariants(char) ?? char;
    })
    .join("");
}

export function foldForSearch(text: string): string {
  return text
    .replace(/[İIı]/g, "i")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();
}
