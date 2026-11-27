import { useState, type FormEvent } from "react";
import { TextField } from "@mui/material";
import { Alert, Button, KeyValueList, Paper, Stack, Typography } from "@rd/ui";
import { Link, useNavigate } from "react-router-dom";
import { recentIstBounds, type CaseSummary, type KycApi, type KycGrant } from "./api";
import { RequestError, useSubmission } from "./forms";

export function ToolPage({
  api,
  grant,
  title,
  reviewBase,
}: {
  api: KycApi;
  grant: KycGrant;
  title: string;
  reviewBase?: "/manager" | "/officer";
}) {
  const navigate = useNavigate();
  const submission = useSubmission();
  const [result, setResult] = useState<{
    agent: Awaited<ReturnType<KycApi["agent"]>>;
    reviews: CaseSummary[];
    reviewLookupFailed: boolean;
  }>();
  const verification = grant === "kyc_document_verification";

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const value = String(new FormData(event.currentTarget).get("lookup")).trim();
    if (verification) {
      if (reviewBase) navigate(`${reviewBase}/cases/${encodeURIComponent(value)}`);
      return;
    }
    void submission.run(async () => {
      setResult(undefined);
      const agent = await api.agent(value);
      const page = reviewBase
        ? await api
            .report({ ...recentIstBounds(7), agentMobile: agent.mobile })
            .catch(() => undefined)
        : undefined;
      setResult({
        agent,
        reviews: page?.items ?? [],
        reviewLookupFailed: !!reviewBase && !page,
      });
    });
  }

  const { agent, reviews, reviewLookupFailed } = result ?? {};

  return (
    <Stack gap={2}>
      <Typography component="h1" variant="h1">
        {title}
      </Typography>
      {!!submission.error && <RequestError error={submission.error} />}
      {verification && !reviewBase ? (
        <Alert severity="info">An officer or manager role is required to open a review.</Alert>
      ) : (
        <Paper variant="outlined" sx={{ p: { xs: 2, sm: 3 } }}>
          <Stack
            component="form"
            onSubmit={submit}
            autoComplete="off"
            gap={2}
            sx={{ maxWidth: 360 }}
          >
            <TextField
              name="lookup"
              label={verification ? "Review reference" : "Agent mobile"}
              size="small"
              required
              inputProps={
                verification
                  ? { maxLength: 64, pattern: "[A-Za-z0-9_\\-]{8,64}" }
                  : { inputMode: "numeric", pattern: "[6-9][0-9]{9}", maxLength: 10 }
              }
            />
            <Button
              type="submit"
              variant="contained"
              disabled={submission.busy}
              sx={{ alignSelf: "start" }}
            >
              {verification ? "Open review" : "Search"}
            </Button>
          </Stack>
        </Paper>
      )}
      {agent && (
        <Paper variant="outlined" sx={{ p: { xs: 2, sm: 3 }, overflowWrap: "anywhere" }}>
          <Stack gap={2}>
            <Typography component="h2" variant="h3">
              {agent.name}
            </Typography>
            <KeyValueList
              rows={[
                { label: "Agent mobile", value: agent.mobile },
                { label: "Role", value: agent.role },
                { label: "Status", value: agent.status },
                ...(agent.business
                  ? [
                      { label: "Business", value: agent.business.name },
                      { label: "PIN code", value: agent.business.pinCode },
                      { label: "Post office", value: agent.business.postOffice },
                      { label: "District", value: agent.business.district },
                      { label: "State", value: agent.business.state },
                    ]
                  : []),
              ]}
            />
            {reviewBase && (
              <Stack gap={1} alignItems="start">
                {reviewLookupFailed && (
                  <Typography>Recent KYC reviews could not be loaded.</Typography>
                )}
                {reviews?.map((review) => (
                  <Button
                    component={Link}
                    key={review.reviewId}
                    to={`${reviewBase}/cases/${encodeURIComponent(review.reviewId)}`}
                  >
                    View KYC details ({review.submittedAt.slice(0, 10)})
                  </Button>
                ))}
                <Button
                  component={Link}
                  to={`${reviewBase}/report`}
                  state={{ agentMobile: agent.mobile }}
                >
                  Search KYC report
                </Button>
              </Stack>
            )}
          </Stack>
        </Paper>
      )}
    </Stack>
  );
}
