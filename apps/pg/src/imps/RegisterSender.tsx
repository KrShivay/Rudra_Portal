import { useState } from "react";
import { MenuItem } from "@mui/material";
import {
  useLookupPgImpsPincodeMutation,
  useRegisterPgImpsSenderMutation,
  type LookupPgImpsPincodeApiResponse,
} from "@rd/api-client";
import { istToday } from "@rd/history";
import { Button, Stack, useToast } from "@rd/ui";
import { PgField, usePgForm, usePgMessages } from "../PgForm";
import { TransferForm } from "../TransferForm";
import type { Sender, SenderKey } from "./types";

const empty = {
  firstName: "",
  lastName: "",
  dob: "",
  gender: "",
  pincode: "",
  stateName: "",
  district: "",
  city: "",
  address1: "",
  address2: "",
  documentType: "",
  idNumber: "",
};
type Field = keyof typeof empty;
const fields = Object.keys(empty) as Field[];
const registrationFields = Object.fromEntries(fields.map((field) => [field, field]));
const name = /^[A-Za-z]+(?: [A-Za-z]+)*$/;
const address = /^[A-Za-z0-9 ,./#'-]{1,120}$/;

export function RegisterSender({
  sender,
  onRegistered,
  onBack,
}: {
  sender: SenderKey;
  onRegistered: (sender: Sender) => void;
  onBack: () => void;
}) {
  const msg = usePgMessages();
  const form = usePgForm<Field>();
  const { notify } = useToast();
  const [draft, setDraft] = useState(empty);
  const [postal, setPostal] = useState<LookupPgImpsPincodeApiResponse>();
  const [lookup, looking] = useLookupPgImpsPincodeMutation();
  const [register, registering] = useRegisterPgImpsSenderMutation();
  const busy = looking.isLoading || registering.isLoading;

  function change(field: Field, value: string) {
    if (field === "pincode") {
      setPostal(undefined);
      setDraft((old) => ({ ...old, pincode: value, stateName: "", district: "", city: "" }));
      form.clearError("city");
    } else setDraft((old) => ({ ...old, [field]: value }));
    form.clearError(field);
  }

  async function findPincode() {
    if (!/^[1-9]\d{5}$/.test(draft.pincode)) {
      form.setFieldError("pincode", msg.pincodeInvalid);
      return;
    }
    try {
      const result = await lookup({ body: { pincode: draft.pincode } }).unwrap();
      setPostal(result);
      setDraft((old) => ({
        ...old,
        stateName: result.state,
        district: result.district,
        city: result.tehsils.length === 1 ? result.tehsils[0] : "",
      }));
      form.clearError("pincode");
      form.clearError("stateName");
      form.clearError("district");
      form.clearError("city");
    } catch (error) {
      form.fail(error, { pincode: "pincode" });
    } finally {
      looking.reset();
    }
  }

  async function submit() {
    const today = istToday();
    const age =
      Number(today.slice(0, 4)) -
      Number(draft.dob.slice(0, 4)) -
      Number(today.slice(5) < draft.dob.slice(5));
    const validName = (value: string) =>
      value.trim().length >= 2 && value.trim().length <= 50 && name.test(value.trim());
    const { gender, documentType, address2, ...rest } = draft;
    const validGender = gender === "male" || gender === "female" || gender === "other";
    const validDocument = documentType === "aadhaar" || documentType === "voter_id";
    if (
      !form.validate(() => ({
        firstName: validName(draft.firstName) ? undefined : msg.firstNameInvalid,
        lastName:
          validName(draft.lastName) &&
          draft.firstName.trim().toLowerCase() !== draft.lastName.trim().toLowerCase()
            ? undefined
            : msg.lastNameInvalid,
        dob: draft.dob && age >= 18 && age <= 120 ? undefined : msg.adultDob,
        gender: validGender ? undefined : msg.chooseGender,
        pincode: postal?.pincode === draft.pincode ? undefined : msg.postalRequired,
        stateName: validName(draft.stateName) ? undefined : msg.postalRequired,
        district: validName(draft.district) ? undefined : msg.postalRequired,
        city:
          postal?.tehsils.includes(draft.city) ||
          (postal && !postal.tehsils.length && validName(draft.city))
            ? undefined
            : msg.chooseCity,
        address1: address.test(draft.address1.trim()) ? undefined : msg.addressInvalid,
        address2:
          !address2.trim() || address.test(address2.trim()) ? undefined : msg.addressInvalid,
        documentType: validDocument ? undefined : msg.chooseDocument,
        idNumber: (documentType === "aadhaar" ? /^\d{12}$/ : /^[A-Za-z0-9]{10,15}$/).test(
          draft.idNumber.trim(),
        )
          ? undefined
          : documentType === "aadhaar"
            ? msg.aadhaarInvalid
            : msg.voterIdInvalid,
      })) ||
      !validGender ||
      !validDocument
    )
      return;
    try {
      const result = await register({
        body: {
          ...sender,
          ...rest,
          firstName: rest.firstName.trim(),
          lastName: rest.lastName.trim(),
          city: rest.city.trim(),
          address1: rest.address1.trim(),
          idNumber: rest.idNumber.trim(),
          gender,
          documentType,
          ...(address2.trim() && { address2: address2.trim() }),
        },
      }).unwrap();
      if (result.status === "found") {
        if (result.message) notify({ message: result.message });
        onRegistered(result);
      }
    } catch (error) {
      form.fail(error, registrationFields);
    } finally {
      registering.reset();
    }
  }

  return (
    <TransferForm form={form} busy={busy} onSubmit={() => void submit()}>
      {fields.map((field) => {
        const options =
          field === "gender"
            ? (["male", "female", "other"] as const).map((value) => ({ value, label: msg[value] }))
            : field === "documentType"
              ? (["aadhaar", "voter_id"] as const).map((value) => ({ value, label: msg[value] }))
              : field === "city" && postal?.tehsils.length
                ? postal.tehsils.map((value) => ({ value, label: value }))
                : undefined;
        return (
          <Stack key={field} spacing={1}>
            <PgField
              testId={`pg-imps-sender-field-${field.replace(/[A-Z]/g, (letter) => "-" + letter.toLowerCase())}`}
              name={field}
              label={msg[field]}
              value={draft[field]}
              type={field === "dob" ? "date" : "text"}
              select={!!options}
              feedback={form.helperFor(field)}
              disabled={busy}
              InputLabelProps={field === "dob" ? { shrink: true } : undefined}
              inputProps={{
                readOnly: field === "stateName" || field === "district",
                inputMode: field === "pincode" ? "numeric" : undefined,
              }}
              onChange={(event) => change(field, event.target.value)}
            >
              {options && [
                <MenuItem data-testid={`pg-imps-sender-${field}-empty`} key="" value="">
                  {msg.chooseField}
                </MenuItem>,
                ...options.map(({ value, label }) => (
                  <MenuItem
                    data-testid={`pg-imps-sender-${field}-${value}`}
                    key={value}
                    value={value}
                  >
                    {label}
                  </MenuItem>
                )),
              ]}
            </PgField>
            {field === "pincode" && (
              <Button
                testId="pg-imps-sender-find-pincode"
                variant="outlined"
                disabled={busy}
                onClick={() => void findPincode()}
              >
                {msg.findPincode}
              </Button>
            )}
          </Stack>
        );
      })}
      <Stack direction="row" gap={1}>
        <Button testId="pg-imps-sender-back" disabled={busy} onClick={onBack}>
          {msg.back}
        </Button>
        <Button testId="pg-imps-sender-register" variant="contained" type="submit" disabled={busy}>
          {msg.registerSender}
        </Button>
      </Stack>
    </TransferForm>
  );
}
