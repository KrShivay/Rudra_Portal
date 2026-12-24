import { useState } from "react";
import { Link } from "react-router-dom";
import { useAcceptProfileTermsMutation, useGetProfileTermsQuery } from "@rd/api-client";
import type { GetProfileTermsApiResponse } from "@rd/api-client";
import { describeApiError } from "@rd/platform";
import {
  Alert,
  Box,
  Button,
  ErrorState,
  Link as UiLink,
  PageHeader,
  Panel,
  Skeleton,
  Stack,
  StatusBadge,
  Typography,
} from "@rd/ui";
import { formatDateTime } from "./ist";

type Document = GetProfileTermsApiResponse["documents"][number];

// Summary of the legacy referral programme; Legal supplies the final wording.
const referralPoints = [
  "A referral counts once the new agent completes 25 financial transactions.",
  "Only financial transactions earn; balance enquiries and mini statements do not.",
  "Earnings reach your wallet within 72 hours of the referral meeting the requirement.",
  "The scheme can change or stop without prior notice.",
];

function Acceptance({ item }: { item: Document }) {
  const [accept, { isLoading }] = useAcceptProfileTermsMutation();
  const [error, setError] = useState<string>();
  const current = item.acceptedVersion === item.currentVersion;
  const title = item.document === "terms" ? "Terms of use" : "Referral terms";

  async function submit() {
    setError(undefined);
    try {
      await accept({ body: { document: item.document, version: item.currentVersion } }).unwrap();
    } catch (failure) {
      setError(describeApiError(failure).message);
    }
  }

  return (
    <Panel
      title={title}
      description={`Version ${item.currentVersion}`}
      actions={
        <StatusBadge
          status={current ? "success" : "pending"}
          label={current ? "Accepted" : "Not accepted"}
        />
      }
    >
      <Stack spacing={2}>
        {item.document === "terms" ? (
          <Typography variant="body2">
            Read the full{" "}
            <UiLink component={Link} to="/legal/terms">
              terms of use
            </UiLink>{" "}
            before accepting.
          </Typography>
        ) : (
          <Box component="ul" sx={{ m: 0, pl: 2.5 }}>
            {referralPoints.map((point) => (
              <li key={point}>{point}</li>
            ))}
          </Box>
        )}
        {error && <Alert severity="error">{error}</Alert>}
        {item.acceptedAt && (
          <Typography variant="body2" color="text.secondary">
            {current
              ? `Accepted on ${formatDateTime(item.acceptedAt)}.`
              : `Version ${item.acceptedVersion} was accepted on ${formatDateTime(item.acceptedAt)}. Please accept the new version.`}
          </Typography>
        )}
        {!current && (
          <Box>
            <Button
              variant="contained"
              onClick={() => void submit()}
              disabled={isLoading}
              testId={`profile-terms-accept-${item.document}`}
              aria-label={`Accept ${title.toLowerCase()}`}
            >
              Accept
            </Button>
          </Box>
        )}
      </Stack>
    </Panel>
  );
}

export function Component() {
  const { data, isError, refetch } = useGetProfileTermsQuery(undefined, {
    refetchOnMountOrArgChange: true,
  });
  return (
    <Stack spacing={3}>
      <PageHeader
        title="Terms and conditions"
        description="Your acceptance is recorded with the version and the time."
        actions={
          // eslint-disable-next-line rd/require-test-id -- Dashboard async bundle budget.
          <Button component={Link} to="/profile" variant="outlined">
            Back to profile
          </Button>
        }
      />
      {isError ? (
        <ErrorState title="Terms could not load" onRetry={refetch} />
      ) : data ? (
        data.documents.map((item) => <Acceptance key={item.document} item={item} />)
      ) : (
        <Box role="status" aria-label="Loading terms">
          <Skeleton sx={{ height: 160 }} />
        </Box>
      )}
    </Stack>
  );
}
