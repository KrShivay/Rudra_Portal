import { useState, type FormEvent } from "react";
import { Link as RouterLink, useSearchParams } from "react-router-dom";
import TextField from "@mui/material/TextField";
import {
  useAddSupportRemarkMutation,
  useCreateSupportTicketMutation,
  useGetSupportTicketQuery,
  api,
  useListSupportTicketsQuery,
  type LookupSupportTransactionApiResponse,
} from "@rd/api-client";
import {
  describeApiError,
  extractFieldErrors,
  serviceLabelsFor,
  useLanguage,
  useSession,
} from "@rd/platform";
import {
  Alert,
  Amount,
  Box,
  Button,
  CopyButton,
  EmptyState,
  formatDateTime,
  Link,
  KeyValueList,
  PageHeader,
  Panel,
  SearchSelect,
  Skeleton,
  Stack,
  StatusBadge,
  Typography,
  useFieldErrors,
} from "@rd/ui";
import { shellMessages, supportMessages } from "../messages";
import { CursorPaginationBar } from "../../../../packages/history/src/CursorPaginationBar";
import { useSupportBrand } from "./brand";
import { supportFaq } from "./faq";
import { legalPages, supportPage } from "./links";

const ticketBadges = { open: "info", in_review: "pending", resolved: "success" } as const;
const paymentServices = ["recharge", "bbps", "bc", "settlement", "aeps"] as const;
type Service = (typeof paymentServices)[number];

function ContactChannels() {
  const { support } = useSupportBrand();
  const { language } = useLanguage();
  const hours =
    typeof support.hours === "string"
      ? support.hours
      : language === "hi"
        ? (support.hours?.hi ?? support.hours?.en)
        : support.hours?.en;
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
            {hours ?? "Contact support for hours"}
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

function TransactionSummary({ transaction }: { transaction: LookupSupportTransactionApiResponse }) {
  const { language } = useLanguage();
  const msg = supportMessages[language];
  return (
    <Box data-testid="support-transaction-summary" sx={{ overflowWrap: "anywhere" }}>
      <Typography variant="subtitle2">{msg.transaction}</Typography>
      <KeyValueList
        rows={[
          { label: msg.service, value: serviceLabelsFor(language)[transaction.serviceCode] },
          { label: msg.transactionId, value: transaction.transactionRef },
          { label: msg.amount, value: <Amount value={transaction.amount / 100} /> },
          { label: msg.status, value: msg[transaction.status] },
          { label: msg.date, value: formatDateTime(transaction.createdAt) },
        ]}
      />
    </Box>
  );
}

function ComplaintForm({
  onCreated,
  services,
  initialService,
  initialRef,
  initialDescription,
}: {
  onCreated: () => void;
  services: Service[];
  initialService: Service | null;
  initialRef: string;
  initialDescription: string;
}) {
  const { language } = useLanguage();
  const msg = supportMessages[language];
  const labels = serviceLabelsFor(language);
  type Field = "subject" | "description" | "serviceCode" | "transactionRef";
  const { formRef, errorFor, helperFor, validate, showErrors, clearError } =
    useFieldErrors<Field>();
  const [serviceCode, setService] = useState(initialService);
  const [transactionRef, setRef] = useState(initialRef);
  const [subject, setSubject] = useState("");
  const [description, setDescription] = useState(initialDescription);
  const [lookup, { isFetching, data: found, reset: resetLookup }] =
    api.useLazyLookupSupportTransactionQuery();
  const [create, { isLoading, data, reset }] = useCreateSupportTicketMutation();
  const [serverError, setServerError] = useState<string>();
  const reference = transactionRef.trim();
  const summary =
    found && found.serviceCode === serviceCode && found.transactionRef === reference.toLowerCase()
      ? found
      : undefined;
  const busy = isLoading || isFetching;

  function handleError(error: unknown) {
    const fields = extractFieldErrors<Field>(error);
    if (fields) showErrors(fields);
    else setServerError(describeApiError(error).message);
  }

  async function find() {
    setServerError(undefined);
    const valid = validate(() => ({
      serviceCode: serviceCode ? undefined : msg.serviceRequired,
      transactionRef: reference ? undefined : msg.transactionRequired,
    }));
    if (!valid || !serviceCode) return;
    const result = await lookup({ serviceCode, transactionRef: reference });
    if (result.error) handleError(result.error);
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    reset();
    setServerError(undefined);
    const body = { subject: subject.trim(), description: description.trim() };
    const valid = validate(() => ({
      subject: body.subject.length < 3 ? shellMessages[language].subjectRequired : undefined,
      description:
        body.description.length < 10 ? shellMessages[language].descriptionRequired : undefined,
      transactionRef:
        serviceCode && !summary
          ? reference
            ? msg.lookupRequired
            : msg.transactionRequired
          : undefined,
    }));
    if (!valid) return;
    const result = await create({
      body: {
        ...body,
        ...(summary && {
          serviceCode: summary.serviceCode,
          transactionRef: summary.transactionRef,
        }),
      },
    });
    if (result.error) {
      handleError(result.error);
      return;
    }
    setSubject("");
    setDescription("");
    setService(null);
    setRef("");
    resetLookup();
    onCreated();
  }

  return (
    <Panel title={msg.raise}>
      <Stack
        ref={formRef}
        component="form"
        autoComplete="off"
        onSubmit={submit}
        noValidate
        spacing={1.5}
        data-testid="support-ticket-form"
      >
        <SearchSelect
          name="serviceCode"
          label={msg.service}
          value={serviceCode}
          options={services}
          getOptionKey={(code) => code}
          getOptionLabel={(code) => labels[code]}
          noOptionsText={msg.noServices}
          showOptionsBelowMinChars
          disabled={busy}
          onChange={(code) => {
            setService(code);
            if (!code) setRef("");
            resetLookup();
            clearError("serviceCode");
            clearError("transactionRef");
          }}
          error={errorFor("serviceCode")}
          helperText={helperFor("serviceCode", msg.chooseService)}
          testId="support-service-select"
        />
        {serviceCode && (
          <>
            <TextField
              data-testid="support-transaction-id-field"
              name="transactionRef"
              label={msg.transactionId}
              value={transactionRef}
              disabled={busy}
              onChange={(event) => {
                setRef(event.target.value);
                resetLookup();
                clearError("transactionRef");
              }}
              inputProps={{ maxLength: 120, "data-testid": "support-transaction-id-input" }}
              error={errorFor("transactionRef")}
              helperText={helperFor("transactionRef")}
            />
            <Button
              size="small"
              variant="outlined"
              disabled={busy}
              onClick={() => void find()}
              sx={{ alignSelf: "flex-start" }}
              data-testid="support-transaction-lookup"
            >
              {isFetching ? msg.lookingUp : msg.lookup}
            </Button>
            {summary && <TransactionSummary transaction={summary} />}
          </>
        )}
        <TextField
          data-testid="support-subject-field"
          id="complaint-subject"
          name="subject"
          label={msg.subject}
          required
          value={subject}
          onChange={(event) => {
            setSubject(event.target.value);
            clearError("subject");
          }}
          inputProps={{ maxLength: 120, "data-testid": "support-subject-input" }}
          error={errorFor("subject")}
          helperText={helperFor("subject")}
        />
        <TextField
          data-testid="support-description-field"
          name="description"
          label={msg.description}
          required
          multiline
          minRows={3}
          value={description}
          onChange={(event) => {
            setDescription(event.target.value);
            clearError("description");
          }}
          inputProps={{ maxLength: 2000, "data-testid": "support-description-input" }}
          error={errorFor("description")}
          helperText={helperFor("description")}
        />
        <Button
          type="submit"
          variant="contained"
          disabled={busy}
          sx={{ alignSelf: "flex-start" }}
          data-testid="support-ticket-submit"
        >
          {isLoading ? msg.submitting : msg.submit}
        </Button>
        {data && (
          <Alert
            severity="success"
            role="status"
            sx={{ overflowWrap: "anywhere" }}
            data-testid="support-ticket-created"
          >
            {msg.submitted} <strong>{data.reference}</strong>.
            <CopyButton
              text={data.reference}
              label={msg.copyReference}
              testId="support-copy-reference"
            />
          </Alert>
        )}
        {serverError && (
          <Alert severity="error" data-testid="support-ticket-error">
            {serverError}
          </Alert>
        )}
      </Stack>
    </Panel>
  );
}

function TicketDetail({ id }: { id: string }) {
  const { language } = useLanguage();
  const msg = supportMessages[language];
  const query = useGetSupportTicketQuery(
    { id },
    { refetchOnMountOrArgChange: true, refetchOnFocus: true },
  );
  const [add, { data, isLoading }] = useAddSupportRemarkMutation();
  const { formRef, errorFor, helperFor, validate, showErrors, clearError } =
    useFieldErrors<"text">();
  const [text, setText] = useState("");
  const [error, setError] = useState<string>();
  const ticket = query.currentData;
  if (query.isError)
    return (
      <Alert
        severity="error"
        data-testid="support-detail-error"
        action={
          <Button onClick={() => void query.refetch()} data-testid="support-detail-retry">
            {shellMessages[language].errorRetry}
          </Button>
        }
      >
        {msg.unavailable}
      </Alert>
    );
  if (!ticket)
    return (
      <Box data-testid="support-detail-loading">
        <Skeleton sx={{ height: 48 }} />
      </Box>
    );

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError(undefined);
    const value = text.trim();
    if (!validate(() => ({ text: value.length < 2 ? msg.remarkLength : undefined }))) return;
    const result = await add({ id, body: { text: value } });
    if (result.error) {
      const fields = extractFieldErrors<"text">(result.error);
      if (fields) showErrors(fields);
      else setError(describeApiError(result.error).message);
    } else setText("");
    void query.refetch();
  }

  // Keep the submitted remark visible during the refetch, then use the latest read.
  const remarks =
    data && data.remarks.length > ticket.remarks.length ? data.remarks : ticket.remarks;
  return (
    <Stack spacing={1.5} data-testid="support-ticket-detail">
      <Typography variant="body2" sx={{ whiteSpace: "pre-wrap" }}>
        {ticket.description}
      </Typography>
      {ticket.transaction && <TransactionSummary transaction={ticket.transaction} />}
      <Typography variant="subtitle2">{msg.remarks}</Typography>
      <Stack spacing={1} data-testid="support-remarks-thread">
        {!remarks.length && (
          <Typography variant="body2" color="text.secondary">
            {msg.noRemarks}
          </Typography>
        )}
        {remarks.map((remark) => (
          <Box key={remark.id} data-testid={`support-remark-${remark.id}`}>
            <Typography variant="caption" fontWeight={700}>
              {remark.authorKind === "agent" ? msg.agent : (remark.staffName ?? msg.staff)}
              {" · "}
              {formatDateTime(remark.createdAt)}
            </Typography>
            <Typography variant="body2" sx={{ whiteSpace: "pre-wrap" }}>
              {remark.text}
            </Typography>
          </Box>
        ))}
      </Stack>
      {ticket.status !== "resolved" && (
        <Stack
          ref={formRef}
          component="form"
          autoComplete="off"
          onSubmit={submit}
          noValidate
          spacing={1}
          data-testid="support-remark-form"
        >
          <TextField
            data-testid="support-remark-field"
            name="text"
            label={msg.remark}
            value={text}
            onChange={(event) => {
              setText(event.target.value);
              clearError("text");
            }}
            multiline
            minRows={2}
            inputProps={{ maxLength: 2000, "data-testid": "support-remark-input" }}
            error={errorFor("text")}
            helperText={helperFor("text")}
          />
          <Button
            type="submit"
            disabled={isLoading}
            sx={{ alignSelf: "flex-start" }}
            data-testid="support-remark-submit"
          >
            {msg.addRemark}
          </Button>
        </Stack>
      )}
      {error && (
        <Alert severity="error" data-testid="support-remark-error">
          {error}
        </Alert>
      )}
    </Stack>
  );
}

export function SupportPage() {
  const { language } = useLanguage();
  const msg = supportMessages[language];
  const labels = serviceLabelsFor(language);
  const session = useSession();
  const [params] = useSearchParams();
  const reference = params.get("reference") ?? "";
  const service = params.get("service") ?? "";
  const entitlements = session.status === "active" ? session.agent.entitlements : [];
  const services = paymentServices.filter((code) =>
    // A switched-off service stays: the agent may need help with an earlier payment.
    entitlements.some(({ serviceCode }) => serviceCode === code),
  );
  const hasReference = /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,119}$/.test(reference);
  const initialService = hasReference ? (services.find((code) => code === service) ?? null) : null;
  const generalContext =
    !initialService && hasReference && (Object.hasOwn(labels, service) || service === "credit");
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<string>();
  const { currentData, isError, isFetching, refetch } = useListSupportTicketsQuery(
    { page },
    { refetchOnMountOrArgChange: true, refetchOnFocus: true },
  );
  const onCreated = () => {
    if (page === 1) void refetch();
    else setPage(1);
  };

  return (
    <Stack spacing={3} data-testid="support-page">
      <PageHeader title={supportPage.label} />
      <Box
        sx={{
          display: "grid",
          gridTemplateColumns: { xs: "1fr", md: "minmax(0, 3fr) minmax(0, 2fr)" },
          gap: 3,
        }}
      >
        <Stack spacing={3}>
          <ComplaintForm
            key={JSON.stringify([service, reference, initialService])}
            onCreated={onCreated}
            services={services}
            initialService={initialService}
            initialRef={initialService ? reference : ""}
            initialDescription={
              generalContext ? `Service: ${service}. Reference: ${reference}.` : ""
            }
          />
          <Panel title={msg.myComplaints}>
            {isError ? (
              <Alert
                severity="error"
                data-testid="support-tickets-error"
                action={
                  <Button onClick={() => void refetch()} data-testid="support-tickets-retry">
                    {shellMessages[language].errorRetry}
                  </Button>
                }
              >
                {msg.unavailable}
              </Alert>
            ) : !currentData ? (
              <Box role="status" aria-label={msg.loading} data-testid="support-tickets-loading">
                <Skeleton sx={{ height: 48 }} />
              </Box>
            ) : currentData.items.length ? (
              <Stack
                component="ul"
                spacing={1.5}
                sx={{ p: 0, m: 0, listStyle: "none" }}
                data-testid="support-ticket-list"
              >
                {currentData.items.map((ticket) => (
                  <Box
                    component="li"
                    key={ticket.reference}
                    data-testid={`support-ticket-row-${ticket.reference}`}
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
                      <StatusBadge
                        status={ticketBadges[ticket.status]}
                        label={msg[ticket.status]}
                      />
                    </Stack>
                    {ticket.serviceCode && (
                      <Typography variant="body2">
                        {labels[ticket.serviceCode]} · {ticket.transactionRef}
                      </Typography>
                    )}
                    <Typography variant="body2" color="text.secondary">
                      {msg.reference} {ticket.reference}
                      <CopyButton
                        text={ticket.reference}
                        label={msg.copyReference}
                        testId="support-copy-reference"
                      />
                    </Typography>
                    <Typography
                      component="time"
                      dateTime={ticket.createdAt}
                      variant="caption"
                      color="text.secondary"
                      display="block"
                    >
                      {msg.created} {formatDateTime(ticket.createdAt)}
                    </Typography>
                    {ticket.updatedAt !== ticket.createdAt && (
                      <Typography
                        component="time"
                        dateTime={ticket.updatedAt}
                        variant="caption"
                        color="text.secondary"
                        display="block"
                      >
                        {msg.updated} {formatDateTime(ticket.updatedAt)}
                      </Typography>
                    )}
                    <Stack direction="row" alignItems="center" flexWrap="wrap" gap={1}>
                      <Button
                        size="small"
                        aria-expanded={selected === ticket.reference}
                        onClick={() =>
                          setSelected(selected === ticket.reference ? undefined : ticket.reference)
                        }
                        data-testid={`support-ticket-view-${ticket.reference}`}
                      >
                        {selected === ticket.reference ? msg.hide : msg.view}
                      </Button>
                      <Link
                        component={RouterLink}
                        to={legalPages.grievance.path}
                        variant="body2"
                        data-testid="support-ticket-escalate"
                      >
                        {msg.escalate}
                      </Link>
                    </Stack>
                    {selected === ticket.reference && <TicketDetail id={ticket.reference} />}
                  </Box>
                ))}
              </Stack>
            ) : (
              <Box data-testid="support-tickets-empty">
                <EmptyState
                  testId="support-tickets-empty-state"
                  title={msg.empty}
                  description={msg.emptyHelp}
                  action={
                    <Button href="#complaint-subject" data-testid="support-write-ticket">
                      {msg.write}
                    </Button>
                  }
                />
              </Box>
            )}
            {(page > 1 || currentData?.hasMore) && (
              <CursorPaginationBar
                label={msg.pagination}
                page={page}
                limit={20}
                rows={currentData?.items.length ?? 0}
                hasNext={Boolean(currentData?.hasMore && !isFetching)}
                onNext={() => {
                  setSelected(undefined);
                  setPage(page + 1);
                }}
                onPrevious={() => {
                  setSelected(undefined);
                  setPage(page - 1);
                }}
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
