import {Button, Text} from "@spica/ui-kit";
import styles from "./Policy.module.scss";
import type {PolicyStatement} from "./policyStatements";

type ConditionalStatementsProps = {
  statements: PolicyStatement[];
  onRemove: (index: number) => void;
};

const ConditionalStatements = ({statements, onRemove}: ConditionalStatementsProps) => {
  if (statements.length === 0) return null;

  return (
    <div className={styles.conditionalStatements}>
      <Text size="medium">Conditional statements</Text>
      <Text size="small">
        These apply only while their condition is true. They are kept as they are when you save. Use
        the API, CLI or MCP to add or edit conditions.
      </Text>
      {statements.map((statement, index) => (
        <div
          key={`${statement.module}:${statement.action}:${index}`}
          className={styles.conditionalStatement}
        >
          <div>
            <div>{statement.action}</div>
            <code className={styles.conditionalStatementCondition}>{statement.condition}</code>
          </div>
          <Button variant="text" color="default" onClick={() => onRemove(index)}>
            Remove
          </Button>
        </div>
      ))}
    </div>
  );
};

export default ConditionalStatements;
