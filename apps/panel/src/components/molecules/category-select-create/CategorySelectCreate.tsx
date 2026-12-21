import {
  Button,
  FlexElement,
  FluidContainer,
  Icon,
  Input,
  Modal,
  Text
} from "@spica/ui-kit";
import styles from "./CategorySelectCreate.module.scss";
import {memo, useCallback, useMemo, useState} from "react";
import truncateText from "../../../utils/truncate-text";
import type {BucketType} from "../../../store/api/bucketApi";
import { idOf } from "../../../utils/recordKey";

type CategorySelectCreateProps = {
  bucket: BucketType;
  categories: string[];
  onCancel?: () => void;
  changeCategory: (bucketId: string, category: string) => Promise<any>;
};

const CategorySelectCreate = ({
  bucket,
  categories,
  onCancel,
  changeCategory
}: CategorySelectCreateProps) => {
  const [textValue, setTextValue] = useState("");
  const [focused, setFocused] = useState(false);

  const filteredCategories = useMemo(
    () => categories.filter(i => i.toLowerCase().includes(textValue.toLowerCase())),
    [categories, textValue]
  );

  const [error, setError] = useState<string | null>(null);

  const handleSubmit = useCallback(
    (value: string) => {
      const category = value.trim();
      if (!category) return;
      setError(null);
      changeCategory(idOf(bucket)!, category)
        .then(() => onCancel?.())
        .catch(err => setError(err?.data?.message ?? "Failed to change the category."));
    },
    [bucket, changeCategory, onCancel]
  );

  const trimmedValue = textValue.trim();
  const truncatedCategoryName = truncateText(trimmedValue, 32);
  const isExistingCategory = categories.some(c => c.toLowerCase() === trimmedValue.toLowerCase());

  return (
    <Modal
      showCloseButton={false}
      onClose={onCancel}
      className={styles.modal}
      isOpen
      onClick={e => e.stopPropagation()}
    >
      <Modal.Header
        onClick={e => e.stopPropagation()}
        className={styles.header}
        prefix={{
          children: (
            <Text className={styles.title}>
              Move "{bucket.title}" to {truncatedCategoryName ? "category" : "a category"}
              {truncatedCategoryName && (
                <span className={styles.dynamic}>&nbsp;"{truncatedCategoryName}"</span>
              )}
            </Text>
          )
        }}
      />
      <Modal.Body className={styles.modalBody}>
        <FluidContainer
          mode="fill"
          dimensionX={"fill"}
          direction="vertical"
          gap={20}
          prefix={{
            className: styles.inputSection,
            children: (
              <FlexElement gap={filteredCategories.length > 0 ? 10 : 0} direction="vertical" dimensionX="fill">
                <FlexElement gap={10} className={styles.inputContainer}>
                  <Icon name="formatQuoteClose" size="md" />
                  <Input
                    className={styles.input}
                    onChange={e => setTextValue(e.target.value)}
                    placeholder="Find or create a category"
                    value={textValue}
                    onFocus={() => setFocused(true)}
                    onKeyDown={e => {
                      if (e.key === "Enter") handleSubmit(textValue);
                    }}
                  />
                </FlexElement>
                {error && <Text variant="danger">{error}</Text>}
                {focused && (
                  <FlexElement
                    className={styles.optionsContainer}
                    direction="vertical"
                    alignment="leftTop"
                    gap={0}
                  >
                    {filteredCategories.map(option => {
                      return (
                        <Text
                          onClick={() => handleSubmit(option)}
                          className={styles.option}
                          key={option}
                        >
                          {option}
                        </Text>
                      );
                    })}
                  </FlexElement>
                )}
              </FlexElement>
            )
          }}
        />
      </Modal.Body>
      <Modal.Footer
        dimensionX="fill"
        alignment="rightCenter"
        className={styles.modalFooter}
        prefix={{
          children: (
            <Button
              color="primary"
              onClick={() => handleSubmit(textValue)}
              className={styles.addButton}
              disabled={!trimmedValue}
            >
              <Icon name={isExistingCategory ? "check" : "plus"} size="sm" />
              {!trimmedValue ? (
                <span className={styles.prefix}>Type a category name</span>
              ) : isExistingCategory ? (
                <>
                  <span className={styles.prefix}>Move to</span>
                  <span className={styles.dynamic}>&nbsp;"{truncatedCategoryName}"</span>
                </>
              ) : (
                <>
                  <span className={styles.prefix}>Add</span>
                  <span className={styles.dynamic}>&nbsp;"{truncatedCategoryName}"&nbsp;</span>
                  <span className={styles.suffix}>as new category</span>
                </>
              )}
            </Button>
          )
        }}
        suffix={{
          children: (
            <Button variant="text" onClick={() => onCancel?.()} className={styles.cancelButton}>
              <Icon name="close" size="sm" />
              Cancel
            </Button>
          )
        }}
      />
    </Modal>
  );
};

export default memo(CategorySelectCreate);
