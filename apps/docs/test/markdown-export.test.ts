import {describe, expect, it} from "vitest";
import {parsePage, toMarkdown, toSearchDocuments} from "../plugins/content-pipeline.ts";

function page(body: string) {
  return parsePage(
    "guide/example.mdx",
    `---\ntitle: Example\ndescription: An example page.\n---\n\n${body}`
  );
}

describe("toMarkdown", () => {
  it("starts with the title and the description", () => {
    expect(toMarkdown(page("Hello."))).toBe("# Example\n\n> An example page.\n\nHello.\n");
  });

  it("turns callouts into labelled blockquotes", () => {
    const markdown = toMarkdown(
      page('<Callout type="warning" title="Careful">\nMind the gap.\n</Callout>')
    );
    expect(markdown).toContain("> **Warning: Careful**\n>\n> Mind the gap.");
  });

  it("uses the type as the label of untitled callouts", () => {
    expect(toMarkdown(page("<Callout>\nA note.\n</Callout>"))).toContain(
      "> **Note**\n>\n> A note."
    );
  });

  it("turns steps into an ordered list", () => {
    const markdown = toMarkdown(
      page(
        '<Steps>\n<Step title="Install">\nRun it.\n</Step>\n<Step title="Start">\nStart it.\n</Step>\n</Steps>'
      )
    );
    expect(markdown).toContain("1. **Install**\n\n   Run it.\n\n2. **Start**\n\n   Start it.");
  });

  it("turns tabs into titled sections", () => {
    const markdown = toMarkdown(
      page(
        '<Tabs>\n<Tab title="npm">\n\n```bash\nnpm i\n```\n\n</Tab>\n<Tab title="yarn">\nUse yarn.\n</Tab>\n</Tabs>'
      )
    );
    expect(markdown).toContain("**npm**\n\n```bash\nnpm i\n```\n\n**yarn**\n\nUse yarn.");
  });

  it("keeps the code blocks of a code group with their titles", () => {
    const markdown = toMarkdown(
      page('<CodeGroup>\n\n```bash title="npm"\nnpm i\n```\n\n</CodeGroup>')
    );
    expect(markdown).toContain('```bash title="npm"\nnpm i\n```');
  });

  it("turns cards into a link list", () => {
    const markdown = toMarkdown(
      page(
        '<CardGroup>\n<Card title="Buckets" href="/buckets">\nModel data.\n</Card>\n</CardGroup>'
      )
    );
    expect(markdown).toContain("- [Buckets](/buckets): Model data.");
  });

  it("turns screenshots, endpoints and diagrams into Markdown", () => {
    const markdown = toMarkdown(
      page(
        '<Screenshot src="/a.webp" alt="A page" caption="Caption" />\n\n<Endpoint method="get" path="/bucket" />\n\n<Diagram name="architecture" description="Boxes and arrows." />'
      )
    );
    expect(markdown).toContain("![A page](/a.webp)\n\n_Caption_");
    expect(markdown).toContain("`GET /bucket`");
    expect(markdown).toContain("_Diagram: Boxes and arrows._");
  });

  it("makes root-relative links absolute when a site URL is given", () => {
    expect(toMarkdown(page("See [rules](/buckets/rules)."), "https://docs.example.com")).toContain(
      "[rules](https://docs.example.com/buckets/rules)"
    );
  });

  it("rejects components without an exporter", () => {
    expect(() => toMarkdown(page("<Unknown />"))).toThrow(/<Unknown> has no Markdown exporter/);
  });

  it("rejects JavaScript expressions", () => {
    expect(() => toMarkdown(page("Total: {1 + 1}"))).toThrow(/expressions can not be exported/);
  });

  it("rejects expression attributes", () => {
    expect(() => toMarkdown(page('<Callout type={"tip"}>\nHi\n</Callout>'))).toThrow(
      /string literal/
    );
  });

  it("requires title and description in the frontmatter", () => {
    expect(() => parsePage("bad.mdx", "---\ntitle: Only a title\n---\n\nBody")).toThrow(
      /must define "title" and "description"/
    );
  });
});

describe("headings", () => {
  it("collects h2 and h3 with GitHub-style ids", () => {
    const {headings} = page("## Getting started\n\n### Install it\n\n## Getting started");
    expect(headings).toEqual([
      {depth: 2, id: "getting-started", text: "Getting started"},
      {depth: 3, id: "install-it", text: "Install it"},
      {depth: 2, id: "getting-started-1", text: "Getting started"}
    ]);
  });
});

describe("toSearchDocuments", () => {
  it("creates one document per section and leaves code out", () => {
    const documents = toSearchDocuments(
      page(
        "Intro text.\n\n## Install\n\nRun `npm i`.\n\n```bash\nsecret-command\n```\n\n### Verify\n\nCheck it."
      )
    );
    expect(documents.map(document => document.id)).toEqual([
      "guide/example",
      "guide/example#install",
      "guide/example#verify"
    ]);
    expect(documents[0].text).toBe("An example page. Intro text.");
    expect(documents[1].text).toBe("Run npm i .");
    expect(documents.some(document => document.text.includes("secret-command"))).toBe(false);
  });
});
