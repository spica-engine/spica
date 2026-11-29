import {Tabs as RadixTabs} from "radix-ui";
import {useId, type ReactNode} from "react";
import {flattenElements} from "~/lib/flatten-elements";
import styles from "./Tabs.module.scss";

interface TabProps {
  title: string;
  children: ReactNode;
}

export function Tab({children}: TabProps) {
  return <>{children}</>;
}

export function Tabs({children}: {children: ReactNode}) {
  const id = useId();
  const tabs = flattenElements<TabProps>(children).filter(
    child => typeof child.props.title == "string"
  );

  return (
    <RadixTabs.Root className={styles.tabs} defaultValue={`${id}-0`}>
      <RadixTabs.List className={styles.list}>
        {tabs.map((tab, index) => (
          <RadixTabs.Trigger key={index} value={`${id}-${index}`} className={styles.trigger}>
            {tab.props.title}
          </RadixTabs.Trigger>
        ))}
      </RadixTabs.List>
      {tabs.map((tab, index) => (
        <RadixTabs.Content key={index} value={`${id}-${index}`} className={styles.panel}>
          {tab.props.children}
        </RadixTabs.Content>
      ))}
    </RadixTabs.Root>
  );
}
