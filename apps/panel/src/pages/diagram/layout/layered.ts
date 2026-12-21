export interface LayeredInputNode {
  id: string;
  label: string;
}

export interface LayeredEdge {
  from: string;
  to: string;
}

export interface LayeredNode {
  id: string;
  position: {x: number; y: number};
  width: number;
  height: number;
  degree: number;
  relationCount: number;
  isIsolated: boolean;
}

export interface LayeredLayout {
  nodes: LayeredNode[];
  isolatedLabel: {position: {x: number; y: number}} | null;
}

export const NODE_HEIGHT = 64;
const NODE_MIN_WIDTH = 150;
const NODE_MAX_WIDTH = 280;
const CHAR_WIDTH = 7.6;
const NODE_CHROME = 64;
const LAYER_GAP = 120;
const ROW_GAP = 28;
const COMPONENT_GAP = 90;
const GRID_GAP_X = 32;
const GRID_GAP_Y = 24;

export function nodeWidthFor(label: string): number {
  return Math.round(Math.min(NODE_MAX_WIDTH, Math.max(NODE_MIN_WIDTH, label.length * CHAR_WIDTH + NODE_CHROME)));
}

function connectedComponents(ids: string[], neighbours: Map<string, Set<string>>): string[][] {
  const seen = new Set<string>();
  const components: string[][] = [];
  for (const id of ids) {
    if (seen.has(id)) continue;
    const component: string[] = [];
    const stack = [id];
    seen.add(id);
    while (stack.length) {
      const current = stack.pop()!;
      component.push(current);
      for (const next of neighbours.get(current) ?? []) {
        if (!seen.has(next)) {
          seen.add(next);
          stack.push(next);
        }
      }
    }
    components.push(component);
  }
  return components.sort((a, b) => b.length - a.length);
}

function assignLayers(component: string[], edges: LayeredEdge[]): Map<string, number> {
  const members = new Set(component);
  const outgoing = new Map<string, string[]>();
  const indegree = new Map<string, number>();
  component.forEach(id => {
    outgoing.set(id, []);
    indegree.set(id, 0);
  });
  const seenPairs = new Set<string>();
  for (const edge of edges) {
    if (!members.has(edge.from) || !members.has(edge.to) || edge.from === edge.to) continue;
    const key = `${edge.from}->${edge.to}`;
    if (seenPairs.has(key)) continue;
    seenPairs.add(key);
    outgoing.get(edge.from)!.push(edge.to);
    indegree.set(edge.to, (indegree.get(edge.to) ?? 0) + 1);
  }

  const layer = new Map<string, number>();
  const remaining = new Map(indegree);
  const queue = component.filter(id => remaining.get(id) === 0);
  queue.forEach(id => layer.set(id, 0));
  const processed = new Set<string>();

  const drain = () => {
    while (queue.length) {
      const id = queue.shift()!;
      if (processed.has(id)) continue;
      processed.add(id);
      for (const next of outgoing.get(id) ?? []) {
        if (processed.has(next)) continue;
        layer.set(next, Math.max(layer.get(next) ?? 0, (layer.get(id) ?? 0) + 1));
        const left = (remaining.get(next) ?? 1) - 1;
        remaining.set(next, left);
        if (left <= 0) queue.push(next);
      }
    }
  };

  drain();
  while (processed.size < component.length) {
    const next = component
      .filter(id => !processed.has(id))
      .sort((a, b) => (remaining.get(a) ?? 0) - (remaining.get(b) ?? 0))[0];
    layer.set(next, layer.get(next) ?? 0);
    remaining.set(next, 0);
    queue.push(next);
    drain();
  }

  return layer;
}

function orderLayers(layers: string[][], neighbours: Map<string, Set<string>>, labels: Map<string, string>) {
  layers.forEach(layer => layer.sort((a, b) => (labels.get(a) ?? "").localeCompare(labels.get(b) ?? "")));
  const indexOf = new Map<string, number>();
  const refresh = () => layers.forEach(layer => layer.forEach((id, index) => indexOf.set(id, index)));
  refresh();

  const barycenter = (id: string, reference: string[]) => {
    const refSet = new Set(reference);
    const positions = [...(neighbours.get(id) ?? [])].filter(n => refSet.has(n)).map(n => indexOf.get(n)!);
    if (!positions.length) return indexOf.get(id)!;
    return positions.reduce((sum, value) => sum + value, 0) / positions.length;
  };

  for (let sweep = 0; sweep < 4; sweep++) {
    const downward = sweep % 2 === 0;
    const range = downward
      ? layers.map((_, i) => i).slice(1)
      : layers.map((_, i) => i).slice(0, -1).reverse();
    for (const i of range) {
      const reference = layers[downward ? i - 1 : i + 1];
      const weights = new Map(layers[i].map(id => [id, barycenter(id, reference)]));
      layers[i].sort((a, b) => weights.get(a)! - weights.get(b)!);
      refresh();
    }
  }
}

export function computeLayeredLayout(
  inputNodes: LayeredInputNode[],
  edges: LayeredEdge[],
  options: {includeIsolated?: boolean} = {}
): LayeredLayout {
  const includeIsolated = options.includeIsolated ?? true;
  const ids = inputNodes.map(node => node.id);
  const known = new Set(ids);
  const labels = new Map(inputNodes.map(node => [node.id, node.label]));
  const neighbours = new Map<string, Set<string>>(ids.map(id => [id, new Set<string>()]));
  const relationCount = new Map<string, number>(ids.map(id => [id, 0]));

  const validEdges = edges.filter(edge => known.has(edge.from) && known.has(edge.to) && edge.from !== edge.to);
  for (const edge of validEdges) {
    neighbours.get(edge.from)!.add(edge.to);
    neighbours.get(edge.to)!.add(edge.from);
    relationCount.set(edge.from, (relationCount.get(edge.from) ?? 0) + 1);
    relationCount.set(edge.to, (relationCount.get(edge.to) ?? 0) + 1);
  }

  const connectedIds = ids.filter(id => neighbours.get(id)!.size > 0);
  const isolatedIds = ids.filter(id => neighbours.get(id)!.size === 0);

  const placed: LayeredNode[] = [];
  const widthOf = (id: string) => nodeWidthFor(labels.get(id) ?? id);
  let offsetY = 0;
  let maxRight = 0;

  for (const component of connectedComponents(connectedIds, neighbours)) {
    const layerOf = assignLayers(component, validEdges);
    const layerCount = Math.max(...component.map(id => layerOf.get(id) ?? 0)) + 1;
    const layers: string[][] = Array.from({length: layerCount}, () => []);
    component.forEach(id => layers[layerOf.get(id) ?? 0].push(id));
    orderLayers(layers, neighbours, labels);

    const columnHeights = layers.map(layer => layer.length * NODE_HEIGHT + (layer.length - 1) * ROW_GAP);
    const componentHeight = Math.max(...columnHeights);
    let x = 0;
    layers.forEach((layer, layerIndex) => {
      const columnWidth = Math.max(...layer.map(widthOf));
      let y = offsetY + (componentHeight - columnHeights[layerIndex]) / 2;
      for (const id of layer) {
        const width = widthOf(id);
        placed.push({
          id,
          position: {x: x + (columnWidth - width) / 2, y},
          width,
          height: NODE_HEIGHT,
          degree: neighbours.get(id)!.size,
          relationCount: relationCount.get(id) ?? 0,
          isIsolated: false
        });
        y += NODE_HEIGHT + ROW_GAP;
      }
      x += columnWidth + LAYER_GAP;
    });
    maxRight = Math.max(maxRight, x - LAYER_GAP);
    offsetY += componentHeight + COMPONENT_GAP;
  }

  let isolatedLabel: LayeredLayout["isolatedLabel"] = null;
  if (includeIsolated && isolatedIds.length) {
    const sorted = [...isolatedIds].sort((a, b) => (labels.get(a) ?? "").localeCompare(labels.get(b) ?? ""));
    const cellWidth = Math.max(...sorted.map(widthOf));
    const widthBased = Math.floor((maxRight + GRID_GAP_X) / (cellWidth + GRID_GAP_X));
    const columns = Math.min(sorted.length, Math.max(1, widthBased, Math.ceil(Math.sqrt(sorted.length * 1.5))));
    isolatedLabel = {position: {x: 0, y: offsetY}};
    const gridTop = offsetY + 40;
    sorted.forEach((id, index) => {
      const column = index % columns;
      const row = Math.floor(index / columns);
      const width = widthOf(id);
      placed.push({
        id,
        position: {
          x: column * (cellWidth + GRID_GAP_X) + (cellWidth - width) / 2,
          y: gridTop + row * (NODE_HEIGHT + GRID_GAP_Y)
        },
        width,
        height: NODE_HEIGHT,
        degree: 0,
        relationCount: 0,
        isIsolated: true
      });
    });
  }

  return {nodes: placed, isolatedLabel};
}
