import {describe, it, expect} from "@jest/globals";
import {foldForSearch, hasDuplicateTitle, matchesBucketSearch, neighborAfterRemoval, sortBucketsForNavigation} from "./bucketSearch";
import {DEFAULT_KEY_FIELD as KEY} from "../../../../utils/recordKey";

describe("bucket navigation search", () => {
  it("should match Turkish dotted and dotless i regardless of case", () => {
    expect(matchesBucketSearch("Bucket 04 İstanbul", "istanbul")).toBe(true);
    expect(matchesBucketSearch("Bucket 04 istanbul", "İSTANBUL")).toBe(true);
    expect(matchesBucketSearch("Işık", "isik")).toBe(true);
    expect(matchesBucketSearch("Café", "cafe")).toBe(true);
    expect(matchesBucketSearch("Products", "orders")).toBe(false);
  });

  it("should fold to a single lower case form", () => {
    expect(foldForSearch("İı")).toBe("ii");
  });

  it("should pick the next bucket, then the previous one, after removal", () => {
    expect(neighborAfterRemoval(["a", "b", "c"], 1)).toBe("c");
    expect(neighborAfterRemoval(["a", "b", "c"], 2)).toBe("b");
    expect(neighborAfterRemoval(["a"], 0)).toBeUndefined();
    expect(neighborAfterRemoval(["a", "b"], -1)).toBeUndefined();
  });

  it("should sort by order then title", () => {
    const sorted = sortBucketsForNavigation([{title: "b"}, {title: "a"}, {title: "z", order: 0}]);
    expect(sorted.map(b => b.title)).toEqual(["z", "a", "b"]);
  });

  it("should detect duplicate titles ignoring case, spacing and the bucket itself", () => {
    const buckets = [{[KEY]: "1", title: "Products"}, {[KEY]: "2", title: "Orders"}];
    expect(hasDuplicateTitle(" products ", buckets)).toBe(true);
    expect(hasDuplicateTitle("Products", buckets, "1")).toBe(false);
    expect(hasDuplicateTitle("Users", buckets)).toBe(false);
    expect(hasDuplicateTitle("", buckets)).toBe(false);
  });
});
