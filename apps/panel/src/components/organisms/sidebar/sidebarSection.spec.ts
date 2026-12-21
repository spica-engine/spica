import {describe, it, expect} from "@jest/globals";
import {getActiveItemFromPath, getSectionIdForPath} from "./sidebarSection";

describe("sidebarSection", () => {
  it.each([
    ["/bucket/1", "bucket"],
    ["/bucket/1/entry", "bucket"],
    ["/diagram", "bucket"],
    ["/function/1", "function"],
    ["/function-logs", "function"],
    ["/activity", "accessManagement"],
    ["/passport/identity", "accessManagement"],
    ["/passport/profile", "accessManagement"],
    ["/passport/observability/bucket", "observability"],
    ["/config/user", "config"],
    ["/webhook/1", "webhook"],
    ["/storage", "storage"],
    ["/dashboard/1", "dashboard"]
  ])("maps %s to %s", (path, id) => {
    expect(getSectionIdForPath(path)).toBe(id);
  });

  it("falls back to the first real item", () => {
    const items = [
      {id: "separator", separator: true as const},
      {id: "dashboard"},
      {id: "bucket"}
    ];
    expect(getActiveItemFromPath("/unknown", items).id).toBe("dashboard");
    expect(getActiveItemFromPath("/diagram", items).id).toBe("bucket");
  });
});
