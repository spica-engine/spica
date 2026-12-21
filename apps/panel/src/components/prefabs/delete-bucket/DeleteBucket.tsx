import React, { useState, type FC, type ReactNode } from 'react'
import Confirmation from '../../molecules/confirmation/Confirmation'
import type {BucketType} from "../../../store/api/bucketApi";
import { Icon } from '@spica/ui-kit';
import styles from "./DeleteBucket.module.scss"
import { useDeleteBucketMutation, useGetBucketsQuery } from '../../../store/api/bucketApi';
import { useLocation, useNavigate } from 'react-router-dom';
import { idOf } from "../../../utils/recordKey";
import { neighborAfterRemoval, sortBucketsForNavigation } from "../navigations/bucket-navigation/bucketSearch";

type DeleteBucketProps = {
    bucket: BucketType;
    isOpen?: boolean;
    onOpenChange?: (open: boolean) => void;
    children?: (props: { 
        isOpen: boolean;
        onOpen: (e: React.MouseEvent) => void;
        onClose: () => void;
    }) => ReactNode;
}

const DeleteBucket: FC<DeleteBucketProps> = ({ bucket, isOpen, onOpenChange, children }) => {
    const [deleteBucket] = useDeleteBucketMutation();
    const { data: buckets = [] } = useGetBucketsQuery();
    const navigate = useNavigate();
    const location = useLocation();
    const [internalOpen, setInternalOpen] = useState(false);
    const isConfirmationOpen = isOpen ?? internalOpen;
    const setIsConfirmationOpen = (open: boolean) => {
        setInternalOpen(open);
        onOpenChange?.(open);
    };
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | undefined>(undefined);

    const handleDeleteBucket = async () => {
        const bucketId = idOf(bucket)!;
        const sorted = sortBucketsForNavigation(buckets);
        const neighbor = neighborAfterRemoval(sorted, sorted.findIndex(b => idOf(b) === bucketId));
        const isViewingDeleted = location.pathname === `/bucket/${bucketId}` || location.pathname.startsWith(`/bucket/${bucketId}/`);
        setLoading(true);
        setError(undefined);
        try {
            await deleteBucket(bucketId).unwrap();
            setIsConfirmationOpen(false);
            if (isViewingDeleted) {
                navigate(neighbor ? `/bucket/${idOf(neighbor)}` : "/dashboard", { replace: true });
            }
        } catch (err) {
            const apiMessage = (err as { data?: { message?: string } })?.data?.message;
            setError(apiMessage ?? "Failed to delete the bucket.");
        } finally {
            setLoading(false);
        }
    };

    const handleCancelConfirmation = () => {
        setError(undefined);
        setIsConfirmationOpen(false);
    };

    const handleOpenConfirmation = (e: React.MouseEvent) => {
        e.stopPropagation();
        setIsConfirmationOpen(true);
    };

    return (
        <>
            {children?.({
                isOpen: isConfirmationOpen,
                onOpen: handleOpenConfirmation,
                onClose: handleCancelConfirmation
            })}
            {isConfirmationOpen && (
                <Confirmation
                    title="DELETE BUCKET"
                    description={
                        <>
                            <span className={styles.confirmText}>
                                This action will permanently delete this bucket and remove all associated data and
                                connections. This cannot be undone.
                            </span>
                            <span className={styles.confirmHint}>
                                Please type <strong>{bucket.title}</strong> to confirm deletion.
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
                    showInput
                    confirmCondition={val => val === bucket.title}
                    onConfirm={handleDeleteBucket}
                    onCancel={handleCancelConfirmation}
                    loading={loading}
                    error={error}
                />
            )}
        </>
    );
};

export default DeleteBucket;