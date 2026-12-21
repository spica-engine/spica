import {describe, it, expect} from "@jest/globals";
import {computeLayeredLayout, nodeWidthFor, NODE_HEIGHT} from "./layered";

const nodes = (ids: string[]) => ids.map(id => ({id, label: `Bucket ${id}`}));

const overlaps = (a: {position: {x: number; y: number}; width: number; height: number}, b: typeof a) =>
  a.position.x < b.position.x + b.width &&
  b.position.x < a.position.x + a.width &&
  a.position.y < b.position.y + b.height &&
  b.position.y < a.position.y + a.height;

describe("computeLayeredLayout", () => {
  it("should place relation targets in later columns", () => {
    const layout = computeLayeredLayout(nodes(["a", "b", "c"]), [
      {from: "a", to: "b"},
      {from: "b", to: "c"}
    ]);
    const x = (id: string) => layout.nodes.find(node => node.id === id)!.position.x;
    expect(x("a")).toBeLessThan(x("b"));
    expect(x("b")).toBeLessThan(x("c"));
  });

  it("should survive cycles", () => {
    const layout = computeLayeredLayout(nodes(["a", "b"]), [
      {from: "a", to: "b"},
      {from: "b", to: "a"}
    ]);
    expect(layout.nodes).toHaveLength(2);
  });

  it("should not overlap nodes with 28 buckets", () => {
    const ids = Array.from({length: 28}, (_, i) => String(i));
    const edges = [
      {from: "0", to: "1"},
      {from: "0", to: "2"},
      {from: "3", to: "1"},
      {from: "4", to: "5"}
    ];
    const layout = computeLayeredLayout(nodes(ids), edges);
    expect(layout.nodes).toHaveLength(28);
    for (let i = 0; i < layout.nodes.length; i++) {
      for (let j = i + 1; j < layout.nodes.length; j++) {
        expect(overlaps(layout.nodes[i], layout.nodes[j])).toBe(false);
      }
    }
    expect(layout.isolatedLabel).not.toBeNull();
    expect(layout.nodes.filter(node => node.isIsolated)).toHaveLength(22);
  });

  it("should leave out isolated buckets when asked", () => {
    const layout = computeLayeredLayout(nodes(["a", "b", "c"]), [{from: "a", to: "b"}], {includeIsolated: false});
    expect(layout.nodes.map(node => node.id).sort()).toEqual(["a", "b"]);
    expect(layout.isolatedLabel).toBeNull();
  });

  it("should size rectangular nodes to their label within bounds", () => {
    expect(nodeWidthFor("A")).toBe(150);
    expect(nodeWidthFor("x".repeat(200))).toBe(280);
    const short = nodeWidthFor("Products");
    const longer = nodeWidthFor("Products and their categories");
    expect(longer).toBeGreaterThan(short);
    const layout = computeLayeredLayout(nodes(["a"]), []);
    expect(layout.nodes[0].height).toBe(NODE_HEIGHT);
  });
});
