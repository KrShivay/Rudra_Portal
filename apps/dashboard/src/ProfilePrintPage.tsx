import { Link } from "react-router-dom";
import { GlobalStyles } from "@mui/material";
import {
  useGetIibfCertificateQuery,
  useGetProfileDetailsQuery,
  useGetProfileQuery,
  useGetProfileReferralsQuery,
  useGetProfileTermsQuery,
} from "@rd/api-client";
import {
  Box,
  Button,
  ErrorState,
  KeyValueList,
  PageHeader,
  Panel,
  Skeleton,
  Stack,
  Typography,
} from "@rd/ui";
import { useLanguage } from "@rd/platform";
import { formatDateTime } from "./ist";
import { serviceLabel } from "./service-labels";

const certificateLabels = {
  not_uploaded: "Not uploaded",
  pending_review: "Pending review",
  approved: "Approved",
  rejected: "Rejected",
} as const;

// Hide the shell and the controls when printing; only the sheet stays.
const printStyles = {
  "@media print": {
    "[data-portal-chrome], .profile-print-hide": { display: "none !important" },
    "#profile-print": { color: "#000", background: "#fff" },
  },
};

export function Component() {
  const { language } = useLanguage();
  const profile = useGetProfileQuery(undefined, { refetchOnMountOrArgChange: true });
  const details = useGetProfileDetailsQuery(undefined, { refetchOnMountOrArgChange: true });
  const certificate = useGetIibfCertificateQuery(undefined, { refetchOnMountOrArgChange: true });
  const terms = useGetProfileTermsQuery(undefined, { refetchOnMountOrArgChange: true });
  const referrals = useGetProfileReferralsQuery({ page: 1 }, { refetchOnMountOrArgChange: true });
  const failed = profile.isError || details.isError || certificate.isError || terms.isError;
  const ready = profile.data && details.data && certificate.data && terms.data;
  const retry = () => {
    void profile.refetch();
    void details.refetch();
    void certificate.refetch();
    void terms.refetch();
  };
  const address = details.data?.address;

  return (
    <Stack spacing={3} data-testid="profile-print-screen">
      <GlobalStyles styles={printStyles} />
      <Box className="profile-print-hide">
        <PageHeader
          title="Print profile"
          description="A one page summary of your profile for your records."
          actions={
            <Stack direction="row" spacing={1}>
              {/* eslint-disable-next-line rd/require-test-id -- Dashboard async bundle budget. */}
              <Button component={Link} to="/profile" variant="outlined">
                Back to profile
              </Button>
              <Button
                variant="contained"
                testId="profile-print-action"
                onClick={() => window.print()}
                disabled={!ready}
              >
                Print
              </Button>
            </Stack>
          }
        />
      </Box>
      {failed ? (
        <ErrorState title="Profile could not load" onRetry={retry} />
      ) : ready ? (
        <Stack id="profile-print" spacing={2}>
          <Typography data-testid="profile-print-title" component="h2" variant="h5">
            Agent profile: {profile.data!.name}
          </Typography>
          <Panel title="Account">
            <KeyValueList
              rows={[
                { label: "Name", value: details.data!.ownerName },
                { label: "Mobile number", value: `••••••${details.data!.mobileLast4}` },
                { label: "Account status", value: profile.data!.status },
                {
                  label: "Services",
                  value:
                    profile
                      .data!.entitlements.map((code) => serviceLabel(code, undefined, language))
                      .join(", ") || "None",
                },
                ...(referrals.data ? [{ label: "Referral code", value: referrals.data.code }] : []),
              ]}
            />
          </Panel>
          <Panel title="Business and address">
            <KeyValueList
              rows={[
                { label: "Business name", value: details.data!.businessName ?? "—" },
                { label: "Email", value: details.data!.email ?? "—" },
                {
                  label: "Address",
                  value: address ? [address.line1, address.line2].filter(Boolean).join(", ") : "—",
                },
                { label: "PIN code", value: address?.pinCode ?? "—" },
                { label: "Post office", value: address?.postOffice ?? "—" },
                { label: "District", value: address?.district ?? "—" },
                { label: "State", value: address?.state ?? "—" },
              ]}
            />
          </Panel>
          <Panel title="Compliance">
            <KeyValueList
              rows={[
                {
                  label: "IIBF certificate",
                  value: certificateLabels[certificate.data!.status],
                },
                ...terms.data!.documents.map((item) => ({
                  label: item.document === "terms" ? "Terms of use" : "Referral terms",
                  value: item.acceptedAt
                    ? `Version ${item.acceptedVersion}, accepted ${formatDateTime(item.acceptedAt)}`
                    : "Not accepted",
                })),
              ]}
            />
          </Panel>
        </Stack>
      ) : (
        <Box role="status" aria-label="Loading profile">
          <Skeleton sx={{ height: 224 }} />
        </Box>
      )}
    </Stack>
  );
}
