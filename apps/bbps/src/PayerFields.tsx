import { TextField } from "@mui/material";
import { Controller, useWatch, type UseFormReturn } from "react-hook-form";
import { useLookupPostalCodeQuery } from "@rd/api-client";
import { useLanguage } from "@rd/platform";
import { fieldWidth, SearchSelect, Stack } from "@rd/ui";
import { bbpsMessages } from "./messages";

const genders = { female: "Female", male: "Male", other: "Other" };
const documents = {
  pan: "PAN",
  passport: "Passport",
  voter_id: "Voter ID",
  driving_licence: "Driving licence",
};

export const emptyPayer = {
  mobile: "",
  name: "",
  dob: "",
  gender: "",
  line1: "",
  pinCode: "",
  postOffice: "",
  documentType: "",
  documentNumber: "",
};
export type PayerValues = typeof emptyPayer;

const pinPattern = /^[1-9][0-9]{5}$/;
const fields = [
  {
    name: "mobile",
    label: "Payer mobile number",
    maxLength: 10,
    inputMode: "numeric",
    pattern: /^[6-9][0-9]{9}$/,
    message: "Enter a valid 10-digit mobile number.",
  },
  {
    name: "name",
    label: "Payer name",
    maxLength: 80,
    pattern: /^[A-Za-z][A-Za-z .'-]{1,79}$/,
    message: "Enter the payer name in English.",
  },
  { name: "dob", label: "Date of birth", type: "date" },
  { name: "gender", label: "Gender", options: genders },
  {
    name: "line1",
    label: "Address",
    maxLength: 100,
    pattern: /^[A-Za-z0-9 .,'()/#&-]{3,100}$/,
    message: "Enter the address in English.",
  },
  {
    name: "pinCode",
    label: "Pincode",
    maxLength: 6,
    inputMode: "numeric",
    pattern: pinPattern,
    message: "Enter a valid six-digit pincode.",
  },
  { name: "documentType", label: "ID document type", options: documents },
  { name: "documentNumber", label: "ID document number", maxLength: 20 },
] as const;

export function PayerFields({ form }: { form: UseFormReturn<PayerValues> }) {
  const { language } = useLanguage();
  const msg = bbpsMessages[language];
  const { control, setValue, getValues, clearErrors } = form;
  const pinCode = useWatch({ control, name: "pinCode" });
  const postal = useLookupPostalCodeQuery({ pinCode }, { skip: !pinPattern.test(pinCode) });
  const offices = postal.isFetching ? [] : (postal.currentData?.offices ?? []);
  const today = new Date().toISOString().slice(0, 10);

  const field = (config: (typeof fields)[number]) => (
    <Controller
      key={config.name}
      control={control}
      name={config.name}
      rules={{
        required: msg.enterField(config.label.toLowerCase()),
        validate: (value) => {
          if ("pattern" in config && !config.pattern.test(value.trim())) return config.message;
          if (config.name === "dob") return value < today || msg.dobFuture;
          if (config.name === "pinCode" && !offices.length)
            return postal.isFetching ? msg.pinWait : msg.pinCheck;
          if (config.name === "documentNumber") {
            const valid =
              getValues("documentType") === "pan"
                ? /^[A-Z]{5}[0-9]{4}[A-Z]$/.test(value)
                : /^[A-Z0-9][A-Z0-9-]{4,19}$/.test(value);
            return valid || msg.docInvalid;
          }
          return true;
        },
      }}
      render={({ field: { ref, onChange, ...binding }, fieldState }) => (
        <TextField
          {...binding}
          inputRef={ref}
          label={config.label}
          required
          size="small"
          autoComplete="off"
          type={"type" in config ? config.type : undefined}
          InputLabelProps={"type" in config || "options" in config ? { shrink: true } : undefined}
          inputProps={{
            maxLength: "maxLength" in config ? config.maxLength : undefined,
            inputMode: "inputMode" in config ? config.inputMode : undefined,
            max: config.name === "dob" ? today : undefined,
          }}
          error={Boolean(fieldState.error)}
          helperText={fieldState.error?.message}
          sx={{
            maxWidth:
              config.name === "mobile"
                ? fieldWidth.mobile
                : config.name === "pinCode"
                  ? fieldWidth.pinCode
                  : config.name === "name"
                    ? fieldWidth.name
                    : undefined,
          }}
          select={"options" in config}
          SelectProps={"options" in config ? { native: true } : undefined}
          onChange={(event) => {
            const value = event.target.value;
            onChange(config.name === "documentNumber" ? value.toUpperCase() : value);
            clearErrors(config.name);
            if (config.name === "pinCode") setValue("postOffice", "");
            if (config.name === "documentType") {
              setValue("documentNumber", "");
              clearErrors("documentNumber");
            }
          }}
        >
          {"options" in config && [
            <option key="" value="" />,
            ...Object.entries(config.options).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            )),
          ]}
        </TextField>
      )}
    />
  );

  return (
    <Stack gap={1.5}>
      {fields.slice(0, 6).map(field)}
      <Controller
        control={control}
        name="postOffice"
        rules={{
          validate: (value) =>
            offices.some(({ postOffice }) => postOffice === value) || msg.postOfficeRequired,
        }}
        render={({ field, fieldState }) => (
          <SearchSelect
            name="postOffice"
            inputRef={field.ref}
            label="Post office"
            options={offices}
            value={offices.find(({ postOffice }) => postOffice === field.value) ?? null}
            onChange={(office) => {
              field.onChange(office?.postOffice ?? "");
              clearErrors("postOffice");
            }}
            getOptionKey={({ postOffice }) => postOffice}
            getOptionLabel={({ postOffice }) => postOffice}
            loading={postal.isFetching}
            noOptionsText={pinPattern.test(pinCode) ? "No post offices found" : "Enter a pincode"}
            error={Boolean(fieldState.error)}
            helperText={fieldState.error?.message}
          />
        )}
      />
      {fields.slice(6).map(field)}
    </Stack>
  );
}
