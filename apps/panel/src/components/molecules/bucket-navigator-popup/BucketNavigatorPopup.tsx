import {Button, FlexElement, Icon, Popover, Text} from "@spica/ui-kit";
import {memo, useState, type FC} from "react";
import styles from "./BucketNavigatorPopup.module.scss";
import EditBucket from "../../prefabs/edit-bucket/EditBucket";
import type {BucketType} from "../../../store/api/bucketApi";
import CategorySelectCreate from "../category-select-create/CategorySelectCreate";
import {useGetBucketsQuery, useChangeBucketCategoryMutation} from "../../../store/api/bucketApi";
import DeleteBucket from "../../prefabs/delete-bucket/DeleteBucket";

export type TypeBucketNavigatorPopup = {
  className?: string;
  onOpen?: () => void;
  onClose?: () => void;
  isOpen: boolean;
  setIsOpen: React.Dispatch<React.SetStateAction<boolean>>;
  onAddToCategory?: () => void;
  onEdit?: () => void;
  bucket: BucketType;
};

type BucketDialog = "category" | "edit" | "delete" | null;

const BucketNavigatorPopup: FC<TypeBucketNavigatorPopup> = ({className, isOpen, setIsOpen, bucket}) => {
  const [dialog, setDialog] = useState<BucketDialog>(null);

  const {data: buckets = []} = useGetBucketsQuery();
  const [changeBucketCategory] = useChangeBucketCategoryMutation();

  const bucketCategories = Array.from(new Set(buckets.map(item => item.category).filter(Boolean))) as string[];

  const handleChangeBucketCategory = async (bucketId: string, category: string) => {
    return changeBucketCategory({bucketId, category}).unwrap();
  };

  const openDialog = (next: Exclude<BucketDialog, null>) => (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsOpen(false);
    setDialog(next);
  };

  const closeDialog = () => setDialog(null);

  const handleDialogOpenChange = (open: boolean) => {
    if (!open) closeDialog();
  };

  return (
    <div
      className={`${styles.container} ${className || ""}`}
      onClick={e => e.stopPropagation()}
    >
      <Popover
        open={isOpen}
        contentProps={{
          className: styles.popoverContainer
        }}
        onClose={() => setIsOpen(false)}
        content={
          <FlexElement dimensionX={160} direction="vertical" className={styles.popoverContent}>
            <Button
              containerProps={{
                alignment: "leftCenter",
                dimensionX: "fill"
              }}
              color="default"
              onClick={openDialog("category")}
              className={styles.buttons}
            >
              <Icon name="plus" />
              <Text>Add to category</Text>
            </Button>
            <Button
              containerProps={{
                alignment: "leftCenter",
                dimensionX: "fill"
              }}
              color="default"
              onClick={openDialog("edit")}
              className={styles.buttons}
            >
              <Icon name="pencil" />
              <Text>Edit</Text>
            </Button>
            <Button
              containerProps={{
                alignment: "leftCenter",
                dimensionX: "fill"
              }}
              color="default"
              onClick={openDialog("delete")}
              className={styles.buttons}
            >
              <Icon name="delete" className={styles.deleteIcon} />
              <Text variant="danger">Delete</Text>
            </Button>
          </FlexElement>
        }
      >
        <Button
          onClick={e => {
            e.preventDefault();
            e.stopPropagation();
            setIsOpen(prev => !prev);
          }}
          color="transparent"
          variant="icon"
          className={styles.optionsButton}
          title="Bucket actions"
        >
          <Icon name="dotsVertical" size="xs" />
        </Button>
      </Popover>
      {dialog === "category" && (
        <CategorySelectCreate
          changeCategory={handleChangeBucketCategory}
          bucket={bucket}
          categories={bucketCategories}
          onCancel={closeDialog}
        />
      )}
      <EditBucket bucket={bucket} isOpen={dialog === "edit"} onOpenChange={handleDialogOpenChange} />
      <DeleteBucket bucket={bucket} isOpen={dialog === "delete"} onOpenChange={handleDialogOpenChange} />
    </div>
  );
};

export default memo(BucketNavigatorPopup);
