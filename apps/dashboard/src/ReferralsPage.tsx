import { useState } from "react";
import { Link } from "react-router-dom";
import { useGetProfileReferralsQuery } from "@rd/api-client";
import {
  Box,
  Button,
  CopyButton,
  EmptyState,
  ErrorState,
  PageHeader,
  Panel,
  Skeleton,
  Stack,
  StatusBadge,
  Typography,
} from "@rd/ui";
import { formatDateTime } from "./ist";

const shareMessage = (code: string) =>
  `Join me as an agent on the portal. Use my referral code ${code} when you register.`;

export function Component() {
  const [page, setPage] = useState(1);
  const { data, isError, isFetching, refetch } = useGetProfileReferralsQuery(
    { page },
    { refetchOnMountOrArgChange: true },
  );
  const canShare = typeof navigator !== "undefined" && typeof navigator.share === "function";
  return (
    <Stack spacing={3}>
      <PageHeader
        title="Referrals"
        description="Share your referral code and track the agents who joined with it."
        actions={
          // eslint-disable-next-line rd/require-test-id -- Dashboard async bundle budget.
          <Button component={Link} to="/profile/terms" variant="outlined">
            Referral terms
          </Button>
        }
      />
      {isError ? (
        <ErrorState title="Referrals could not load" onRetry={refetch} />
      ) : !data ? (
        <Box role="status" aria-label="Loading referrals">
          <Skeleton sx={{ height: 160 }} />
        </Box>
      ) : (
        <>
          <Panel title="Your referral code">
            <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap">
              <Typography
                component="strong"
                variant="h5"
                aria-label="Referral code"
                data-testid="profile-referral-code"
                sx={{ letterSpacing: 2 }}
              >
                {data.code}
              </Typography>
              <CopyButton
                testId="profile-referrals-copy"
                text={data.code}
                label="Copy referral code"
              />
              {canShare && (
                <Button
                  data-testid="profile-referrals-share"
                  size="small"
                  onClick={() =>
                    void navigator.share({ text: shareMessage(data.code) }).catch(() => {})
                  }
                >
                  Share
                </Button>
              )}
            </Stack>
          </Panel>
          <Panel title="Referred agents" description={`${data.total} in total`}>
            {data.items.length ? (
              <Box sx={{ overflowX: "auto" }}>
                <Box component="table" sx={{ width: "100%", borderCollapse: "collapse" }}>
                  <caption style={{ position: "absolute", left: -9999 }}>Referred agents</caption>
                  <thead>
                    <tr>
                      {["Agent", "Mobile", "Status", "Joined"].map((heading) => (
                        <Box
                          component="th"
                          scope="col"
                          key={heading}
                          sx={{ textAlign: "start", p: 1, borderBottom: 1, borderColor: "divider" }}
                        >
                          {heading}
                        </Box>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {data.items.map((item) => (
                      <tr key={`${item.joinedAt}-${item.mobileLast4}`}>
                        <Box component="td" sx={{ p: 1 }}>
                          {item.name}
                        </Box>
                        <Box component="td" sx={{ p: 1 }}>{`••••••${item.mobileLast4}`}</Box>
                        <Box component="td" sx={{ p: 1 }}>
                          <StatusBadge
                            status={item.status === "active" ? "success" : "neutral"}
                            label={item.status}
                          />
                        </Box>
                        <Box component="td" sx={{ p: 1 }}>
                          {formatDateTime(item.joinedAt)}
                        </Box>
                      </tr>
                    ))}
                  </tbody>
                </Box>
              </Box>
            ) : (
              // eslint-disable-next-line rd/require-test-id -- Dashboard async bundle budget.
              <EmptyState title="No referrals yet">
                Agents who register with your code will appear here.
              </EmptyState>
            )}
            {(page > 1 || data.hasMore) && (
              <Stack direction="row" spacing={1} sx={{ mt: 2 }}>
                {/* eslint-disable-next-line rd/require-test-id -- Dashboard async bundle budget. */}
                <Button disabled={page === 1 || isFetching} onClick={() => setPage(page - 1)}>
                  Previous
                </Button>
                {/* eslint-disable-next-line rd/require-test-id -- Dashboard async bundle budget. */}
                <Button disabled={!data.hasMore || isFetching} onClick={() => setPage(page + 1)}>
                  Next
                </Button>
              </Stack>
            )}
          </Panel>
        </>
      )}
    </Stack>
  );
}
