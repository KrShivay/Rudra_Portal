import { useEffect, useState } from "react";
import {
  Checkbox,
  Divider,
  FormControl,
  FormControlLabel,
  FormHelperText,
  FormLabel,
  MenuItem,
  Radio,
  RadioGroup,
  Switch,
  TextField,
} from "@mui/material";
import {
  AadhaarField,
  Alert,
  Button,
  SearchSelect,
  Stack,
  Typography,
  useFieldErrors,
  useLanguage,
} from "@rd/ui";
import {
  buildFormPayload,
  initialFormValues,
  isFieldVisible,
  resolveFieldText,
  validateFormStep,
  type FormField,
  type FormStep,
  type FormValues,
} from "./form-schema";
import { registrationMessages, resolveRegistrationCode } from "./messages";

type SelectOption = { value: string; label: { key: string; en: string } };

export function RegistrationFormStep({
  option,
  step,
  busy,
  submitError,
  onSubmit,
}: {
  option: string;
  step: FormStep;
  busy: boolean;
  submitError?: unknown;
  onSubmit: (payload: Record<string, unknown>) => void;
}) {
  const { language } = useLanguage();
  const msg = registrationMessages[language];
  const [values, setValues] = useState<FormValues>(() => initialFormValues(step.fields));
  const { formRef, errors, fieldProps, validate, clearError, clearAll, applyServerErrors } =
    useFieldErrors<string>();

  useEffect(() => {
    setValues(initialFormValues(step.fields));
    clearAll();
  }, [step.stepId, step.fields, clearAll]);

  useEffect(() => {
    if (!submitError) return;
    applyServerErrors(submitError, {
      resolveMessage: (code) => resolveRegistrationCode(code, language, step.hi) ?? code,
    });
  }, [submitError, applyServerErrors, language, step.hi]);

  function setValue(key: string, next: unknown) {
    setValues((prev) => ({ ...prev, [key]: next }));
    clearError(key);
  }

  function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    const ok = validate(() => validateFormStep(step.fields, values, step.hi, language));
    if (!ok) return;
    onSubmit(buildFormPayload(step.fields, values));
  }

  function renderField(field: FormField) {
    if (!isFieldVisible(field, values)) return null;
    const testId = `registration-${option}-${field.key}`;
    const label = resolveFieldText(field.label, step.hi, language) ?? field.key;
    const placeholder = resolveFieldText(field.placeholder, step.hi, language);
    const help = resolveFieldText(field.help, step.hi, language);

    if (field.type === "sectionHeader") {
      return (
        <Typography key={field.key} variant="subtitle1" fontWeight={700} data-testid={testId}>
          {label}
        </Typography>
      );
    }
    if (field.type === "infoBanner") {
      return (
        <Alert key={field.key} severity="info" data-testid={testId}>
          {label}
        </Alert>
      );
    }
    if (field.type === "divider") {
      return <Divider key={field.key} data-testid={testId} />;
    }

    if (field.type === "aadhaar") {
      return (
        <AadhaarField
          key={field.key}
          testId={testId}
          value={String(values[field.key] ?? "")}
          onChange={(digits) => setValue(field.key, digits)}
          error={errors[field.key]}
        />
      );
    }

    if (field.type === "checkbox" || field.type === "consent") {
      const checked = values[field.key] === true;
      const err = errors[field.key];
      return (
        <FormControl key={field.key} error={Boolean(err)} required={field.required}>
          <FormControlLabel
            control={
              <Checkbox
                data-testid={`${testId}-control`}
                checked={checked}
                disabled={field.disabled}
                inputProps={
                  {
                    name: field.key,
                    "data-testid": testId,
                    "aria-invalid": Boolean(err) || undefined,
                  } as React.InputHTMLAttributes<HTMLInputElement>
                }
                onChange={(e) => setValue(field.key, e.target.checked)}
              />
            }
            label={label}
          />
          {(err || help) && (
            <FormHelperText data-testid={err ? `${testId}-error` : undefined}>
              {err ?? help}
            </FormHelperText>
          )}
        </FormControl>
      );
    }

    if (field.type === "toggle") {
      const checked = values[field.key] === true;
      const err = errors[field.key];
      return (
        <FormControl key={field.key} error={Boolean(err)} required={field.required}>
          <FormControlLabel
            control={
              <Switch
                data-testid={`${testId}-control`}
                checked={checked}
                disabled={field.disabled}
                inputProps={
                  {
                    name: field.key,
                    "data-testid": testId,
                    "aria-invalid": Boolean(err) || undefined,
                  } as React.InputHTMLAttributes<HTMLInputElement>
                }
                onChange={(e) => setValue(field.key, e.target.checked)}
              />
            }
            label={label}
          />
          {(err || help) && (
            <FormHelperText data-testid={err ? `${testId}-error` : undefined}>
              {err ?? help}
            </FormHelperText>
          )}
        </FormControl>
      );
    }

    const options = (field as { options?: SelectOption[] }).options ?? [];

    if (field.type === "radio") {
      const err = errors[field.key];
      return (
        <FormControl key={field.key} error={Boolean(err)} required={field.required}>
          <FormLabel>{label}</FormLabel>
          <RadioGroup
            name={field.key}
            value={String(values[field.key] ?? "")}
            onChange={(e) => setValue(field.key, e.target.value)}
            data-testid={testId}
          >
            {options.map((opt) => (
              <FormControlLabel
                key={opt.value}
                value={opt.value}
                disabled={field.disabled}
                control={<Radio data-testid={`${testId}-${opt.value}`} />}
                label={resolveFieldText(opt.label, step.hi, language) ?? opt.value}
              />
            ))}
          </RadioGroup>
          {(err || help) && (
            <FormHelperText data-testid={err ? `${testId}-error` : undefined}>
              {err ?? help}
            </FormHelperText>
          )}
        </FormControl>
      );
    }

    if (field.type === "searchableSelect") {
      const mapped = options.map((opt) => ({
        value: opt.value,
        label: resolveFieldText(opt.label, step.hi, language) ?? opt.value,
      }));
      const selected = mapped.find((opt) => opt.value === String(values[field.key] ?? "")) ?? null;
      return (
        <SearchSelect
          key={field.key}
          testId={testId}
          name={field.key}
          label={label}
          options={mapped}
          getOptionLabel={(opt) => opt.label}
          getOptionKey={(opt) => opt.value}
          value={selected}
          onChange={(next) => setValue(field.key, next?.value ?? "")}
          error={Boolean(errors[field.key])}
          helperText={errors[field.key] ?? help}
          disabled={field.disabled}
        />
      );
    }

    if (field.type === "select") {
      const props = fieldProps(field.key, { testId, fallback: help });
      return (
        <TextField
          key={field.key}
          select
          fullWidth
          label={label}
          required={field.required}
          disabled={field.disabled}
          value={String(values[field.key] ?? "")}
          onChange={(e) => setValue(field.key, e.target.value)}
          data-testid={testId}
          {...props}
        >
          {options.map((opt) => (
            <MenuItem
              key={opt.value}
              value={opt.value}
              data-testid={`${testId}-option-${opt.value}`}
            >
              {resolveFieldText(opt.label, step.hi, language) ?? opt.value}
            </MenuItem>
          ))}
        </TextField>
      );
    }

    const props = fieldProps(field.key, { testId, fallback: help });
    const inputType =
      field.type === "date"
        ? "date"
        : field.type === "time"
          ? "time"
          : field.type === "email"
            ? "email"
            : "text";
    const inputMode =
      field.type === "number" ||
      field.type === "amount" ||
      field.type === "mobile" ||
      field.type === "pincode"
        ? "numeric"
        : undefined;

    return (
      <TextField
        key={field.key}
        data-testid={`${testId}-field`}
        fullWidth
        multiline={field.type === "multiline"}
        rows={field.type === "multiline" ? 3 : undefined}
        type={inputType}
        label={label}
        placeholder={placeholder}
        required={field.required}
        disabled={field.disabled}
        value={String(values[field.key] ?? "")}
        onChange={(e) => setValue(field.key, e.target.value)}
        inputProps={{
          "data-testid": testId,
          autoComplete: "off",
          ...(inputMode ? { inputMode } : {}),
        }}
        InputLabelProps={
          field.type === "date" || field.type === "time" ? { shrink: true } : undefined
        }
        {...props}
      />
    );
  }

  return (
    <Stack
      component="form"
      ref={formRef}
      spacing={2.5}
      onSubmit={handleSubmit}
      noValidate
      data-testid={`registration-${option}-form`}
    >
      {step.fields.map(renderField)}
      <Button
        type="submit"
        variant="contained"
        disabled={busy}
        data-testid={`registration-${option}-submit`}
        sx={{ alignSelf: "flex-start" }}
      >
        {busy ? msg.submitting : msg.submit}
      </Button>
    </Stack>
  );
}
