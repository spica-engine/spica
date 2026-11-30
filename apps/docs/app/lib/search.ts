import MiniSearch, {type SearchResult} from "minisearch";
import type {SearchDocument} from "../../plugins/content-pipeline";

export type {SearchDocument};

export interface SearchHit {
  id: string;
  slug: string;
  anchor: string;
  pageTitle: string;
  heading: string;
  excerpt: string;
  terms: string[];
}

let index: Promise<MiniSearch<SearchDocument>> | undefined;

async function buildIndex() {
  const response = await fetch(`${import.meta.env.BASE_URL}search-index.json`);
  if (!response.ok) {
    throw new Error(`Search index could not be loaded (${response.status}).`);
  }
  const documents: SearchDocument[] = await response.json();
  const search = new MiniSearch<SearchDocument>({
    fields: ["heading", "pageTitle", "text"],
    storeFields: ["slug", "anchor", "pageTitle", "heading", "text"],
    searchOptions: {
      boost: {heading: 3, pageTitle: 2},
      prefix: true,
      fuzzy: 0.15,
      combineWith: "AND"
    }
  });
  search.addAll(documents);
  return search;
}

export function loadSearchIndex() {
  index ??= buildIndex().catch(error => {
    index = undefined;
    throw error;
  });
  return index;
}

function excerpt(text: string, terms: string[], length = 150) {
  const lower = text.toLowerCase();
  const position = terms
    .map(term => lower.indexOf(term.toLowerCase()))
    .filter(found => found >= 0)
    .sort((a, b) => a - b)[0];

  if (position == undefined || position < length / 3) {
    return text.length > length ? `${text.slice(0, length).trimEnd()}…` : text;
  }
  const start = Math.max(0, position - Math.floor(length / 3));
  const slice = text.slice(start, start + length).trim();
  return `…${slice}${start + length < text.length ? "…" : ""}`;
}

export async function search(query: string, limit = 12): Promise<SearchHit[]> {
  const engine = await loadSearchIndex();
  let results: SearchResult[] = engine.search(query);
  if (!results.length) {
    results = engine.search(query, {combineWith: "OR"});
  }
  return results.slice(0, limit).map(result => ({
    id: result.id,
    slug: result.slug,
    anchor: result.anchor,
    pageTitle: result.pageTitle,
    heading: result.heading,
    terms: result.terms,
    excerpt: excerpt(result.text, result.terms)
  }));
}

export function highlight(text: string, terms: string[]): Array<{text: string; match: boolean}> {
  if (!terms.length) {
    return [{text, match: false}];
  }
  const escaped = terms.map(term => term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const pattern = new RegExp(`(${escaped.join("|")})`, "i");
  return text
    .split(pattern)
    .map((part, index) => ({text: part, match: index % 2 == 1}))
    .filter(part => part.text);
}
