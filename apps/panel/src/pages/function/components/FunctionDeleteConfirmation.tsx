import {Icon} from "@spica/ui-kit";
import Confirmation from "../../../components/molecules/confirmation/Confirmation";

type FunctionDeleteConfirmationProps = {
  isOpen: boolean;
  /** The user types this name to confirm. */
  functionName: string;
  loading: boolean;
  error?: string;
  onConfirm: () => void;
  onCancel: () => void;
};

const FunctionDeleteConfirmation = ({
  isOpen,
  functionName,
  loading,
  error,
  onConfirm,
  onCancel,
}: FunctionDeleteConfirmationProps) => {
  if (!isOpen) {
    return null;
  }

  return (
    <Confirmation
      title="DELETE FUNCTION"
      description={
        <>
          <span>This action will permanently delete this function.</span>
          <span>
            Please type <strong>{functionName}</strong> to confirm deletion.
          </span>
        </>
      }
      inputPlaceholder="Type Here"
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
      confirmCondition={input => input === functionName}
      showInput
      onConfirm={onConfirm}
      onCancel={onCancel}
      loading={loading}
      error={error}
    />
  );
};

export default FunctionDeleteConfirmation;