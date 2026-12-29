import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { MenuItem, TextField } from "@mui/material";
import {
  useGetProfileDetailsQuery,
  useLookupPostalCodeQuery,
  useUpdateProfileDetailsMutation,
  type GetProfileDetailsApiResponse,
} from "@rd/api-client";
import { describeApiError, extractFieldErrors, useLanguage } from "@rd/platform";
import {
  Alert,
  Box,
  Button,
  ErrorState,
  KeyValueList,
  PageHeader,
  Panel,
  Skeleton,
  Stack,
  fieldWidth,
  formColumnSx,
  formatDateTime,
  useFieldErrors,
} from "@rd/ui";
import { dashboardMessages } from "./messages";

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function DetailsForm({ details }: { details: GetProfileDetailsApiResponse }) {
  const { language } = useLanguage();
  const msg = dashboardMessages[language];
  const { formRef, errorFor, helperFor, validate, showErrors, clearError } = useFieldErrors<
    "businessName" | "email" | "line1" | "line2" | "pinCode" | "postOffice"
  >();
  const [update, { isLoading }] = useUpdateProfileDetailsMutation();
  const [businessName, setBusinessName] = useState(details.businessName ?? "");
  const [email, setEmail] = useState(details.email ?? "");
  const [line1, setLine1] = useState(details.address?.line1 ?? "");
  const [line2, setLine2] = useState(details.address?.line2 ?? "");
  const [pinCode, setPinCode] = useState(details.address?.pinCode ?? "");
  const [postOffice, setPostOffice] = useState(details.address?.postOffice ?? "");
  const [current, setCurrent] = useState(details);
  const [message, setMessage] = useState<{ severity: "success" | "error"; text: string }>();
  const pinReady = /^[1-9][0-9]{5}$/.test(pinCode);
  const postal = useLookupPostalCodeQuery({ pinCode }, { skip: !pinReady });
  const pinLoading = pinReady && postal.isFetching;
  const offices = pinReady && !pinLoading ? (postal.currentData?.offices ?? []) : [];
  const office = offices.find((item) => item.postOffice === postOffice);
  const postalStatus =
    postal.error && typeof postal.error === "object" && "status" in postal.error
      ? postal.error.status
      : undefined;
  const pinNotFound =
    pinReady &&
    !pinLoading &&
    ((postal.isError && postalStatus === 404) ||
      (!postal.isError && Boolean(postal.currentData) && offices.length === 0));
  const pinFailed = pinReady && !pinLoading && postal.isError && postalStatus !== 404;
  const prevPinLoading = useRef(false);
  useEffect(() => {
    if (prevPinLoading.current && !pinLoading) clearError("pinCode");
    prevPinLoading.current = pinLoading;
  }, [pinLoading, clearError]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setMessage(undefined);
    if (isLoading) return;
    const ok = validate(() => ({
      businessName: businessName.trim().length < 2 ? msg.businessNameRequired : undefined,
      email: email.trim() && !emailPattern.test(email.trim()) ? msg.emailInvalid : undefined,
      line1: line1.trim().length < 3 ? msg.line1Required : undefined,
      pinCode: !pinReady
        ? msg.pinCodeInvalid
        : pinLoading
          ? msg.pinCodeWait
          : pinNotFound
            ? msg.pinCodeNotFound
            : pinFailed
              ? msg.pinCodeLookupFailed
              : undefined,
      postOffice:
        !pinLoading && !pinNotFound && !pinFailed && !office ? msg.postOfficeRequired : undefined,
    }));
    if (!ok) return;
    try {
      const saved = await update({
        body: {
          businessName: businessName.trim(),
          email: email.trim() || null,
          line1: line1.trim(),
          line2: line2.trim() || null,
          pinCode,
          postOffice,
        },
      }).unwrap();
      setCurrent(saved);
      setMessage({ severity: "success", text: "Details saved." });
    } catch (error) {
      const mapped = extractFieldErrors(error);
      if (mapped) showErrors(mapped);
      else setMessage({ severity: "error", text: describeApiError(error).message });
    }
  }

  return (
    <Stack spacing={2}>
      <Panel title="Account">
        <KeyValueList
          rows={[
            { label: "Name", value: current.ownerName },
            { label: "Mobile number", value: `••••••${current.mobileLast4}` },
            {
              label: "Last updated",
              value: current.updatedAt ? formatDateTime(current.updatedAt) : "Not saved yet",
            },
          ]}
        />
      </Panel>
      <Panel title="Business and address">
        <Stack
          ref={formRef}
          component="form"
          data-testid="profile-details-form"
          onSubmit={(event) => void submit(event)}
          noValidate
          spacing={2}
          sx={{ maxWidth: formColumnSx.maxWidth }}
        >
          {message && (
            <Alert severity={message.severity} data-testid={`profile-details-${message.severity}`}>
              {message.text}
            </Alert>
          )}
          {/* eslint-disable-next-line rd/require-test-id -- Dashboard async bundle budget. */}
          <TextField
            name="businessName"
            label="Business or shop name"
            required
            autoComplete="off"
            value={businessName}
            onChange={(event) => {
              setBusinessName(event.target.value);
              clearError("businessName");
            }}
            inputProps={{ maxLength: 80, "data-testid": "profile-details-business-name" }}
            error={errorFor("businessName")}
            helperText={helperFor("businessName")}
          />
          <TextField
            data-testid="profile-details-email"
            name="email"
            label="Email"
            type="email"
            autoComplete="off"
            value={email}
            onChange={(event) => {
              setEmail(event.target.value);
              clearError("email");
            }}
            inputProps={{ maxLength: 120 }}
            error={errorFor("email")}
            helperText={helperFor("email", "Optional.")}
          />
          {/* eslint-disable-next-line rd/require-test-id -- Dashboard async bundle budget. */}
          <TextField
            name="line1"
            label="Address line 1"
            required
            autoComplete="off"
            value={line1}
            onChange={(event) => {
              setLine1(event.target.value);
              clearError("line1");
            }}
            inputProps={{ maxLength: 100, "data-testid": "profile-details-address-line-1" }}
            error={errorFor("line1")}
            helperText={helperFor("line1")}
          />
          <TextField
            data-testid="profile-details-line-2"
            name="line2"
            label="Address line 2"
            autoComplete="off"
            value={line2}
            onChange={(event) => {
              setLine2(event.target.value);
              clearError("line2");
            }}
            inputProps={{ maxLength: 100 }}
            error={errorFor("line2")}
            helperText={helperFor("line2")}
          />
          <Stack direction="row" spacing={1} alignItems="flex-start" flexWrap="wrap">
            {/* eslint-disable-next-line rd/require-test-id -- Dashboard async bundle budget. */}
            <TextField
              name="pinCode"
              label="PIN code"
              required
              autoComplete="off"
              value={pinCode}
              onChange={(event) => {
                setPinCode(event.target.value.replace(/\D/g, "").slice(0, 6));
                setPostOffice("");
                clearError("pinCode");
                clearError("postOffice");
              }}
              inputProps={{
                inputMode: "numeric",
                maxLength: 6,
                "data-testid": "profile-details-pin-code",
              }}
              sx={{ maxWidth: fieldWidth.pinCode }}
              error={errorFor("pinCode") || pinNotFound || pinFailed}
              helperText={helperFor(
                "pinCode",
                pinLoading
                  ? msg.pinCodeChecking
                  : pinNotFound
                    ? msg.pinCodeNotFound
                    : pinFailed
                      ? msg.pinCodeLookupFailed
                      : undefined,
              )}
            />
            {pinFailed && (
              <Button
                testId="profile-details-pin-retry"
                type="button"
                variant="outlined"
                onClick={() => void postal.refetch()}
                sx={{ mt: 0.75 }}
              >
                {msg.retry}
              </Button>
            )}
          </Stack>
          {/* eslint-disable-next-line rd/require-test-id -- Dashboard async bundle budget. */}
          <TextField
            select
            name="postOffice"
            SelectProps={{
              SelectDisplayProps: {
                "data-testid": "profile-details-post-office",
              } as import("react").HTMLAttributes<HTMLDivElement>,
            }}
            label="Post office"
            required
            value={office ? postOffice : ""}
            onChange={(event) => {
              setPostOffice(event.target.value);
              clearError("postOffice");
            }}
            disabled={!offices.length || pinLoading}
            error={errorFor("postOffice")}
            helperText={pinLoading ? msg.pinCodeChecking : helperFor("postOffice")}
          >
            {offices.map((item) => (
              // eslint-disable-next-line rd/require-test-id -- Dashboard async bundle budget.
              <MenuItem key={item.postOffice} value={item.postOffice}>
                {item.postOffice}
              </MenuItem>
            ))}
          </TextField>
          <Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
            {/* eslint-disable-next-line rd/require-test-id -- Dashboard async bundle budget. */}
            <TextField label="District" value={office?.district ?? ""} disabled sx={{ flex: 1 }} />
            {/* eslint-disable-next-line rd/require-test-id -- Dashboard async bundle budget. */}
            <TextField
              inputProps={{ "data-testid": "profile-details-state" }}
              label="State"
              value={office?.state ?? ""}
              disabled
              sx={{ flex: 1 }}
            />
          </Stack>
          <Box>
            <Button
              testId="profile-details-save"
              type="submit"
              variant="contained"
              disabled={isLoading}
            >
              Save details
            </Button>
          </Box>
        </Stack>
      </Panel>
    </Stack>
  );
}

export function Component() {
  const { data, isError, refetch } = useGetProfileDetailsQuery(undefined, {
    refetchOnMountOrArgChange: true,
  });
  return (
    <Stack spacing={3} data-testid="profile-details-screen">
      <PageHeader
        title="My details"
        description="Your business, contact and address details."
        actions={
          // eslint-disable-next-line rd/require-test-id -- Dashboard async bundle budget.
          <Button component={Link} to="/profile" variant="outlined">
            Back to profile
          </Button>
        }
      />
      {isError ? (
        <ErrorState title="Details could not load" onRetry={refetch} />
      ) : data ? (
        <DetailsForm key={data.updatedAt ?? "new"} details={data} />
      ) : (
        <Box role="status" aria-label="Loading details">
          <Skeleton sx={{ height: 224 }} />
        </Box>
      )}
    </Stack>
  );
}
