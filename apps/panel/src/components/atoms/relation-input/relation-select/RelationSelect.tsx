import {Chip, cx, FlexElement, FluidContainer, Icon, InfiniteList, InputWithIcon, Portal, SelectOption, Spinner, Text, useAdaptivePosition, type TypeFluidContainer, type TypeLabeledValue} from "@spica/ui-kit";
import {
  type FC,
  memo,
  type Ref,
  type RefObject,
  useEffect,
  useId,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import styles from "./RelationSelect.module.scss";

import debounce from "lodash/debounce";

export type TypeRelationSelectRef = {
  toggleDropdown: (toggleValue?: boolean) => void;
  clear: () => void;
};

export type TypeRelationSelect = {
  options: TypeLabeledValue[] | null;
  placeholder?: string;
  placement?: "bottom" | "top";
  multiple?: boolean;
  maxCount?: number;
  disabled?: boolean;
  popupClassName?: string;
  optionProps?: TypeFluidContainer;
  selectRef?: Ref<TypeRelationSelectRef>;
  disableClick?: boolean;
  onChange?: (value: TypeLabeledValue | TypeLabeledValue[]) => void;
  loadMoreOptions: () => void;
  searchOptions: (value: string) => void;
  totalOptionsLength: number;
  selectedOption: TypeLabeledValue | TypeLabeledValue[] | null;
  setSelectedOption: React.Dispatch<
    React.SetStateAction<TypeLabeledValue | TypeLabeledValue[] | null>
  >;
  dropDownRef?: Ref<HTMLDivElement>;
  portalClassName?: string;
};

const SEARCH_DEBOUNCE_TIME = 1000;

const RelationSelect: FC<TypeRelationSelect & TypeFluidContainer> = ({
  options,
  placeholder = "Select an option",
  placement = "bottom",
  multiple = false,
  disabled = false,
  maxCount,
  popupClassName = "",
  optionProps,
  selectRef,
  disableClick,
  onChange,
  loadMoreOptions,
  searchOptions,
  totalOptionsLength,
  selectedOption,
  setSelectedOption,
  dropDownRef,
  portalClassName = "",
  ...props
}) => {
  const [isOpen, setIsOpen] = useState(false);

  const [searchValue, setSearchValue] = useState("");

  const debouncedSearch = useMemo(
    () =>
      debounce((value: string) => {
        searchOptions(value);
      }, SEARCH_DEBOUNCE_TIME),
    [searchOptions]
  );

  useEffect(() => {
    return () => {
      debouncedSearch.cancel();
    };
  }, [debouncedSearch]);

  useEffect(() => {
    debouncedSearch(searchValue);
  }, [searchValue]);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const internalDropDownRef = useRef<HTMLDivElement | null>(null);

  const handleClose = () => {
    if (disableClick) return;
    setIsOpen(false);
  };

  useImperativeHandle(
    dropDownRef ?? { current: null },
    () => internalDropDownRef.current as HTMLDivElement
  );

  const { targetPosition, calculatePosition } = useAdaptivePosition({
    containerRef,
    targetRef: internalDropDownRef,
    initialPlacement: placement,
  });

  useLayoutEffect(() => {
    if (isOpen && containerRef.current && internalDropDownRef.current) {
      calculatePosition();
    }
  }, [isOpen, options, calculatePosition]);

  const handleOptionSelect = (option: TypeLabeledValue) => {
    const updateMultipleSelection = () => {
      if (!Array.isArray(selectedOption)) return;
      const updatedOptions = Boolean(
        selectedOption.find((i) => i.value === option.value && i.label === option.label)
      )
        ? selectedOption.filter((el) => el.value !== option.value)
        : [...selectedOption, option];
      setSelectedOption(updatedOptions);
      onChange?.(updatedOptions as TypeLabeledValue[]);
    };

    const updateSingleSelection = () => {
      setSelectedOption(option);
      onChange?.(option);
      setIsOpen(false);
    };

    multiple ? updateMultipleSelection() : updateSingleSelection();
  };

  useImperativeHandle(selectRef, () => ({
    toggleDropdown,
    clear,
  }));

  const clear = () => {
    setSelectedOption([]);
    onChange?.([]);
    setIsOpen(false);
  };

  const toggleDropdown = (toggleValue?: boolean) => {
    if (typeof toggleValue !== "undefined") {
      setIsOpen(toggleValue);
      return;
    }
    setIsOpen((prev) => !prev);
  };

  const handleOnClick = () => {
    if (disabled || disableClick) return;
    toggleDropdown();
  };

  const getDisplayer = () => {
    if (
      (multiple && (!Array.isArray(selectedOption) || !selectedOption.length)) ||
      typeof options?.[0] !== "object"
    ) {
      return placeholder;
    }

    return (
      (selectedOption as TypeLabeledValue[])?.map?.((option) => (
        <Chip
          variant="outlined"
          key={`${option.value}${option.label}`}
          label={option.label as string}
          onDelete={() => handleOptionSelect(option)}
        />
      )) ??
      (selectedOption as TypeLabeledValue)?.label ??
      placeholder
    );
  };

  const infiniteScrollId = useId();
  const isFetchingInitialOptions = options === null;
  const handleNext = () => {
    if (isFetchingInitialOptions) return;
    loadMoreOptions();
  };
  return (
    <>
      <FluidContainer
        ref={containerRef}
        onClick={handleOnClick}
        dimensionX="fill"
        dimensionY={36}
        {...props}
        root={{
          className: styles.displayerContainer,
          children: (
            <Text
              dimensionX={"fill"}
              style={props.root?.style}
              className={cx(props.root?.className, styles.displayer)}
            >
              {getDisplayer()}
            </Text>
          ),
          dimensionX: "fill",
          alignment: "leftCenter",
        }}
        suffix={{
          className: styles.deleteButton,
          onClick: (e) => {
            e.stopPropagation();
            setSelectedOption(multiple ? [] : null);
          },
          children: <Icon className={styles.deleteIcon} name="delete" size="sm" />,
        }}
        className={cx(props.className, styles.container, disabled && styles.disabled)}
      />
      {isOpen && (
        <Portal
          onClickOutside={handleClose}
          className={portalClassName}
          additionalRefs={[containerRef, internalDropDownRef]}
        >
          <FlexElement
            ref={internalDropDownRef}
            style={{ ...targetPosition }}
            className={cx(popupClassName, styles.selectDropdown)}
            direction="vertical"
            alignment="leftTop"
            gap={0}
            id={infiniteScrollId}
          >
            <InfiniteList
              dataLength={options?.length || 0}
              next={handleNext}
              hasMore={totalOptionsLength > (options?.length || 0)}
              loader={<Spinner size="small" />}
              scrollableTarget={infiniteScrollId}
              className={styles.infiniteScroll}
            >
              <div className={styles.searchInputWrapper}>
                <InputWithIcon
                  gap={10}
                  dimensionX={"fill"}
                  prefix={{
                    children: <Icon name="magnify" className={styles.searchIcon} />,
                  }}
                  inputProps={{
                    placeholder: "Search",
                    value: searchValue,
                    onChange: (e) => setSearchValue(e.target.value),
                  }}
                  suffix={{
                    children: isFetchingInitialOptions ? <Spinner size="small" /> : null,
                  }}
                  className={styles.searchInput}
                />
              </div>
              {options?.map((option) => {
                const optionValue = typeof option === "object" ? option.value : option;
                const selected = multiple
                  ? Array.isArray(selectedOption) &&
                    Boolean(
                      selectedOption.find(
                        (i) => i.value === option.value && i.label === option.label
                      )
                    )
                  : selectedOption === option;

                const isDisabled =
                  multiple &&
                  !!maxCount &&
                  Array.isArray(selectedOption) &&
                  selectedOption.length >= maxCount &&
                  !selected;

                return (
                  <SelectOption
                    disabled={isDisabled}
                    dimensionX={containerRef.current?.offsetWidth}
                    key={optionValue.toString()}
                    multiple={multiple}
                    option={option}
                    selected={selected}
                    onClick={() => handleOptionSelect(option)}
                    {...optionProps}
                  />
                );
              })}
            </InfiniteList>
          </FlexElement>
        </Portal>
      )}
    </>
  );
};

export default memo(RelationSelect);
