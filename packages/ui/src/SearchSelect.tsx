import { useEffect, useRef, useState, type ReactNode, type Ref } from "react";
import {
  Autocomplete,
  Box,
  IconButton,
  InputAdornment,
  TextField,
  Typography,
} from "@mui/material";
import { autocompleteClasses, createFilterOptions } from "@mui/material/Autocomplete";
import Close from "@mui/icons-material/Close";
import SearchOutlined from "@mui/icons-material/SearchOutlined";

export type SearchSelectOption = {
  primary: ReactNode;
  secondary?: ReactNode;
  icon?: ReactNode;
  chip?: ReactNode;
};

export type SearchSelectProps<T> = {
  label: string;
  value: T | null;
  onChange: (value: T | null) => void;
  options: T[];
  getOptionLabel: (option: T) => string;
  getOptionKey: (option: T) => string | number;
  getOptionSearchText?: (option: T) => string;
  renderOption?: (option: T) => SearchSelectOption;
  groupBy?: (option: T) => string;
  loading?: boolean;
  disabled?: boolean;
  noOptionsText?: ReactNode;
  placeholder?: string;
  error?: boolean;
  helperText?: ReactNode;
  name?: string;
  inputRef?: Ref<HTMLInputElement>;
  disablePortal?: boolean;
  maxLength?: number;
  onInputChange?: (text: string) => void;
  onSearch?: (text: string) => void;
  minChars?: number;
  showOptionsBelowMinChars?: boolean;
  testId?: string;
};

export function SearchSelect<T>({
  label,
  value,
  onChange,
  options,
  getOptionLabel,
  getOptionKey,
  getOptionSearchText,
  renderOption,
  groupBy,
  loading = false,
  disabled,
  noOptionsText = "No results",
  placeholder,
  error,
  helperText,
  name,
  inputRef,
  disablePortal,
  maxLength,
  onInputChange,
  onSearch,
  minChars = 2,
  showOptionsBelowMinChars = false,
  testId,
}: SearchSelectProps<T>) {
  const [input, setInput] = useState(() => ({
    displayed: value === null ? "" : getOptionLabel(value),
    typed: "",
  }));
  const search = useRef(onSearch);
  const asyncSearch = Boolean(onSearch);
  const selectedLabel = value === null ? "" : getOptionLabel(value);
  const term = input.typed === selectedLabel ? "" : input.typed.trim();
  const belowMinimum = asyncSearch && term.length < minChars;
  const needsMoreText = belowMinimum && !showOptionsBelowMinChars;
  const hasDraft = value === null && input.displayed !== "";

  function updateInput(displayed: string, typed: string) {
    setInput({ displayed, typed });
    onInputChange?.(typed);
  }

  useEffect(() => {
    search.current = onSearch;
  }, [onSearch]);

  useEffect(() => {
    if (disabled || !asyncSearch || belowMinimum) return;
    const timer = setTimeout(() => search.current?.(term), 300);
    return () => clearTimeout(timer);
  }, [asyncSearch, belowMinimum, disabled, term]);

  return (
    <Autocomplete<T>
      fullWidth
      disabled={disabled}
      openOnFocus
      autoHighlight
      clearOnBlur={!asyncSearch || value !== null || input.typed === ""}
      disablePortal={disablePortal}
      value={value}
      onChange={(_, selected) => onChange(selected)}
      inputValue={input.displayed}
      onInputChange={(_, text, reason) => updateInput(text, reason === "input" ? text : "")}
      options={loading || needsMoreText ? [] : options}
      getOptionLabel={getOptionLabel}
      isOptionEqualToValue={(option, selected) => getOptionKey(option) === getOptionKey(selected)}
      groupBy={groupBy}
      loading={loading && !needsMoreText}
      loadingText={<span role="status">Loading…</span>}
      noOptionsText={
        <span role="status">
          {needsMoreText
            ? `Type at least ${minChars} ${minChars === 1 ? "character" : "characters"}`
            : noOptionsText}
        </span>
      }
      filterOptions={
        asyncSearch
          ? (items) => items
          : createFilterOptions({ trim: true, stringify: getOptionSearchText })
      }
      ListboxProps={{
        style: { maxHeight: 300 },
        ...(testId && { "data-testid": `${testId}-options` }),
      }}
      componentsProps={{
        clearIndicator: {
          sx: { visibility: "visible" },
          ...(testId && { "data-testid": `${testId}-clear` }),
        },
        popupIndicator: { tabIndex: -1, ...(testId && { "data-testid": `${testId}-open` }) },
      }}
      sx={{
        [`& .${autocompleteClasses.endAdornment}`]: {
          top: "50%",
          transform: "translateY(-50%)",
        },
        [`&.${autocompleteClasses.hasPopupIcon} .${autocompleteClasses.inputRoot}`]: {
          pr: hasDraft ? "100px" : "56px",
        },
        [`&.${autocompleteClasses.hasPopupIcon}.${autocompleteClasses.hasClearIcon} .${autocompleteClasses.inputRoot}`]:
          { pr: "100px" },
      }}
      renderOption={(props, option) => {
        const optionProps = { ...props } as typeof props & { key?: string };
        delete optionProps.key;
        const content = renderOption?.(option) ?? { primary: getOptionLabel(option) };
        return (
          <li
            key={getOptionKey(option)}
            {...optionProps}
            data-testid={testId ? `${testId}-option-${options.indexOf(option) + 1}` : undefined}
          >
            <Box sx={{ display: "flex", width: "100%", alignItems: "center", gap: 1 }}>
              {content.icon && (
                <Box sx={{ display: "flex", color: "text.secondary" }}>{content.icon}</Box>
              )}
              <Box sx={{ flex: 1, minWidth: 0, overflowWrap: "anywhere" }}>
                <Typography variant="body2">{content.primary}</Typography>
                {content.secondary && (
                  <Typography variant="caption" component="div" color="text.secondary">
                    {content.secondary}
                  </Typography>
                )}
              </Box>
              {content.chip}
            </Box>
          </li>
        );
      }}
      renderInput={(params) => (
        <TextField
          {...params}
          name={name}
          inputRef={inputRef}
          label={label}
          placeholder={placeholder}
          error={error}
          helperText={helperText}
          FormHelperTextProps={
            testId && error
              ? ({ "data-testid": `${testId}-error` } as Record<string, unknown>)
              : undefined
          }
          inputProps={{
            ...params.inputProps,
            autoComplete: "off",
            maxLength,
            "data-testid": testId,
          }}
          InputProps={{
            ...params.InputProps,
            startAdornment: (
              <InputAdornment position="start">
                <SearchOutlined fontSize="small" />
              </InputAdornment>
            ),
            endAdornment: (
              <>
                {hasDraft && (
                  <IconButton
                    aria-label="Clear search"
                    disabled={disabled}
                    data-testid={testId ? `${testId}-clear-search` : undefined}
                    tabIndex={-1}
                    onClick={() => updateInput("", "")}
                    sx={{
                      position: "absolute",
                      right: 53,
                      top: "50%",
                      transform: "translateY(-50%)",
                    }}
                  >
                    <Close fontSize="small" />
                  </IconButton>
                )}
                {params.InputProps.endAdornment}
              </>
            ),
          }}
        />
      )}
    />
  );
}
