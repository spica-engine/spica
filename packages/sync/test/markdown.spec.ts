import {
  buildPlan,
  renderPlanMarkdown,
  renderApplyMarkdown,
  LocalResource,
  RemoteResource,
  ResourceModule,
  diffObjectFields
} from "@spica-server/sync";

function makeModule(
  locals: LocalResource[],
  remotes: RemoteResource[],
  detail: Record<string, string> = {}
): ResourceModule {
  return {
    name: "test",
    displayName: "Tests",
    identityField: "name",
    ignoredFields: [],
    readLocal: async () => locals,
    readRemote: async () => remotes,
    create: async () => {},
    update: async () => {},
    delete: async () => {},
    writeLocal: async () => {},
    deleteLocal: async () => {},
    diffFields: (l: any, r: any) => diffObjectFields(l, r, []),
    renderDetail: () => detail,
    summaryLine: (r: any) => `summary of ${r.slug}`
  } as any;
}

const fullPlan = () =>
  buildPlan(
    [
      makeModule(
        [
          {slug: "new", data: {name: "new"}},
          {slug: "changed", data: {name: "changed", v: 2}}
        ],
        [
          {slug: "changed", id: "1", data: {name: "changed", v: 1}},
          {slug: "gone", id: "2", data: {name: "gone"}}
        ],
        {
          schema: "Index: x\n===\n--- remote/x\n+++ local/x\n@@ -1 +1 @@\n-v: 1\n+v: 2\n context\n"
        }
      )
    ],
    {} as any,
    "/tmp",
    {detailed: true}
  );

describe("renderPlanMarkdown", () => {
  it("renders a valid document when there are no changes", async () => {
    const plan = await buildPlan([makeModule([], [])], {} as any, "/tmp");
    expect(renderPlanMarkdown(plan)).toBe(
      "### Spica plan\n\nNo changes. Local state matches remote.\n"
    );
  });

  it("puts totals outside the diff block and markers at column 0", async () => {
    const md = renderPlanMarkdown(await fullPlan());
    expect(md).toContain("**Plan:** `+1` to create, `~1` to update, `-1` to delete");
    const block = md.split("```diff\n")[1].split("\n```")[0];
    expect(block.split("\n")).toEqual([
      "+ new  summary of new",
      "! changed  summary of changed  [v]",
      "- gone  summary of gone"
    ]);
  });

  it("includes diffs without file headers when detailed", async () => {
    const md = renderPlanMarkdown(await fullPlan(), {detailed: true});
    expect(md).toContain("\n-v: 1\n+v: 2\n");
    expect(md).not.toMatch(/^(Index:|====|--- |\+\+\+ )/m);
    expect(md).toContain("  schema:");
  });

  it("uses a fence longer than any backtick run in the content", async () => {
    const plan = await buildPlan(
      [makeModule([{slug: "a```b", data: {name: "a"}}], [])],
      {} as any,
      "/tmp"
    );
    expect(renderPlanMarkdown(plan)).toContain("````diff\n+ a```b");
  });
});

describe("renderApplyMarkdown", () => {
  it("reports success", async () => {
    const md = renderApplyMarkdown({plan: await fullPlan(), errors: []});
    expect(md).toContain("**Apply completed:** 3 operation(s) succeeded.");
  });

  it("reports failures", async () => {
    const md = renderApplyMarkdown({
      plan: await fullPlan(),
      errors: ["Updating Tests: changed: boom"]
    });
    expect(md).toContain("**Completed with 1 failure(s):** 2 of 3 operation(s) succeeded.");
    expect(md).toContain("- Updating Tests: changed: boom");
  });

  it("reports a fatal error", () => {
    expect(renderApplyMarkdown({plan: {modules: []}, errors: [], fatal: "no context"})).toContain(
      "**Failed:** no context"
    );
  });
});
