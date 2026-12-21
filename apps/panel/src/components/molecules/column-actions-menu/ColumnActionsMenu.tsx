
import { MenuGroup } from "@spica/ui-kit";
import MenuActionItem from "../../atoms/menu-action-item/MenuActionItem";
import styles from "./ColumnActionsMenu.module.scss";

interface ColumnActionsMenuProps {
  onEdit?: () => void;
  onMoveRight?: () => void;
  onMoveLeft?: () => void;
  onSortAsc?: () => void;
  onSortDesc?: () => void;
  onHide?: () => void;
  onDelete?: () => void;
  className?: string;
}

const ColumnActionsMenu = ({
  onEdit,
  onMoveRight,
  onMoveLeft,
  onSortAsc,
  onSortDesc,
  onHide,
  onDelete,
  className
}: ColumnActionsMenuProps) => {
  return (
    <MenuGroup
      options={{
        edit: {
          value: onEdit && <MenuActionItem icon="pencil" label="Edit" onClick={onEdit} />,
          className: `${!onEdit ? `${styles.noPadding} ${styles.noBottomBorder}` : undefined} ${styles.groupContainer}`
        },
        actions: {
          value: (
            <>
              {onMoveRight && <MenuActionItem icon="chevronRight" label="Move Right" onClick={onMoveRight} />}
              {onMoveLeft && <MenuActionItem icon="chevronLeft" label="Move Left" onClick={onMoveLeft} />}
              <MenuActionItem icon="arrowUp" label="Sort ascending" onClick={onSortAsc}/>
              <MenuActionItem icon="arrowDown" label="Sort descending" onClick={onSortDesc} />
              {onHide && <MenuActionItem icon="eyeOff" label="Hide column" onClick={onHide} />}
            </>
          ),
          className: `${!onEdit ? styles.noTopBorder : undefined} ${!onDelete ? styles.noBottomBorder : undefined} ${styles.groupContainer}`
        },
        delete: {
          value: onDelete && (
            <MenuActionItem icon="delete" label="Delete" onClick={onDelete} variant="danger" />
          ),
          className: `${!onEdit ? `${styles.noPadding} ${styles.noTopBorder}` : undefined} ${styles.groupContainer}`
        }
      }}
      className={styles.container}
    />
  );
};

export default ColumnActionsMenu;
