export type NumberParseResult = {ok: true; value: number | null} | {ok: false; error: string};

const NUMERIC = /^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i;

export function parseNumberInput(raw: string, options: {integer?: boolean} = {}): NumberParseResult {
  const text = raw.trim().replace(/[\s_']/g, "");
  if (text === "") return {ok: true, value: null};

  let normalized = text;
  const lastComma = text.lastIndexOf(",");
  const lastDot = text.lastIndexOf(".");
  if (lastComma !== -1 && lastDot !== -1) {
    const decimal = lastComma > lastDot ? "," : ".";
    const thousands = decimal === "," ? "." : ",";
    normalized = text.split(thousands).join("").replace(decimal, ".");
  } else if (lastComma !== -1) {
    const commas = text.split(",").length - 1;
    normalized = commas === 1 ? text.replace(",", ".") : text.split(",").join("");
  }

  if (!NUMERIC.test(normalized)) return {ok: false, error: "Enter a valid number"};
  const value = Number(normalized);
  if (!Number.isFinite(value)) return {ok: false, error: "Enter a valid number"};
  if (options.integer && !Number.isInteger(value)) return {ok: false, error: "Enter a whole number"};
  return {ok: true, value};
}

const formatters = new Map<number, Intl.NumberFormat>();

export function formatNumber(value: number, maximumFractionDigits = 4): string {
  if (!Number.isFinite(value)) return String(value);
  let formatter = formatters.get(maximumFractionDigits);
  if (!formatter) {
    formatter = new Intl.NumberFormat(undefined, {maximumFractionDigits});
    formatters.set(maximumFractionDigits, formatter);
  }
  return formatter.format(value);
}
