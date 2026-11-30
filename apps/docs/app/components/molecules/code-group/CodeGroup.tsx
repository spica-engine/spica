import {Tabs as RadixTabs} from "radix-ui";
import {cloneElement, useId, type ReactNode} from "react";
import type {CodeBlockProps} from "../code-block/CodeBlock";
import styles from "./CodeGroup.module.scss";
import {flattenElements} from "~/lib/flatten-elements";

export function CodeGroup({children}: {children: ReactNode}) {
  const id = useId();
  const blocks = flattenElements<CodeBlockProps>(children);

  return (
    <RadixTabs.Root className={styles.group} defaultValue={`${id}-0`}>
      <RadixTabs.List className={styles.list}>
        {blocks.map((block, index) => (
          <RadixTabs.Trigger key={index} value={`${id}-${index}`} className={styles.trigger}>
            {block.props["data-title"] ?? block.props["data-language"] ?? `Example ${index + 1}`}
          </RadixTabs.Trigger>
        ))}
      </RadixTabs.List>
      {blocks.map((block, index) => (
        <RadixTabs.Content key={index} value={`${id}-${index}`} className={styles.panel}>
          {cloneElement(block, {embedded: true})}
        </RadixTabs.Content>
      ))}
    </RadixTabs.Root>
  );
}
