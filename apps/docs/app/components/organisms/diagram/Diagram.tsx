import type {ComponentType} from "react";
import {ArchitectureDiagram} from "./ArchitectureDiagram";
import {ResourcesAsCodeDiagram} from "./ResourcesAsCodeDiagram";
import styles from "./Diagram.module.scss";

const DIAGRAMS: Record<string, ComponentType> = {
  architecture: ArchitectureDiagram,
  "resources-as-code": ResourcesAsCodeDiagram
};

interface DiagramProps {
  name: string;
  description: string;
}

export function Diagram({name, description}: DiagramProps) {
  const Content = DIAGRAMS[name];
  if (!Content) {
    throw new Error(`Unknown diagram "${name}".`);
  }
  return (
    <figure className={styles.figure} role="img" aria-label={description}>
      <Content />
    </figure>
  );
}
