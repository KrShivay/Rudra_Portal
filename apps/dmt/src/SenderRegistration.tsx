import { useState, type FormEvent } from "react";
import { Alert, TextField } from "@mui/material";
import {
  useRegisterDmtSenderMutation,
  useVerifyDmtSenderMutation,
  type GetDmtConfigApiResponse,
} from "@rd/api-client";
import { extractFieldErrors, isInlineApiError, useLanguage } from "@rd/platform";
import { formColumnSx, Box, Button, Stack, Typography, useFieldErrors } from "@rd/ui";
import { dmtErrorMessage, type Sender } from "./dmt";
import { dmtMessages } from "./messages";
import { OtpStep } from "./OtpStep";

type RequiredField = GetDmtConfigApiResponse["requiredSenderFields"][number];

const maxSends = 3;

export function SenderRegistration({
  mobile,
  requiredFields,
  onActive,
}: {
  mobile: string;
  requiredFields: readonly RequiredField[];
  onActive: (sender: Sender) => void;
}) {
  const { language } = useLanguage();
  const msg = dmtMessages[language];
  const { formRef, errorFor, helperFor, validate, showErrors, clearError } = useFieldErrors<
    "name" | RequiredField
  >();
  const [name, setName] = useState("");
  const [profile, setProfile] = useState({ address: "", dateOfBirth: "", pincode: "" });
  const [registerError, setRegisterError] = useState<string>();
  const [serverFields, setServerFields] = useState<RequiredField[]>([]);
  const visibleFields = [...new Set([...requiredFields, ...serverFields])];
  const [otpRef, setOtpRef] = useState<string>();
  const [issuedAt, setIssuedAt] = useState(0);
  const [sends, setSends] = useState(0);
  const [verifyError, setVerifyError] = useState<string>();
  const [register, registering] = useRegisterDmtSenderMutation();
  const [verify, verifying] = useVerifyDmtSenderMutation();

  async function send() {
    const trimmed = name.trim();
    const address = profile.address.trim();
    const { dateOfBirth, pincode } = profile;
    const date = new Date(dateOfBirth);
    const validDate =
      Number.isFinite(date.getTime()) &&
      date.toISOString().slice(0, 10) === dateOfBirth &&
      date.getTime() < Date.now();
    if (
      !validate(() => ({
        name: trimmed ? undefined : msg.senderNameRequired,
        address:
          (visibleFields.includes("address") || address) && !/^[ -~]{1,200}$/.test(address)
            ? msg.addressRequired
            : undefined,
        dateOfBirth:
          (visibleFields.includes("dateOfBirth") || dateOfBirth) && !validDate
            ? msg.dateOfBirthRequired
            : undefined,
        pincode:
          (visibleFields.includes("pincode") || pincode) && !/^\d{6}$/.test(pincode)
            ? msg.pincodeRequired
            : undefined,
      }))
    )
      return;
    setVerifyError(undefined);
    setRegisterError(undefined);
    try {
      const { otpRef: next } = await register({
        body: {
          mobile,
          name: trimmed,
          ...(address && { address }),
          ...(dateOfBirth && { dateOfBirth }),
          ...(pincode && { pincode }),
        },
      }).unwrap();
      setOtpRef(next);
      setIssuedAt(Date.now());
      setSends((count) => count + 1);
    } catch (failure) {
      const mapped = extractFieldErrors(failure);
      if (mapped) {
        setServerFields((previous) => [
          ...new Set([
            ...previous,
            ...(["address", "dateOfBirth", "pincode"] as const).filter((field) =>
              Boolean(mapped[field]),
            ),
          ]),
        ]);
        showErrors(mapped);
      } else if (isInlineApiError(failure)) setRegisterError(dmtErrorMessage(failure));
    }
  }

  async function check(otp: string) {
    if (!otpRef) return;
    setVerifyError(undefined);
    try {
      onActive(await verify({ body: { mobile, otpRef, otp } }).unwrap());
    } catch (failure) {
      if (isInlineApiError(failure)) setVerifyError(dmtErrorMessage(failure));
    }
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!registering.isLoading) void send();
  }

  return (
    <Stack spacing={2} data-testid="dmt-registration" sx={{ width: "100%" }}>
      <Typography component="h2" data-testid="dmt-registration-heading" variant="h5">
        {otpRef ? "Verify the customer's mobile" : "Register sender"}
      </Typography>
      {otpRef ? (
        <>
          <Typography color="text.secondary">Enter the 6-digit OTP sent to {mobile}.</Typography>
          <OtpStep
            label="Customer OTP"
            testId="dmt-registration-otp"
            submitLabel="Verify OTP"
            issuedAt={issuedAt}
            sendsLeft={maxSends - sends}
            busy={verifying.isLoading || registering.isLoading}
            error={verifyError}
            onVerify={(otp) => void check(otp)}
            onResend={() => void send()}
          />
        </>
      ) : (
        <Stack
          ref={formRef}
          component="form"
          data-testid="dmt-registration-form"
          spacing={2}
          onSubmit={submit}
          noValidate
        >
          <Typography color="text.secondary">
            No sender was found for {mobile}. Register the customer to continue.
          </Typography>
          <Box
            sx={{
              ...formColumnSx,
              alignItems: "start",
              gap: 2,
            }}
          >
            <TextField
              data-testid="dmt-registration-name-field"
              name="name"
              label="Customer name"
              value={name}
              autoComplete="off"
              inputProps={{ maxLength: 80, "data-testid": "dmt-registration-name" }}
              error={errorFor("name")}
              helperText={helperFor("name", "As per customer ID")}
              onChange={(event) => {
                setName(event.target.value);
                clearError("name");
              }}
            />
            {visibleFields.map((field) => (
              <TextField
                data-testid={`dmt-registration-profile-field-${field.replace(/[A-Z]/g, (letter) => "-" + letter.toLowerCase())}`}
                key={field}
                name={field}
                label={msg[field]}
                value={profile[field]}
                type={field === "dateOfBirth" ? "date" : "text"}
                InputLabelProps={field === "dateOfBirth" ? { shrink: true } : undefined}
                autoComplete="off"
                inputProps={{
                  "data-testid": `dmt-registration-${field === "dateOfBirth" ? "dob" : field}`,
                  ...(field === "pincode"
                    ? { inputMode: "numeric", maxLength: 6 }
                    : field === "address"
                      ? { maxLength: 200 }
                      : {}),
                }}
                error={errorFor(field)}
                helperText={helperFor(field)}
                onChange={(event) => {
                  const value =
                    field === "pincode"
                      ? event.target.value.replace(/\D/g, "").slice(0, 6)
                      : event.target.value;
                  setProfile((previous) => ({ ...previous, [field]: value }));
                  clearError(field);
                }}
              />
            ))}
            {registerError && (
              <Alert
                severity="error"
                data-testid="dmt-registration-error"
                sx={{ gridColumn: "1 / -1" }}
              >
                {registerError}
              </Alert>
            )}
            <Button
              type="submit"
              testId="dmt-registration-submit"
              variant="contained"
              disabled={registering.isLoading}
              sx={{ justifySelf: { md: "start" } }}
            >
              {registering.isLoading ? "Sending OTP…" : "Register and send OTP"}
            </Button>
          </Box>
        </Stack>
      )}
    </Stack>
  );
}
