import {describe, it, expect} from "@jest/globals";
import {hasMorePages, mergePage} from "./pagination";

const page = (from: number, count: number) => Array.from({length: count}, (_, i) => ({id: String(from + i)}));
const key = (item: {id: string}) => item.id;

describe("storage picker pagination", () => {
  it("should replace the list for the first page", () => {
    expect(mergePage(page(0, 20), page(100, 20), 0, key)).toEqual(page(100, 20));
  });

  it("should append later pages without duplicating a page served twice", () => {
    const first = page(0, 20);
    const second = mergePage(first, page(20, 20), 20, key);
    expect(mergePage(second, page(20, 20), 40, key)).toHaveLength(40);
  });

  it("should reach every item of a 62 item folder in 20 item pages", () => {
    const total = 62;
    let loaded: {id: string}[] = [];
    let skip = 0;
    let more = true;
    while (more) {
      const next = page(skip, Math.min(20, total - skip));
      loaded = mergePage(loaded, next, skip, key);
      more = hasMorePages(loaded.length, total, next.length);
      skip = loaded.length;
    }
    expect(loaded).toHaveLength(62);
    expect(loaded.at(-1)?.id).toBe("61");
  });

  it("should stop when the server returns an empty page", () => {
    expect(hasMorePages(40, 62, 0)).toBe(false);
  });

  it("should continue when a page is short but the total is not reached", () => {
    expect(hasMorePages(30, 62, 10)).toBe(true);
  });
});
