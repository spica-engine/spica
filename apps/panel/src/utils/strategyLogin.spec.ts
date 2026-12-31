/**
 * @jest-environment node
 */
import { describe, expect, it } from "@jest/globals";
import { publishStrategyResult, waitForStrategyCode } from "./strategyLogin";

describe("strategy login result", () => {
  it("hands the code to the tab that waits for the same state", async () => {
    const code = waitForStrategyCode("mine");

    publishStrategyResult("#state=other&code=not-this");
    publishStrategyResult("#state=mine&code=the-code");

    await expect(code).resolves.toBe("the-code");
  });

  it("fails when the provider step failed", async () => {
    const code = waitForStrategyCode("failed");

    publishStrategyResult("#state=failed&error=authentication_failed");

    await expect(code).rejects.toThrow("could not sign you in");
  });

  it("gives up after the timeout", async () => {
    await expect(waitForStrategyCode("silent", 10)).rejects.toThrow("took too long");
  });

  it("ignores a fragment without a state", () => {
    expect(publishStrategyResult("")).toBe(false);
  });
});
