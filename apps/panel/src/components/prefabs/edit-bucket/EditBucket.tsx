import React, { useEffect, useMemo, useState, type FC, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom';
import { Button, FluidContainer, Icon, Text, FlexElement, Modal, Input } from "@spica/ui-kit";
import type { BucketType, Property } from "../../../store/api/bucketApi";
import styles from "./EditBucket.module.scss";
import { useRenameBucketMutation, useCreateBucketMutation, useGetBucketCapabilitiesQuery, useGetBucketsQuery, type CreateBucketRequest } from '../../../store/api/bucketApi';
import { idOf } from "../../../utils/recordKey";
import { hasDuplicateTitle } from "../navigations/bucket-navigation/bucketSearch";

const UUID_KEY_PROPERTY = {
    type: "uuid",
    title: "id",
    description: "Primary key of the row",
    options: { translate: false, generated: true }
} as unknown as Property;

type EditBucketProps = {
    bucket?: BucketType;
    mode?: 'edit' | 'create';
    initialValue?: string;
    isOpen?: boolean;
    onOpenChange?: (open: boolean) => void;
    children?: (props: { 
        isOpen: boolean;
        onOpen: (e: React.MouseEvent) => void;
        onClose: () => void;
    }) => ReactNode;
}

const EditBucket: FC<EditBucketProps> = ({ bucket, mode = 'edit', initialValue = 'New Bucket', isOpen, onOpenChange, children }) => {
    const navigate = useNavigate();
    const { data: buckets = [] } = useGetBucketsQuery();
    const [renameBucket] = useRenameBucketMutation();
    const [createBucket] = useCreateBucketMutation();
    const { data: capabilities } = useGetBucketCapabilitiesQuery();
    const hasUuidKey = Boolean(capabilities?.propertyTypes.includes('uuid'));
    const isCreateMode = mode === 'create' || !bucket;
    const [internalOpen, setInternalOpen] = useState(false);
    const isModalOpen = isOpen ?? internalOpen;
    const setIsModalOpen = (open: boolean) => {
        setInternalOpen(open);
        onOpenChange?.(open);
    };
    const [value, setValue] = useState(isCreateMode ? '' : (bucket?.title || initialValue));
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string>("");

    useEffect(() => {
        if (isOpen) {
            setValue(isCreateMode ? '' : (bucket?.title || initialValue));
            setError("");
        }
    }, [isOpen]);

    const ownId = bucket ? idOf(bucket) : undefined;
    const isDuplicateTitle = useMemo(
        () =>
            value.trim() !== (isCreateMode ? '' : bucket?.title?.trim()) &&
            hasDuplicateTitle(value, buckets.map(b => ({ title: b.title, _id: idOf(b) })), ownId),
        [value, buckets, ownId, isCreateMode, bucket?.title]
    );
    
    const handleSave = async () => {
        try {
            setLoading(true);
            setError("");
            
            if (!value.trim()) {
                setError("This field cannot be left empty.");
                return;
            }

            if (value.length < 4) {
                setError("This field must be at least 4 characters long");
                return;
            }

            if (value.length > 100) {
                setError("This field cannot exceed 100 characters");
                return;
            }
            
            if (isCreateMode) {
                const createBucketRequest: CreateBucketRequest = {
                    title: value,
                    order: 0, // You might want to pass this as a prop or calculate it
                    ...(hasUuidKey
                        ? {
                            primary: "id",
                            properties: {
                                id: UUID_KEY_PROPERTY,
                                title: { type: "string", title: "title", description: "Title of the row", options: { translate: false } },
                                description: { type: "textarea", title: "description", description: "Description of the row", options: { translate: false } }
                            }
                        }
                        : {})
                };
                const result = await createBucket(createBucketRequest);
                if (result.data) {
                    setIsModalOpen(false);
                    const createdId = idOf(result.data);
                    if (createdId) navigate(`/bucket/${createdId}`);
                } else if (result.error) {
                    const apiError = result.error as { data?: { message?: string } };
                    setError(apiError.data?.message ?? "Failed to create the bucket.");
                }
            } else {
                await renameBucket({ newTitle: value, bucket: bucket! }).unwrap();
                setIsModalOpen(false);
            }
        } catch (err) {
            const apiMessage = (err as { data?: { message?: string } })?.data?.message;
            setError(apiMessage ?? (err instanceof Error ? err.message : "An error occurred"));
        } finally {
            setLoading(false);
        }
    };

    const handleClose = () => {
        setIsModalOpen(false);
        setValue(isCreateMode ? '' : (bucket?.title || initialValue));
        setError("");
    };

    const handleOpen = (e: React.MouseEvent) => {
        e.stopPropagation();
        setValue(isCreateMode ? '' : (bucket?.title || initialValue));
        setIsModalOpen(true);
    };

    return (
        <>
            {children?.({
                isOpen: isModalOpen,
                onOpen: handleOpen,
                onClose: handleClose
            })}
            {isModalOpen && (
                <Modal showCloseButton={false} onClose={handleClose} className={styles.modal} isOpen>
                    <FluidContainer
                        className={`${styles.container} ${error ? styles.containerWithError : ''}`}
                        direction="vertical"
                        gap={10}
                        mode="fill"
                        prefix={{
                            children: (
                                <div className={styles.header}>
                                    <Text className={styles.headerText}>
                                        {isCreateMode ? 'ADD NEW BUCKET' : 'EDIT NAME'}
                                    </Text>
                                    <button aria-label="Close" className={styles.closeButton} onClick={handleClose} type="button">
                                        <Icon name="close" size="sm" />
                                    </button>
                                </div>
                            )
                        }}
                        root={{
                            children: (
                                <div className={styles.body}>
                                    <FlexElement gap={0} className={styles.inputContainer}>
                                        <div className={styles.inputIconArea}>
                                            <Icon name="fields" size="sm" />
                                        </div>
                                        <Input
                                            className={styles.input}
                                            onChange={e => setValue(e.target.value)}
                                            placeholder={isCreateMode ? initialValue : "Name"}
                                            value={value}
                                        />
                                    </FlexElement>
                                    {!error && isDuplicateTitle && (
                                        <Text className={styles.warningText}>
                                            A bucket named "{value.trim()}" already exists. You can still save, but the two will be hard to tell apart.
                                        </Text>
                                    )}
                                    {error && (
                                        <Text variant="danger" className={styles.errorText}>
                                            {error}
                                        </Text>
                                    )}
                                </div>
                            )
                        }}
                        suffix={{
                            dimensionX: "fill",
                            alignment: "rightCenter",
                            children: (
                                <FlexElement gap={10} className={styles.buttonsContainer}>
                                    <Button
                                        className={styles.cancelButton}
                                        variant="text"
                                        onClick={handleClose}
                                        disabled={loading}
                                    >
                                        <Icon name="close" />
                                        <Text>Cancel</Text>
                                    </Button>
                                    <div className={styles.addButtonWrapper}>
                                        <Button
                                            className={styles.addButton}
                                            onClick={handleSave}
                                            disabled={loading}
                                            loading={loading}
                                        >
                                            <Icon name="save" />
                                            <Text className={styles.addButtonText}>Save</Text>
                                        </Button>
                                    </div>
                                </FlexElement>
                            )
                        }}
                    />
                </Modal>
            )}
        </>
    );
};

export default EditBucket;