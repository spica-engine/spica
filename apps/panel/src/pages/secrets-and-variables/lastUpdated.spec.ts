import {describe, it, expect} from "@jest/globals";
import {lastUpdated} from "./lastUpdated";
import {DEFAULT_KEY_FIELD as KEY} from "../../utils/recordKey";

describe("lastUpdated", () => {
  it("prefers updated_at", () => {
    const value = "2026-12-12T22:23:52.178Z";
    expect(lastUpdated({[KEY]: "6b1dc9786a03607a49ba6e37", updated_at: value})).toBe(
      new Date(value).toLocaleString()
    );
  });

  it("falls back to the creation time encoded in the id", () => {
    expect(lastUpdated({[KEY]: "6b1dc9786a03607a49ba6e37"})).toBe(
      new Date(0x6b1dc978 * 1000).toLocaleString()
    );
  });

  it("shows a dash when nothing is known", () => {
    expect(lastUpdated({id: "custom"})).toBe("—");
  });
});
