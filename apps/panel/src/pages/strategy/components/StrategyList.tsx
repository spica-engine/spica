import React, { memo } from "react";
import { Button, FlexElement, Icon, Text } from "@spica/ui-kit";
import type { AuthenticationStrategy } from "../../../store/api/authenticationStrategyApi";
import StrategyItem from "./StrategyItem";
import styles from "./StrategyList.module.scss";
import { idOf } from "../../../utils/recordKey";

type StrategyListProps = {
  strategies: AuthenticationStrategy[] | undefined;
  isLoading: boolean;
  error: unknown;
  onSelectStrategy: (strategy: AuthenticationStrategy) => void;
  onDeleteClick: (e: React.MouseEvent, strategy: AuthenticationStrategy) => void;
  onAddStrategy: () => void;
};

const StrategyList = memo(function StrategyList({
  strategies,
  isLoading,
  error,
  onSelectStrategy,
  onDeleteClick,
  onAddStrategy
}: StrategyListProps) {
  if (isLoading) {
    return (
      <>
        {Array.from({ length: 3 }).map((_, index) => (
          <FlexElement
            key={index}
            dimensionX="fill"
            direction="horizontal"
            className={styles.skeletonStrategyItem}
          >
            {" "}
          </FlexElement>
        ))}
      </>
    );
  }

  if (error) {
    return <Text variant="danger">Error loading strategies. Please try again.</Text>;
  }

  if (!strategies || strategies.length === 0) {
    return (
      <div className={styles.emptyState}>
        <Icon name="key" size={28} className={styles.emptyIcon} />
        <div className={styles.emptyTitle}>No sign-in strategies yet</div>
        <p className={styles.emptyDescription}>
          A strategy lets people sign in through an external identity provider over SAML or OAuth,
          instead of with an identifier and password. Add one to connect a provider.
        </p>
        <Button onClick={onAddStrategy}>
          <Icon name="plus" /> Add strategy
        </Button>
      </div>
    );
  }

  return (
    <>
      {strategies.map(strategy => (
        <StrategyItem
          key={idOf(strategy)!}
          strategy={strategy}
          onSelect={onSelectStrategy}
          onDelete={onDeleteClick}
        />
      ))}
    </>
  );
});

export default StrategyList;
