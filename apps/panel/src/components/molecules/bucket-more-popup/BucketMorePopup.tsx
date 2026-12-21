import {Button, FlexElement, FluidContainer, Icon, Popover, Text, Checkbox} from "@spica/ui-kit";
import {
  memo,
  useEffect,
  useState,
  type FC,
  useCallback,
} from "react";
import styles from "./BucketMorePopup.module.scss";
import {
  useUpdateBucketMutation,
  useDeleteBucketHistoryMutation,
  useCreateBucketFieldMutation,
  type BucketType,
  type UpdateBucketRequest
} from "../../../store/api/bucketApi";
import Confirmation from "../confirmation/Confirmation";
import BucketRules from "../bucket-rules/BucketRules";
import FieldSecurityOverview from "../field-security-overview/FieldSecurityOverview";
import BucketLimitationsForm, {
  LIMIT_EXCEED_BEHAVIOUR_OPTIONS,
  type BucketLimitationValues
} from "../bucket-limitations-form/BucketLimitationsForm";
import { idOf } from "../../../utils/recordKey";

const apiErrorMessage = (error: unknown, fallback: string): string => {
  const data = (error as {data?: unknown})?.data;
  if (typeof data === "string" && data) return data;
  const message = (data as {message?: string})?.message ?? (error as {message?: string})?.message;
  return message || fallback;
};

type TypeBucketMorePopup = {
  className?: string;
  bucket: BucketType;
  onOpen?: () => void;
  onClose?: () => void;
  onManageIndexes?: () => void;
};

const BucketMorePopup: FC<TypeBucketMorePopup> = ({className, bucket, onManageIndexes}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [isBucketRulesOpen, setIsBucketRulesOpen] = useState(false);
  const [isFieldSecurityOpen, setIsFieldSecurityOpen] = useState(false);
  const [isDeleteHistoryConfirmationOpen, setIsDeleteHistoryConfirmationOpen] = useState(false);
  const [deleteHistoryError, setDeleteHistoryError] = useState<null | string>(null);

  const getInitialBucketLimitations = useCallback(
    () => ({
      countLimit: bucket?.documentSettings?.countLimit,
      limitExceedBehaviour: LIMIT_EXCEED_BEHAVIOUR_OPTIONS.find(
        i => i.value === bucket?.documentSettings?.limitExceedBehaviour
      )?.label
    }),
    [bucket?.documentSettings]
  );

  const [bucketLimitationValues, setBucketLimitationValues] =
    useState<BucketLimitationValues>(getInitialBucketLimitations);

  useEffect(() => {
    setBucketLimitationValues(getInitialBucketLimitations());
  }, [bucket]);

  const [updateBucket] = useUpdateBucketMutation();
  const [createBucketField] = useCreateBucketFieldMutation();
  const [deleteBucketHistory, { isLoading: deleteBucketHistoryLoading, error: deleteBucketHistoryError }] = useDeleteBucketHistoryMutation();

  const [settingsError, setSettingsError] = useState<string | null>(null);
  const [savingSettings, setSavingSettings] = useState(false);
  const [historyChecked, setHistoryChecked] = useState(Boolean(bucket?.history));
  const [limitationChecked, setLimitationChecked] = useState(Boolean(bucket?.documentSettings));

  useEffect(() => {
    setHistoryChecked(Boolean(bucket?.history));
    setLimitationChecked(Boolean(bucket?.documentSettings));
  }, [bucket?.history, bucket?.documentSettings]);

  const saveBucketSettings = useCallback(
    async (changes: Partial<BucketType>) => {
      const {section, index, ...rest} = bucket as Record<string, any>;
      const body = {...rest, ...changes} as UpdateBucketRequest;
      setSavingSettings(true);
      setSettingsError(null);
      try {
        await updateBucket({id: idOf(bucket)!, body}).unwrap();
        return true;
      } catch (error) {
        setSettingsError(apiErrorMessage(error, "Could not update the bucket."));
        return false;
      } finally {
        setSavingSettings(false);
      }
    },
    [bucket, updateBucket]
  );

  const handleChangeLimitation = async () => {
    if (!limitationChecked) {
      setSettingsError(null);
      setLimitationChecked(true);
      return;
    }
    setLimitationChecked(false);
    if (!bucket?.documentSettings) return;
    const saved = await saveBucketSettings({documentSettings: undefined});
    if (!saved) setLimitationChecked(true);
  };

  const handleSaveLimitation = async () => {
    const countLimit = Number(bucketLimitationValues.countLimit);
    const limitExceedBehaviour = LIMIT_EXCEED_BEHAVIOUR_OPTIONS.find(
      option => option.label === bucketLimitationValues.limitExceedBehaviour
    )?.value;
    if (!Number.isInteger(countLimit) || countLimit < 1) {
      setSettingsError("Max documents must be a whole number greater than 0.");
      return;
    }
    if (!limitExceedBehaviour) {
      setSettingsError("Choose what happens when the limit is reached.");
      return;
    }
    await saveBucketSettings({documentSettings: {countLimit, limitExceedBehaviour}});
  };

  const handleConfigureLimitation = async () => {
    setLimitationChecked(Boolean(bucket?.documentSettings));
    setBucketLimitationValues(getInitialBucketLimitations());
    setSettingsError(null);
  };

  const handleChangeHistory = async () => {
    const next = !historyChecked;
    setHistoryChecked(next);
    const saved = await saveBucketSettings({history: next});
    if (!saved) setHistoryChecked(!next);
  };

  useEffect(() => {
    if (deleteBucketHistoryError) {
      const errorMessage = typeof deleteBucketHistoryError === 'string' 
        ? deleteBucketHistoryError 
        : 'message' in deleteBucketHistoryError && deleteBucketHistoryError.message 
          ? deleteBucketHistoryError.message 
          : 'An error occurred';
      setDeleteHistoryError(errorMessage);
    }
  }, [deleteBucketHistoryError]);

  const handleDeleteHistory = async () => {
    try {
      const result = await deleteBucketHistory(bucket);
      if (result.data) {
        handleCloseHistoryConfirmation();
      }
    } catch (err) {
      console.error(err);
    }
  };

  const handleOpen = () => setIsOpen(true);
  const handleClose = () => {
    setIsOpen(false);
    handleConfigureLimitation();
  };

  const handleCloseBucketRules = () => setIsBucketRulesOpen(false);

  const handleOpenBucketRules = () => {
    handleClose();
    setIsBucketRulesOpen(true);
  };

  const handleCloseFieldSecurity = () => setIsFieldSecurityOpen(false);

  const handleOpenFieldSecurity = () => {
    handleClose();
    setIsFieldSecurityOpen(true);
  };

  // Persist a single field's read ACL by PUTting the whole bucket with the one
  // property mutated — the same field-save path field edits already use.
  const handleSaveFieldSecurity = useCallback(
    async (fieldKey: string, acl: string | undefined) => {
      const property = bucket.properties?.[fieldKey];
      if (!property) return;

      const nextProperty = {...property};
      if (acl) nextProperty.acl = acl;
      else delete nextProperty.acl;

      const modifiedBucket: BucketType = {
        ...bucket,
        properties: {...bucket.properties, [fieldKey]: nextProperty}
      };

      await createBucketField(modifiedBucket).unwrap();
    },
    [bucket, createBucketField]
  );

  const handleManageIndexes = () => {
    handleClose();
    onManageIndexes?.();
  };

  const handleOpenDeleteHistoryConfirmation = () => {
    handleClose();
    setIsDeleteHistoryConfirmationOpen(true);
  };

  const handleCloseHistoryConfirmation = () => {
    setDeleteHistoryError(null);
    setIsDeleteHistoryConfirmationOpen(false);
  };

  return (
    <div className={`${styles.container} ${className || ""}`}>
      <Popover
        open={isOpen}
        onClose={handleClose}
        contentProps={{className: styles.popoverContainer}}
        content={
          <FluidContainer
            gap={0}
            direction="vertical"
            className={styles.popoverContent}
            alignment="leftTop"
            prefix={{
              className: styles.configureRulesContainer,
              children: (
                <FlexElement alignment="leftCenter" direction="vertical" gap={0}>
                  <Button variant="text" onClick={handleOpenBucketRules}>
                    <Icon name="security" />
                    <Text>Configure rules</Text>
                  </Button>
                  <Button variant="text" onClick={handleOpenFieldSecurity}>
                    <Icon name="eye" />
                    <Text>Field Security</Text>
                  </Button>
                  {onManageIndexes && (
                    <Button variant="text" onClick={handleManageIndexes}>
                      <Icon name="viewList" />
                      <Text>Manage indexes</Text>
                    </Button>
                  )}
                </FlexElement>
              )
            }}
            root={{
              className: styles.historyContainer,
              children: (
                <FlexElement direction="vertical" alignment="leftTop" gap={0}>
                  <Checkbox
                    label="History"
                    checked={historyChecked}
                    disabled={savingSettings}
                    onChange={handleChangeHistory}
                    className={styles.historyCheckbox}
                    gap={10}
                  />
                  {historyChecked && bucket?.history && (
                    <Button
                      variant="text"
                      onClick={handleOpenDeleteHistoryConfirmation}
                      className={styles.historyButton}
                    >
                      <Icon name="delete" className={styles.danger} />
                      <Text>Remove History</Text>
                    </Button>
                  )}
                </FlexElement>
              )
            }}
            suffix={{
              className: styles.limitationsContainer,
              children: (
                <FlexElement gap={5} direction="vertical" alignment="leftTop">
                  <Checkbox
                    label="Limitations"
                    checked={limitationChecked}
                    disabled={savingSettings}
                    onChange={handleChangeLimitation}
                    className={styles.limitationsCheckbox}
                    gap={10}
                  />
                  {limitationChecked && (
                    <>
                      <BucketLimitationsForm
                        values={bucketLimitationValues}
                        setValues={setBucketLimitationValues}
                      />
                      <Button
                        variant="outlined"
                        color="default"
                        onClick={handleSaveLimitation}
                        loading={savingSettings}
                        disabled={savingSettings}
                        className={styles.saveLimitsButton}
                      >
                        <Icon name="save" />
                        <Text>Save limits</Text>
                      </Button>
                    </>
                  )}
                  {settingsError && (
                    <Text variant="danger" className={styles.settingsError}>
                      {settingsError}
                    </Text>
                  )}
                </FlexElement>
              )
            }}
          />
        }
      >
        <Button shape="chip" variant="outlined" color="default" onClick={handleOpen}>
          <Icon name="dotsVertical" />
          More
        </Button>
      </Popover>
      {isDeleteHistoryConfirmationOpen && (
        <Confirmation
          title="DELETE HISTORY"
          inputPlaceholder="Type Here"
          description={
            <>
              <span className={styles.confirmText}>This action will permanently delete the history.</span>
              <span>
                Please type <strong>Delete History</strong> to confirm deletion.
              </span>
            </>
          }
          confirmLabel={
            <>
              <Icon name="delete" />
              Delete
            </>
          }
          cancelLabel={
            <>
              <Icon name="close" />
              Cancel
            </>
          }
          confirmCondition={input => input === "Delete History"}
          loading={deleteBucketHistoryLoading}
          onConfirm={handleDeleteHistory}
          onCancel={handleCloseHistoryConfirmation}
          error={deleteHistoryError}
        />
      )}
      {isBucketRulesOpen && <BucketRules bucket={bucket} onClose={handleCloseBucketRules} />}
      {isFieldSecurityOpen && (
        <FieldSecurityOverview
          bucket={bucket}
          onSaveField={handleSaveFieldSecurity}
          onClose={handleCloseFieldSecurity}
        />
      )}
    </div>
  );
};

export default memo(BucketMorePopup);
