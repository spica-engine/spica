import {SearchInput} from "@spica/ui-kit";
import type {ChangeEvent, InputHTMLAttributes} from "react";
import {memo} from "react";

type SearchBarProps = {
  inputProps?: Omit<InputHTMLAttributes<HTMLInputElement>, "value"> & {value?: string};
  loading?: boolean;
  className?: string;
};

/**
 * The panel's search box: ui-kit SearchInput (clear button, Escape clears) with the
 * event-style props the action bars already pass.
 */
const SearchBar = ({inputProps, loading, className}: SearchBarProps) => {
  const {value = "", onChange, placeholder, ...rest} = inputProps ?? {};
  return (
    <SearchInput
      className={className}
      value={value}
      placeholder={placeholder ?? "Search"}
      aria-label={rest["aria-label"]}
      loading={loading}
      onChange={next =>
        onChange?.({target: {value: next}, currentTarget: {value: next}} as ChangeEvent<HTMLInputElement>)
      }
      inputProps={rest}
    />
  );
};

export default memo(SearchBar);
