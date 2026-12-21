import React, {memo, useState, useCallback, useEffect, useMemo} from "react";
import styles from "../bucket-action-bar/BucketActionBar.module.scss";
import wrapStyles from "../access-action-bar/AccessActionBar.module.scss";
import {Button, Icon} from "@spica/ui-kit";
import SearchBar from "../../atoms/search-bar/SearchBar";
import debounce from "lodash/debounce";

const SEARCH_DEBOUNCE_TIME = 500;

type ApiKeyActionBarProps = {
  onSearch: (value: string) => void;
  onNewApiKey: () => void;
};

const ApiKeyActionBar = ({onSearch, onNewApiKey}: ApiKeyActionBarProps) => {
  const [searchValue, setSearchValue] = useState("");

  const debouncedSearch = useMemo(
    () => debounce((value: string) => onSearch(value), SEARCH_DEBOUNCE_TIME),
    [onSearch]
  );

  useEffect(() => {
    return () => {
      debouncedSearch.cancel();
    };
  }, [debouncedSearch]);

  const handleSearchChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const value = e.target.value.trimStart();
    setSearchValue(value);
    debouncedSearch(value);
  };

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if (e.key === "Enter") {
        debouncedSearch.flush();
      }
    },
    [debouncedSearch]
  );

  return (
    <div className={`${styles.container} ${wrapStyles.container}`}>
      <div className={`${styles.toolbarLeft} ${wrapStyles.left}`}>
        <SearchBar
          className={`${styles.searchBar} ${wrapStyles.search}`}
          inputProps={{
            placeholder: "Search API keys",
            "aria-label": "Search API keys",
            value: searchValue,
            onChange: handleSearchChange,
            onKeyDown: handleKeyDown,
          }}
        />
      </div>

      <div className={`${styles.toolbarRight} ${wrapStyles.right}`}>
        <div className={styles.newEntryWrapper}>
          <Button onClick={onNewApiKey}>
            <Icon name="plus" />
            New API Key
          </Button>
        </div>
      </div>
    </div>
  );
};

export default memo(ApiKeyActionBar);
