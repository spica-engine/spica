import {StringInput, NumberInput, type TypeFluidContainer, FlexElement} from "@spica/ui-kit";
import styles from "./BucketLimitiationsForm.module.scss";
import {memo, useState} from "react";

export type TypeLimitExceedBehaviour = "prevent" | "remove";
export const LIMIT_EXCEED_BEHAVIOUR_OPTIONS = [
  {label: "Do not insert", value: "prevent"},
  {label: "Insert but delete the oldest", value: "remove"}
] as {label: string; value: TypeLimitExceedBehaviour}[];

export type BucketLimitationValues = {
  countLimit?: number;
  limitExceedBehaviour?: string;
};

type BucketLimitationsFormProps = {
  setValues: React.Dispatch<React.SetStateAction<BucketLimitationValues>>;
  values: BucketLimitationValues;
};

const LIMIT_EXCEED_BEHAVIOUR_LABELS = LIMIT_EXCEED_BEHAVIOUR_OPTIONS.map(i => i.label);

const BucketLimitationsForm = ({setValues, values}: BucketLimitationsFormProps) => {
  const [isValuesChanged, setIsValuesChanged] = useState({
    countLimit: false,
    limitExceedBehaviour: false
  });
  const handleCountLimitChange = (countLimit: number | undefined) => {
    setValues(prev => ({...prev, countLimit}));
    setIsValuesChanged(prev => ({...prev, countLimit: true}));
  };

  const handleLimitExceedBehaviourChange = (value: string) => {
    setValues(prev => ({...prev, limitExceedBehaviour: value}));
    setIsValuesChanged(prev => ({...prev, limitExceedBehaviour: true}));
  };
  return (
    <FlexElement direction="vertical" className={styles.formInputs}>
      <NumberInput
        className={`${styles.countLimitInput} ${isValuesChanged.countLimit && styles.activeFormInputs}`}
        onChange={handleCountLimitChange}
        inputProps={{placeholder: "Max Documents"}}
        value={values.countLimit}
        onClick={e => e.stopPropagation()}
      />
      <StringInput
        options={LIMIT_EXCEED_BEHAVIOUR_LABELS}
        className={` ${styles.limitExceedBehaviourInput} ${isValuesChanged.limitExceedBehaviour && styles.activeFormInputs}`}
        value={values.limitExceedBehaviour}
        onChange={handleLimitExceedBehaviourChange}
        iconName="formatListChecks"
        selectProps={
          {
            placeholder: "Choose limit-reached action",
            optionProps: {className: styles.selectOption},
            popupClassName: styles.selectPopup
          } as TypeFluidContainer
        }
      />
    </FlexElement>
  );
};

export default memo(BucketLimitationsForm);
