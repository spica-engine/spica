import {memo} from "react";
import {Handle, Position, type NodeProps, type Node as RFNode} from "@xyflow/react";
import {Icon, type IconName} from "@spica/ui-kit";
import styles from "./BucketDiagramNode.module.scss";

export type NodeFocusVariant = "focused" | "related" | "unfocused";

export type BucketDiagramNodeData = {
  bucketId: string;
  title: string;
  icon: IconName;
  width: number;
  height: number;
  fieldCount: number;
  relationCount: number;
  isIsolated: boolean;
  focus?: NodeFocusVariant;
  selected?: boolean;
};

export type BucketDiagramFlowNode = RFNode<BucketDiagramNodeData, "bucketNode">;

const focusClassMap: Record<NodeFocusVariant, string> = {
  focused: styles.focused,
  related: styles.related,
  unfocused: styles.unfocused
};

const BucketDiagramNode = ({data}: NodeProps<BucketDiagramFlowNode>) => {
  const {title, icon, width, height, fieldCount, relationCount, isIsolated, focus, selected} = data;

  const classNames = [
    styles.bucketDiagramNode,
    isIsolated ? styles.isolated : "",
    selected ? styles.selected : "",
    focus ? focusClassMap[focus] : ""
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <div className={classNames} style={{width, height}} title={title}>
      <Handle type="target" position={Position.Left} className={styles.handle} />
      <Handle type="source" position={Position.Right} className={styles.handle} />

      <Icon name={icon} className={styles.icon} />
      <div className={styles.body}>
        <span className={styles.title}>{title}</span>
        <div className={styles.meta}>
          <span className={styles.metaItem} title={`${fieldCount} fields`}>
            <Icon name="fields" size="xs" />
            {fieldCount}
          </span>
          <span className={styles.metaItem} title={`${relationCount} relations`}>
            <Icon name="accountTree" size="xs" />
            {relationCount}
          </span>
        </div>
      </div>
    </div>
  );
};

export default memo(BucketDiagramNode);
