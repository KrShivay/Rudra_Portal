import { useState } from "react";
import { useStore } from "react-redux";
import { DialogActions, DialogContent, DialogTitle, MenuItem, TextField } from "@mui/material";
import {
  api,
  createSubAgent,
  useListSubAgentStatesQuery,
  type createApiStore,
  type SubAgent,
} from "@rd/api-client";
import { useLanguage } from "@rd/platform";
import { Alert, Button, Dialog, Stack, useFieldErrors } from "@rd/ui";
import { dashboardMessages } from "./messages";
import { SubagentTpin } from "./SubagentTpin";

const fields = ["firstName", "lastName", "mobile", "address", "state", "pinCode"] as const;
type Field = (typeof fields)[number];
const labels: Record<Field, string> = {
  firstName: "First name",
  lastName: "Last name",
  mobile: "Mobile number",
  address: "Address",
  state: "State",
  pinCode: "PIN code",
};

function validate(
  values: Record<Field, string>,
  msg: { required: string; mobileInvalid: string; pinCodeInvalid: string },
) {
  const errors: Partial<Record<Field, string>> = {};
  for (const field of ["firstName", "lastName", "address", "state"] as const)
    if (!values[field].trim()) errors[field] = msg.required;
  if (!/^[6-9]\d{9}$/.test(values.mobile.trim())) errors.mobile = msg.mobileInvalid;
  if (!/^[1-9]\d{5}$/.test(values.pinCode.trim())) errors.pinCode = msg.pinCodeInvalid;
  return errors;
}

// Core answers with a business rule; show it next to the field it is about.
export function SubagentCreate({
  onClose,
  onCreated,
}: {
  onClose: () => void;
  onCreated: (subAgent: SubAgent) => void;
}) {
  const { language } = useLanguage();
  const msg = dashboardMessages[language];
  const store = useStore() as ReturnType<typeof createApiStore>;
  const states = useListSubAgentStatesQuery();
  const [values, setValues] = useState<Record<Field, string>>({
    firstName: "",
    lastName: "",
    mobile: "",
    address: "",
    state: "",
    pinCode: "",
  });
  const {
    formRef,
    errorFor,
    helperFor,
    validate: runValidate,
    clearError,
  } = useFieldErrors<Field>();
  const [step, setStep] = useState<"form" | "tpin">("form");
  const [problem, setProblem] = useState<string>();

  const body = () => ({
    firstName: values.firstName.trim(),
    lastName: values.lastName.trim(),
    mobile: values.mobile.trim(),
    address: values.address.trim(),
    state: values.state,
    pinCode: values.pinCode.trim(),
  });

  function review() {
    if (!runValidate(() => validate(values, msg))) return;
    setProblem(undefined);
    setStep("tpin");
  }

  const set = (field: Field) => (event: { target: { value: string } }) => {
    const value =
      field === "mobile" || field === "pinCode"
        ? event.target.value.replace(/\D/g, "")
        : event.target.value;
    setValues((previous) => ({ ...previous, [field]: value }));
    clearError(field);
  };
  const stateName = states.data?.items.find(({ code }) => code === values.state)?.name ?? "";

  return (
    <>
      <Dialog
        open={step === "form"}
        testId="subagent-create-dialog"
        onClose={onClose}
        fullWidth
        maxWidth="sm"
        aria-labelledby="subagent-create-title"
      >
        <DialogTitle id="subagent-create-title">Add sub-agent</DialogTitle>
        <DialogContent>
          <Stack ref={formRef} spacing={2} sx={{ pt: 1 }}>
            {problem && (
              <Alert severity="error" data-testid="subagent-create-error">
                {problem}
              </Alert>
            )}
            {states.isError && (
              <Alert
                severity="error"
                action={
                  // eslint-disable-next-line rd/require-test-id -- Dashboard async bundle budget.
                  <Button onClick={() => void states.refetch()}>Try again</Button>
                }
              >
                States could not load.
              </Alert>
            )}
            {fields.map((field) => (
              // eslint-disable-next-line rd/require-test-id -- Dashboard async bundle budget.
              <TextField
                key={field}
                name={field}
                select={field === "state"}
                SelectProps={
                  field === "state"
                    ? {
                        SelectDisplayProps: {
                          "data-testid": "subagent-create-state",
                        } as import("react").HTMLAttributes<HTMLDivElement>,
                      }
                    : undefined
                }
                size="small"
                label={labels[field]}
                value={values[field]}
                onChange={set(field)}
                error={errorFor(field)}
                helperText={helperFor(field)}
                autoComplete="off"
                inputProps={{
                  "data-testid":
                    field === "state"
                      ? undefined
                      : `subagent-create-${field.replace(/[A-Z]/g, (letter) => "-" + letter.toLowerCase())}`,
                  maxLength: field === "mobile" ? 10 : field === "pinCode" ? 6 : 200,
                  inputMode: field === "mobile" || field === "pinCode" ? "numeric" : undefined,
                }}
                disabled={field === "state" && !states.data}
              >
                {field === "state" &&
                  states.data?.items.map(({ code, name }) => (
                    <MenuItem
                      key={code}
                      value={code}
                      data-testid={`subagent-create-state-${code.toLowerCase()}`}
                    >
                      {name}
                    </MenuItem>
                  ))}
              </TextField>
            ))}
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button testId="subagent-create-cancel" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="contained" testId="subagent-create-submit" onClick={review}>
            Continue to TPIN
          </Button>
        </DialogActions>
      </Dialog>
      <SubagentTpin
        open={step === "tpin"}
        title="Confirm with TPIN"
        summary={`Add ${values.firstName.trim()} ${values.lastName.trim()} (${stateName}) as a sub-agent`}
        payload={JSON.stringify(body())}
        send={(tpin, key) =>
          store.dispatch(createSubAgent({ "idempotency-key": key, body: { ...body(), tpin } }))
        }
        onDone={(subAgent) => {
          store.dispatch(api.util.invalidateTags([{ type: "SubAgent", id: "LIST" }]));
          onCreated(subAgent);
        }}
        onCancel={() => setStep("form")}
        onProblem={(message) => {
          setProblem(message);
          setStep("form");
        }}
      />
    </>
  );
}
