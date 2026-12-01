import type {BlockContent, PhrasingContent, RootContent} from "mdast";
import type {MdxJsxFlowElement, MdxJsxTextElement} from "mdast-util-mdx-jsx";
import {toString} from "mdast-util-to-string";

export type JsxElement = MdxJsxFlowElement | MdxJsxTextElement;

export type ComponentExporter = (node: JsxElement) => RootContent[];

const CALLOUT_LABELS: Record<string, string> = {
  note: "Note",
  info: "Info",
  tip: "Tip",
  warning: "Warning",
  danger: "Danger"
};

export function getAttribute(node: JsxElement, name: string): string | undefined {
  for (const attribute of node.attributes) {
    if (attribute.type != "mdxJsxAttribute" || attribute.name != name) {
      continue;
    }
    if (attribute.value == null) {
      return "true";
    }
    if (typeof attribute.value == "string") {
      return attribute.value;
    }
    throw new Error(
      `<${node.name} ${name}={...}> uses an expression. Use a string literal so the page can be exported to Markdown.`
    );
  }
  return undefined;
}

function requireAttribute(node: JsxElement, name: string): string {
  const value = getAttribute(node, name);
  if (value == undefined) {
    throw new Error(`<${node.name}> requires the "${name}" attribute.`);
  }
  return value;
}

function paragraph(children: PhrasingContent[]): RootContent {
  return {type: "paragraph", children};
}

function strong(value: string): PhrasingContent {
  return {type: "strong", children: [{type: "text", value}]};
}

function asBlocks(children: RootContent[]): BlockContent[] {
  return children.map(child =>
    child.type == "text" || child.type == "inlineCode" || child.type == "strong"
      ? (paragraph([child]) as BlockContent)
      : (child as BlockContent)
  );
}

function childElements(node: JsxElement, name: string): JsxElement[] {
  return node.children.filter(
    (child): child is JsxElement =>
      (child.type == "mdxJsxFlowElement" || child.type == "mdxJsxTextElement") && child.name == name
  );
}

function titledSections(node: JsxElement, childName: string): RootContent[] {
  return childElements(node, childName).flatMap(child => [
    paragraph([strong(requireAttribute(child, "title"))]),
    ...(child.children as RootContent[])
  ]);
}

export const componentExporters: Record<string, ComponentExporter> = {
  Callout(node) {
    const type = getAttribute(node, "type") ?? "note";
    const title = getAttribute(node, "title");
    const label = title ? `${CALLOUT_LABELS[type] ?? "Note"}: ${title}` : CALLOUT_LABELS[type];
    return [
      {
        type: "blockquote",
        children: [
          paragraph([strong(label ?? "Note")]) as BlockContent,
          ...asBlocks(node.children as RootContent[])
        ]
      }
    ];
  },

  Tabs(node) {
    return titledSections(node, "Tab");
  },

  Tab(node) {
    return [
      paragraph([strong(requireAttribute(node, "title"))]),
      ...(node.children as RootContent[])
    ];
  },

  CodeGroup(node) {
    return node.children as RootContent[];
  },

  Steps(node) {
    return [
      {
        type: "list",
        ordered: true,
        spread: true,
        children: childElements(node, "Step").map(step => ({
          type: "listItem",
          spread: true,
          children: [
            paragraph([strong(requireAttribute(step, "title"))]) as BlockContent,
            ...asBlocks(step.children as RootContent[])
          ]
        }))
      }
    ];
  },

  Step(node) {
    return [
      paragraph([strong(requireAttribute(node, "title"))]),
      ...(node.children as RootContent[])
    ];
  },

  CardGroup(node) {
    return [
      {
        type: "list",
        ordered: false,
        spread: false,
        children: childElements(node, "Card").map(card => {
          const description = toString(card).trim();
          const link: PhrasingContent = {
            type: "link",
            url: requireAttribute(card, "href"),
            children: [{type: "text", value: requireAttribute(card, "title")}]
          };
          return {
            type: "listItem",
            spread: false,
            children: [
              paragraph(
                description ? [link, {type: "text", value: `: ${description}`}] : [link]
              ) as BlockContent
            ]
          };
        })
      }
    ];
  },

  Card(node) {
    return [
      paragraph([
        {
          type: "link",
          url: requireAttribute(node, "href"),
          children: [{type: "text", value: requireAttribute(node, "title")}]
        }
      ])
    ];
  },

  Screenshot(node) {
    const caption = getAttribute(node, "caption");
    const image = paragraph([
      {type: "image", url: requireAttribute(node, "src"), alt: requireAttribute(node, "alt")}
    ]);
    return caption
      ? [image, paragraph([{type: "emphasis", children: [{type: "text", value: caption}]}])]
      : [image];
  },

  Endpoint(node) {
    const method = requireAttribute(node, "method").toUpperCase();
    const path = requireAttribute(node, "path");
    return [paragraph([{type: "inlineCode", value: `${method} ${path}`}])];
  },

  Badge(node) {
    return [{type: "text", value: `(${toString(node)})`}];
  },

  Kbd(node) {
    return [{type: "inlineCode", value: toString(node)}];
  },

  Accordion(node) {
    return [
      paragraph([strong(requireAttribute(node, "title"))]),
      ...(node.children as RootContent[])
    ];
  },

  Diagram(node) {
    const description = requireAttribute(node, "description");
    return [
      paragraph([{type: "emphasis", children: [{type: "text", value: `Diagram: ${description}`}]}])
    ];
  }
};
