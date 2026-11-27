import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { MenuItem, TextField } from "@mui/material";
import {
  useGetProfileDetailsQuery,
  useLookupPostalCodeQuery,
  useUpdateProfileDetailsMutation,
  type GetProfileDetailsApiResponse,
} from "@rd/api-client";
import { describeApiError } from "@rd/platform";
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
} from "@rd/ui";
import { formatIst } from "./ist";

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function DetailsForm({ details }: { details: GetProfileDetailsApiResponse }) {
  const [update, { isLoading }] = useUpdateProfileDetailsMutation();
  const [businessName, setBusinessName] = useState(details.businessName ?? "");
  const [email, setEmail] = useState(details.email ?? "");
  const [line1, setLine1] = useState(details.address?.line1 ?? "");
  const [line2, setLine2] = useState(details.address?.line2 ?? "");
  const [pinCode, setPinCode] = useState(details.address?.pinCode ?? "");
  const [postOffice, setPostOffice] = useState(details.address?.postOffice ?? "");
  const [current, setCurrent] = useState(details);
  const [touched, setTouched] = useState(false);
  const [message, setMessage] = useState<{ severity: "success" | "error"; text: string }>();
  const pinReady = /^[1-9][0-9]{5}$/.test(pinCode);
  const postal = useLookupPostalCodeQuery({ pinCode }, { skip: !pinReady });
  const offices = pinReady && !postal.isFetching ? (postal.currentData?.offices ?? []) : [];
  const office = offices.find((item) => item.postOffice === postOffice);
  const pinUnknown = pinReady && postal.isError;
  const errors = {
    businessName: businessName.trim().length < 2,
    email: Boolean(email.trim()) && !emailPattern.test(email.trim()),
    line1: line1.trim().length < 3,
    pinCode: !pinReady || pinUnknown,
    postOffice: !office,
  };
  const invalid = Object.values(errors).some(Boolean);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setTouched(true);
    setMessage(undefined);
    if (invalid || isLoading) return;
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
      setMessage({ severity: "error", text: describeApiError(error).message });
    }
  }

  const show = (field: keyof typeof errors) => touched && errors[field];
  return (
    <Stack spacing={2}>
      <Panel title="Account">
        <KeyValueList
          rows={[
            { label: "Name", value: current.ownerName },
            { label: "Mobile number", value: `••••••${current.mobileLast4}` },
            {
              label: "Last updated",
              value: current.updatedAt ? formatIst(current.updatedAt) : "Not saved yet",
            },
          ]}
        />
      </Panel>
      <Panel title="Business and address">
        <Stack component="form" onSubmit={(event) => void submit(event)} noValidate spacing={2}>
          {message && <Alert severity={message.severity}>{message.text}</Alert>}
          <TextField
            label="Business or shop name"
            required
            autoComplete="off"
            value={businessName}
            onChange={(event) => setBusinessName(event.target.value)}
            inputProps={{ maxLength: 80 }}
            error={show("businessName")}
            helperText={show("businessName") ? "Enter at least 2 characters." : undefined}
          />
          <TextField
            label="Email"
            type="email"
            autoComplete="off"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            inputProps={{ maxLength: 120 }}
            error={show("email")}
            helperText={show("email") ? "Enter a valid email address." : "Optional."}
          />
          <TextField
            label="Address line 1"
            required
            autoComplete="off"
            value={line1}
            onChange={(event) => setLine1(event.target.value)}
            inputProps={{ maxLength: 100 }}
            error={show("line1")}
            helperText={show("line1") ? "Enter at least 3 characters." : undefined}
          />
          <TextField
            label="Address line 2"
            autoComplete="off"
            value={line2}
            onChange={(event) => setLine2(event.target.value)}
            inputProps={{ maxLength: 100 }}
          />
          <TextField
            label="PIN code"
            required
            autoComplete="off"
            value={pinCode}
            onChange={(event) => {
              setPinCode(event.target.value.replace(/\D/g, "").slice(0, 6));
              setPostOffice("");
            }}
            inputProps={{ inputMode: "numeric", maxLength: 6 }}
            error={show("pinCode") || pinUnknown}
            helperText={
              pinUnknown
                ? "We could not find this PIN code."
                : show("pinCode")
                  ? "Enter a 6 digit PIN code."
                  : undefined
            }
          />
          <TextField
            select
            label="Post office"
            required
            value={office ? postOffice : ""}
            onChange={(event) => setPostOffice(event.target.value)}
            disabled={!offices.length}
            error={show("postOffice")}
            helperText={show("postOffice") ? "Choose a post office." : undefined}
          >
            {offices.map((item) => (
              <MenuItem key={item.postOffice} value={item.postOffice}>
                {item.postOffice}
              </MenuItem>
            ))}
          </TextField>
          <Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
            <TextField label="District" value={office?.district ?? ""} disabled sx={{ flex: 1 }} />
            <TextField label="State" value={office?.state ?? ""} disabled sx={{ flex: 1 }} />
          </Stack>
          <Box>
            <Button type="submit" variant="contained" disabled={isLoading}>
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
    <Stack spacing={3}>
      <PageHeader
        title="My details"
        description="Your business, contact and address details."
        actions={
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
