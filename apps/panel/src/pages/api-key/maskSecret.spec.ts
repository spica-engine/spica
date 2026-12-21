import {describe, it, expect} from "@jest/globals";
import {maskSecret} from "./maskSecret";

describe("maskSecret", () => {
  it("keeps only the last characters visible", () => {
    expect(maskSecret("Ng4j5ZRs8r1Vp2imE4BeMBtrm2dlHbny")).toBe("••••••••Hbny");
  });

  it("masks short secrets entirely", () => {
    expect(maskSecret("abc")).toBe("•••");
  });
});
