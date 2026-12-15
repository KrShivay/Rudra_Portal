import { useEffect, useState, type FormEvent } from "react";
import { Link as RouterLink, useSearchParams } from "react-router-dom";
import TextField from "@mui/material/TextField";
import {
  useCreateSupportTicketMutation,
  useListSupportTicketsQuery,
  type CreateSupportTicketApiResponse,
} from "@rd/api-client";
import { describeApiError, extractFieldErrors, useLanguage } from "@rd/platform";
import {
  Alert,
  Box,
  Button,
  CopyButton,
  EmptyState,
  ErrorState,
  formatDateTime,
  Link,
  PageHeader,
  Panel,
  Skeleton,
  Stack,
  StatusBadge,
  Typography,
  useFieldErrors,
  type StatusBadgeProps,
} from "@rd/ui";
import { shellMessages } from "../messages";
import { CursorPaginationBar } from "../../../../packages/history/src/CursorPaginationBar";
import { useSupportBrand } from "./brand";
import { supportFaq } from "./faq";
import { legalPages, supportPage } from "./links";

const ticketBadges = {
  open: { status: "info", label: "Open" },
  in_review: { status: "pending", label: "In review" },
  resolved: { status: "success", label: "Resolved" },
} satisfies Record<CreateSupportTicketApiResponse["status"], StatusBadgeProps>;

function ContactChannels() {
  const { support } = useSupportBrand();
  return (
    <Panel title="Contact support">
      <Stack component="dl" spacing={1} sx={{ m: 0, overflowWrap: "anywhere" }}>
        <Box>
          <Typography component="dt" variant="body2" fontWeight={700}>
            Phone
          </Typography>
          <Typography component="dd" variant="body2" sx={{ m: 0 }}>
            <Link href={`tel:${support.phone}`}>{support.phone}</Link>
          </Typography>
        </Box>
        <Box>
          <Typography component="dt" variant="body2" fontWeight={700}>
            Email
          </Typography>
          <Typography component="dd" variant="body2" sx={{ m: 0 }}>
            <Link href={`mailto:${support.email}`}>{support.email}</Link>
          </Typography>
        </Box>
        <Box>
          <Typography component="dt" variant="body2" fontWeight={700}>
            WhatsApp
          </Typography>
          <Typography component="dd" variant="body2" sx={{ m: 0 }}>
            {support.whatsApp ? (
              <Link href={`https://wa.me/${support.whatsApp.slice(1)}`}>{support.whatsApp}</Link>
            ) : (
              "Unavailable"
            )}
          </Typography>
        </Box>
        <Box>
          <Typography component="dt" variant="body2" fontWeight={700}>
            Support hours
          </Typography>
          <Typography component="dd" variant="body2" sx={{ m: 0 }}>
            {support.hours ?? "Contact support for hours"}
          </Typography>
        </Box>
      </Stack>
      <Link
        component={RouterLink}
        to={legalPages.grievance.path}
        variant="body2"
        sx={{ display: "inline-block", mt: 2 }}
      >
        Escalate an unresolved complaint
      </Link>
    </Panel>
  );
}

function Faq() {
  return (
    <Panel title="Frequently asked questions">
      <Stack spacing={1}>
        {supportFaq.map(({ service, entries }) => (
          <Box
            key={service}
            component="details"
            sx={{
              border: 1,
              borderColor: "divider",
              borderRadius: "var(--rd-fx-radius-control)",
              px: 1.5,
            }}
          >
            <Typography
              component="summary"
              variant="body2"
              sx={{ cursor: "pointer", py: 1.5, fontWeight: 700 }}
            >
              {service}
            </Typography>
            <Stack spacing={1.5} sx={{ pb: 1.5 }}>
              {entries.map(({ question, answer }) => (
                <Box key={question}>
                  <Typography component="h3" variant="body2" fontWeight={700}>
                    {question}
                  </Typography>
                  <Typography variant="body2" color="text.secondary">
                    {answer}
                  </Typography>
                </Box>
              ))}
            </Stack>
          </Box>
        ))}
      </Stack>
    </Panel>
  );
}

function ComplaintForm({ onCreated }: { onCreated: () => void }) {
  const { language } = useLanguage();
  const msg = shellMessages[language];
  const { formRef, errorFor, helperFor, validate, showErrors, clearError } = useFieldErrors<
    "subject" | "description"
  >();
  const [params] = useSearchParams();
  const reference = params.get("reference") ?? "";
  const service = params.get("service") ?? "";
  const validContext =
    /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,119}$/.test(reference) &&
    ["recharge", "bbps", "bc", "settlement", "aeps", "credit"].includes(service);
  const initialDescription = validContext ? `Service: ${service}. Reference: ${reference}.` : "";
  const [subject, setSubject] = useState("");
  const [description, setDescription] = useState(initialDescription);
  useEffect(() => {
    setDescription(initialDescription);
  }, [initialDescription]);
  const [createTicket, { isLoading, data, error, reset }] = useCreateSupportTicketMutation();
  const [serverError, setServerError] = useState<string>();

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (isLoading) return;
    reset();
    setServerError(undefined);
    const body = { subject: subject.trim(), description: description.trim() };
    const ok = validate(() => ({
      subject: body.subject.length < 3 ? msg.subjectRequired : undefined,
      description: body.description.length < 10 ? msg.descriptionRequired : undefined,
    }));
    if (!ok) return;
    const result = await createTicket({ body });
    if ("data" in result) {
      setSubject("");
      setDescription("");
      onCreated();
    } else if ("error" in result) {
      const mapped = extractFieldErrors(result.error);
      if (mapped) showErrors(mapped);
      else setServerError(describeApiError(result.error).message);
    }
  }

  return (
    <Panel title="Raise a complaint">
      <Stack
        ref={formRef}
        component="form"
        onSubmit={(event: FormEvent) => void submit(event)}
        autoComplete="off"
        noValidate
        spacing={2}
      >
        <TextField
          id="complaint-subject"
          name="subject"
          label="Subject"
          required
          autoComplete="off"
          value={subject}
          onChange={(event) => {
            setSubject(event.target.value);
            clearError("subject");
          }}
          inputProps={{ maxLength: 120 }}
          error={errorFor("subject")}
          helperText={helperFor("subject")}
          disabled={isLoading}
        />
        <TextField
          name="description"
          label="Description"
          required
          autoComplete="off"
          multiline
          minRows={3}
          value={description}
          onChange={(event) => {
            setDescription(event.target.value);
            clearError("description");
          }}
          inputProps={{ maxLength: 2000 }}
          error={errorFor("description")}
          helperText={helperFor(
            "description",
            "Include the transaction reference if available. Keep passwords, PINs, OTPs and sensitive personal details out of the complaint.",
          )}
          disabled={isLoading}
        />
        <Button
          type="submit"
          variant="contained"
          disabled={isLoading}
          sx={{ alignSelf: "flex-start" }}
        >
          {isLoading ? "Submitting…" : "Submit complaint"}
        </Button>
        {data && (
          <Alert severity="success" role="status" sx={{ overflowWrap: "anywhere" }}>
            Complaint submitted. Your reference is <strong>{data.reference}</strong>.
            <CopyButton text={data.reference} label="Copy complaint reference" />
          </Alert>
        )}
        {(serverError || (error && !extractFieldErrors(error))) && (
          <Alert severity="error">{serverError ?? describeApiError(error).message}</Alert>
        )}
      </Stack>
    </Panel>
  );
}

export function SupportPage() {
  const [page, setPage] = useState(1);
  const { currentData, isError, isFetching, refetch } = useListSupportTicketsQuery(
    { page },
    { refetchOnMountOrArgChange: true, refetchOnFocus: true },
  );
  const onCreated = () => {
    if (page === 1) void refetch();
    else setPage(1);
  };

  return (
    <Stack spacing={3}>
      <PageHeader title={supportPage.label} />
      <Box
        sx={{
          display: "grid",
          gridTemplateColumns: { xs: "1fr", md: "minmax(0, 3fr) minmax(0, 2fr)" },
          gap: 3,
        }}
      >
        <Stack spacing={3}>
          <ComplaintForm onCreated={onCreated} />
          <Panel title="My complaints">
            {isError ? (
              <ErrorState title="Complaints unavailable" onRetry={() => void refetch()} />
            ) : !currentData ? (
              <Box role="status" aria-label="Loading complaints">
                <Skeleton sx={{ height: 48 }} />
              </Box>
            ) : currentData.items.length ? (
              <Stack component="ul" spacing={1.5} sx={{ p: 0, m: 0, listStyle: "none" }}>
                {currentData.items.map((ticket) => (
                  <Box
                    component="li"
                    key={ticket.reference}
                    sx={{
                      overflowWrap: "anywhere",
                      pb: 1.5,
                      borderBottom: 1,
                      borderColor: "divider",
                    }}
                  >
                    <Stack
                      direction="row"
                      justifyContent="space-between"
                      alignItems="flex-start"
                      gap={1}
                    >
                      <Typography sx={{ minWidth: 0 }} variant="body2" fontWeight={700}>
                        {ticket.subject}
                      </Typography>
                      <StatusBadge {...ticketBadges[ticket.status]} />
                    </Stack>
                    <Typography variant="body2" color="text.secondary">
                      Reference {ticket.reference}
                      <CopyButton text={ticket.reference} label="Copy complaint reference" />
                    </Typography>
                    <Link component={RouterLink} to={legalPages.grievance.path} variant="body2">
                      Escalate an unresolved complaint
                    </Link>
                    {ticket.reply && (
                      <Box sx={{ mt: 0.5 }}>
                        <Typography variant="caption" fontWeight={700} component="div">
                          Reply from support
                        </Typography>
                        <Typography variant="body2" sx={{ whiteSpace: "pre-wrap" }}>
                          {ticket.reply}
                        </Typography>
                      </Box>
                    )}
                    <Typography
                      component="time"
                      dateTime={ticket.createdAt}
                      variant="caption"
                      color="text.secondary"
                      display="block"
                    >
                      Created {formatDateTime(ticket.createdAt)}
                    </Typography>
                    {ticket.updatedAt && ticket.updatedAt !== ticket.createdAt && (
                      <Typography
                        component="time"
                        dateTime={ticket.updatedAt}
                        variant="caption"
                        color="text.secondary"
                        display="block"
                      >
                        Updated {formatDateTime(ticket.updatedAt)}
                      </Typography>
                    )}
                  </Box>
                ))}
              </Stack>
            ) : (
              <EmptyState
                title="No complaints on this page"
                description="Use the complaint form to ask for help with a transaction."
                action={<Button href="#complaint-subject">Write a complaint</Button>}
              />
            )}
            {(page > 1 || currentData?.hasMore) && (
              <CursorPaginationBar
                label="Complaint pagination"
                page={page}
                limit={20}
                rows={currentData?.items.length ?? 0}
                hasNext={Boolean(currentData?.hasMore && !isFetching)}
                onNext={() => setPage(page + 1)}
                onPrevious={() => setPage(page - 1)}
              />
            )}
          </Panel>
        </Stack>
        <Stack spacing={3}>
          <ContactChannels />
          <Faq />
        </Stack>
      </Box>
    </Stack>
  );
}
