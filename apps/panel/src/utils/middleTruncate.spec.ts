import {describe, it, expect} from "@jest/globals";
import {middleTruncate, splitForMiddleTruncation} from "./middleTruncate";

describe("middleTruncate", () => {
  const long = "very-long-file-name-xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx-51.png";

  it("should keep short names untouched", () => {
    expect(middleTruncate("hello.txt", 30)).toBe("hello.txt");
  });

  it("should keep the suffix and extension of long names", () => {
    const result = middleTruncate(long, 30);
    expect(result.length).toBe(30);
    expect(result.endsWith("-51.png")).toBe(true);
    expect(result.startsWith("very-long")).toBe(true);
    expect(result).toContain("…");
  });

  it("should tell apart names that differ only at the end", () => {
    const a = middleTruncate(long, 30);
    const b = middleTruncate(long.replace("-51.png", "-52.png"), 30);
    expect(a).not.toBe(b);
  });

  it("should keep the trailing slash of folders", () => {
    const result = middleTruncate("a-very-long-folder-name-that-goes-on-forever/", 20);
    expect(result.endsWith("/")).toBe(true);
    expect(result.length).toBe(20);
  });
});

describe("splitForMiddleTruncation", () => {
  it("should split off the tail with the extension", () => {
    const [head, tail] = splitForMiddleTruncation("very-long-file-name-xxxxxxxxxx-51.png");
    expect(tail).toBe("xxxxxxx-51.png");
    expect(head + tail).toBe("very-long-file-name-xxxxxxxxxx-51.png");
    expect(tail.endsWith("-51.png")).toBe(true);
  });

  it("should not split short names", () => {
    expect(splitForMiddleTruncation("a.txt")).toEqual(["a.txt", ""]);
  });
});
