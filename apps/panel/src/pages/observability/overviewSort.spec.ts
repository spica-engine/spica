import {describe, it, expect} from "@jest/globals";
import {nextOverviewSort, sortOverviewBuckets} from "./overviewSort";

type Row = {_id: string; title: string};
const rows: Row[] = [
  {_id: "a", title: "Bucket 10"},
  {_id: "b", title: "bucket 2"},
  {_id: "c", title: "Alpha"}
];
const id = (row: Row) => row._id;

describe("sortOverviewBuckets", () => {
  it("keeps the original order without a sort", () => {
    expect(sortOverviewBuckets(rows, null, id, {})).toBe(rows);
  });

  it("sorts titles naturally and case-insensitively", () => {
    const sorted = sortOverviewBuckets(rows, {key: "title", direction: 1}, id, {});
    expect(sorted.map(id)).toEqual(["c", "b", "a"]);
    const desc = sortOverviewBuckets(rows, {key: "title", direction: -1}, id, {});
    expect(desc.map(id)).toEqual(["a", "b", "c"]);
  });

  it("sorts by entity count and puts unknown counts last", () => {
    const counts = {a: 5, c: 100};
    expect(sortOverviewBuckets(rows, {key: "entities", direction: -1}, id, counts).map(id)).toEqual(["c", "a", "b"]);
    expect(sortOverviewBuckets(rows, {key: "entities", direction: 1}, id, counts).map(id)).toEqual(["a", "c", "b"]);
  });
});

describe("nextOverviewSort", () => {
  it("cycles title asc, desc, none", () => {
    const first = nextOverviewSort(null, "title");
    expect(first).toEqual({key: "title", direction: 1});
    const second = nextOverviewSort(first, "title");
    expect(second).toEqual({key: "title", direction: -1});
    expect(nextOverviewSort(second, "title")).toBeNull();
  });

  it("starts entities descending and switches keys", () => {
    expect(nextOverviewSort({key: "title", direction: 1}, "entities")).toEqual({key: "entities", direction: -1});
  });
});
