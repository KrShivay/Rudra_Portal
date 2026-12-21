import { useRef, useState, type FormEvent } from "react";
import FactCheckOutlined from "@mui/icons-material/FactCheckOutlined";
import PersonSearchOutlined from "@mui/icons-material/PersonSearchOutlined";
import { TextField } from "@mui/material";
import {
  Alert,
  Box,
  Button,
  KeyValueList,
  PageHeader,
  Paper,
  Stack,
  Typography,
  fieldWidth,
  formatDate,
  statusLabel,
} from "@rd/ui";
import { Link, useNavigate } from "react-router-dom";
import {
  agentIdentifierError,
  agentIdentifierHint,
  agentIdentifierInputPattern,
  isAgentIdentifier,
  normalizeAgentIdentifier,
  recentIstBounds,
  type CaseSummary,
  type KycApi,
  type KycGrant,
} from "./api";
import { RequestError, focusFirstError, useSubmission } from "./forms";

export function ToolPage({
  api,
  grant,
  title,
  reviewBase,
  canEditProfile = false,
}: {
  api: KycApi;
  grant: KycGrant;
  title: string;
  reviewBase?: "/manager" | "/officer";
  canEditProfile?: boolean;
}) {
  const navigate = useNavigate();
  const formRef = useRef<HTMLFormElement>(null);
  const submission = useSubmission();
  const [result, setResult] = useState<{
    agent: Awaited<ReturnType<KycApi["agent"]>>;
    reviews: CaseSummary[];
    reviewLookupFailed: boolean;
  }>();
  const verification = grant === "kyc_document_verification";
  const [lookupValue, setLookupValue] = useState("");
  const [lookupInvalid, setLookupInvalid] = useState(false);
  const [lookupError, setLookupError] = useState<string>();

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLookupError(undefined);
    const value = String(new FormData(event.currentTarget).get("lookup")).trim();
    if (verification) {
      if (!value) {
        setLookupInvalid(true);
        setLookupError("Enter a review reference, mobile number, 8-digit agent code, or PAN.");
        requestAnimationFrame(() => focusFirstError(formRef.current));
        return;
      }
      if (!reviewBase) return;
      if (isAgentIdentifier(value)) {
        const normalized = normalizeAgentIdentifier(value);
        void submission.run(async () => {
          const page = await api.report({ ...recentIstBounds(7), agentMobile: normalized });
          const match = page.items[0];
          if (!match) {
            setLookupInvalid(true);
            setLookupError("No recent KYC review found for this agent.");
            requestAnimationFrame(() => focusFirstError(formRef.current));
            return;
          }
          navigate(`${reviewBase}/cases/${encodeURIComponent(match.reviewId)}`);
        });
        return;
      }
      navigate(`${reviewBase}/cases/${encodeURIComponent(value)}`);
      return;
    }
    const valid = isAgentIdentifier(value);
    setLookupInvalid(!valid);
    if (!valid) {
      requestAnimationFrame(() => focusFirstError(formRef.current));
      return;
    }
    const normalized = normalizeAgentIdentifier(value);
    void submission.run(async () => {
      setResult(undefined);
      const agent = await api.agent(normalized);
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
  const Icon = verification ? FactCheckOutlined : PersonSearchOutlined;

  return (
    <Stack gap={2.5}>
      <PageHeader
        title={title}
        subtitle={
          verification
            ? "Jump directly to a KYC case by its review reference."
            : "Look up an agent profile and inspect recent KYC reviews."
        }
      />
      {!!submission.error && (
        <Box sx={{ width: "100%", maxWidth: 640, mx: "auto" }}>
          <RequestError error={submission.error} />
        </Box>
      )}
      {verification && !reviewBase ? (
        <Alert severity="info">An officer or manager role is required to open a review.</Alert>
      ) : (
        <Paper
          variant="outlined"
          sx={{
            width: "100%",
            maxWidth: 640,
            mx: "auto",
            p: { xs: 2.5, sm: 3.5 },
          }}
        >
          <Stack gap={2.5}>
            <Stack direction="row" spacing={1.5} alignItems="center">
              <Box
                aria-hidden="true"
                sx={{
                  width: 40,
                  height: 40,
                  borderRadius: "50%",
                  display: "grid",
                  placeItems: "center",
                  bgcolor: "var(--rd-fx-surface-subtle)",
                  color: "var(--rd-fx-brand-text)",
                  flexShrink: 0,
                }}
              >
                <Icon fontSize="small" />
              </Box>
              <Box>
                <Typography component="h2" variant="subtitle1" fontWeight={600}>
                  {verification ? "Open a case for verification" : "Find an agent"}
                </Typography>
                <Typography variant="body2" color="text.secondary">
                  {verification
                    ? "Enter a review reference (e.g. case-k9q3m) or an agent's mobile, 8-digit code, or PAN."
                    : "Enter a 10-digit mobile number, 8-digit agent code, or 10-character PAN."}
                </Typography>
              </Box>
            </Stack>

            <Stack
              ref={formRef}
              component="form"
              onSubmit={submit}
              autoComplete="off"
              noValidate
              direction={{ xs: "column", sm: "row" }}
              alignItems={{ sm: "start" }}
              gap={1.5}
            >
              <TextField
                data-testid="kyc-tools-lookup-input"
                name="lookup"
                label={verification ? "Review reference or agent ID" : "Mobile, agent code, or PAN"}
                type={verification ? "text" : "search"}
                size="small"
                required
                value={lookupValue}
                sx={{
                  width: "100%",
                  maxWidth: verification ? fieldWidth.search : fieldWidth.mobile,
                }}
                onChange={(event) => {
                  setLookupValue(event.target.value);
                  setLookupInvalid(false);
                  setLookupError(undefined);
                }}
                onBlur={() =>
                  setLookupInvalid(
                    !verification && !!lookupValue.trim() && !isAgentIdentifier(lookupValue),
                  )
                }
                error={lookupInvalid}
                helperText={
                  verification
                    ? lookupError
                    : lookupInvalid
                      ? agentIdentifierError
                      : agentIdentifierHint
                }
                inputProps={
                  verification
                    ? { maxLength: 64 }
                    : { pattern: agentIdentifierInputPattern, maxLength: 10 }
                }
              />
              <Button
                data-testid="kyc-tools-lookup-submit"
                type="submit"
                variant="contained"
                disabled={submission.busy}
                sx={{ alignSelf: "start", whiteSpace: "nowrap" }}
              >
                {verification ? "Open review" : "Search"}
              </Button>
            </Stack>
          </Stack>
        </Paper>
      )}
      {agent && (
        <Paper
          variant="outlined"
          sx={{
            width: "100%",
            maxWidth: 640,
            mx: "auto",
            p: { xs: 2, sm: 3 },
            overflowWrap: "anywhere",
          }}
        >
          <Stack gap={2}>
            <Typography component="h2" variant="h3">
              {agent.name}
            </Typography>
            <KeyValueList
              layout="grid"
              rows={[
                { label: "Agent code", value: agent.agentCode },
                { label: "Agent mobile", value: agent.mobile },
                { label: "Role", value: agent.role },
                {
                  label: "Status",
                  value: agent.status === "approved" ? "Approved" : statusLabel(agent.status),
                },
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
                    data-testid="kyc-tools-view-review"
                    component={Link}
                    key={review.reviewId}
                    to={`${reviewBase}/cases/${encodeURIComponent(review.reviewId)}`}
                  >
                    View KYC details ({formatDate(review.submittedAt)})
                  </Button>
                ))}
                <Button
                  data-testid="kyc-tools-search-report"
                  component={Link}
                  to={`${reviewBase}/report`}
                  state={{ agentMobile: agent.mobile }}
                >
                  Search KYC report
                </Button>
                {canEditProfile && (
                  <Button
                    data-testid="kyc-tools-edit-profile"
                    component={Link}
                    to="/agent-profile"
                    state={{ lookup: agent.mobile }}
                  >
                    Edit profile
                  </Button>
                )}
              </Stack>
            )}
          </Stack>
        </Paper>
      )}
    </Stack>
  );
}
