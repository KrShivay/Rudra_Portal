import { lazy, Suspense, useCallback, useEffect, useId, useState, type FormEvent } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import {
  DialogActions,
  DialogContent,
  DialogTitle,
  GlobalStyles,
  IconButton,
  TextField,
  Tooltip,
} from "@mui/material";
import SearchOutlined from "@mui/icons-material/SearchOutlined";
import { useGetTransactionQuery, type GetHomeApiResponse } from "@rd/api-client";
import { serviceLabelsFor, useLanguage } from "@rd/platform";
import {
  Box,
  Button,
  CommandPalette,
  Dialog,
  Skeleton,
  formatInr,
  useCommandShortcut,
  useFieldErrors,
  type CommandItem,
} from "@rd/ui";
import { shellMessages } from "./messages";
import { pages, type ShellService } from "./navigation";

// Reports mounts this same invoice from table rows and has no invoice URL.
const InvoiceDialog = lazy(async () => ({
  default: (await import("../../../packages/history/src/InvoiceDialog")).InvoiceDialog,
}));

type Transaction = GetHomeApiResponse["recentTransactions"][number];
type Invoice = Pick<Transaction, "id" | "service">;
const fullId = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

function FindTransaction({
  onClose,
  onFound,
}: {
  onClose: () => void;
  onFound: (invoice: Invoice) => void;
}) {
  const { language } = useLanguage();
  const msg = shellMessages[language];
  const titleId = useId();
  const [draft, setDraft] = useState("");
  const [submitted, setSubmitted] = useState("");
  const fields = useFieldErrors<"id">();
  const query = useGetTransactionQuery({ id: submitted }, { skip: !submitted });
  const match = query.currentData?.id === submitted ? query.currentData : undefined;
  useEffect(() => {
    if (match) onFound({ id: match.id, service: match.service });
  }, [match, onFound]);

  function submit(event: FormEvent) {
    event.preventDefault();
    const id = draft.trim().toLowerCase();
    if (!fields.validate(() => ({ id: fullId.test(id) ? undefined : msg.transactionIdRequired }))) {
      return;
    }
    if (id === submitted) void query.refetch();
    else setSubmitted(id);
  }

  const notFound = query.error && "status" in query.error && query.error.status === 404;
  let message = fields.helperFor("id") ?? "";
  if (query.isFetching) message = msg.lookingUpTransaction;
  else if (submitted && !match && (query.isError || query.isSuccess))
    message = notFound || query.isSuccess ? msg.transactionNotFound : msg.transactionLookupFailed;

  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="xs" aria-labelledby={titleId}>
      <Box ref={fields.formRef} component="form" onSubmit={submit} autoComplete="off" noValidate>
        <DialogTitle id={titleId}>Find transaction by ID</DialogTitle>
        <DialogContent>
          <TextField
            data-testid="shell-find-tx-field"
            name="id"
            autoFocus
            fullWidth
            margin="dense"
            label="Transaction ID"
            value={draft}
            onChange={(event) => {
              setDraft(event.target.value);
              fields.clearError("id");
              setSubmitted("");
            }}
            error={Boolean(message && !query.isFetching)}
            helperText={message || msg.transactionIdHint}
            FormHelperTextProps={
              {
                "aria-live": "polite",
                ...(message && !query.isFetching
                  ? { "data-testid": "shell-find-tx-input-error" }
                  : {}),
              } as object
            }
            inputProps={{ spellCheck: false, "data-testid": "shell-find-tx-input" }}
          />
        </DialogContent>
        <DialogActions>
          <Button onClick={onClose} data-testid="shell-find-tx-cancel">
            Cancel
          </Button>
          <Button
            type="submit"
            variant="contained"
            disabled={query.isFetching}
            data-testid="shell-find-tx-submit"
          >
            Find transaction
          </Button>
        </DialogActions>
      </Box>
    </Dialog>
  );
}

export type SearchView = "palette" | "find";

export function ShellSearch({
  services,
  recent = [],
  shortcutEnabled,
  view,
  setView,
}: {
  services: ShellService[];
  recent?: Transaction[];
  shortcutEnabled: boolean;
  view: SearchView | undefined;
  setView: (view: SearchView | undefined) => void;
}) {
  const { language } = useLanguage();
  const navigate = useNavigate();
  const location = useLocation();
  const invoice: Invoice | undefined =
    location.pathname === "/reports" ? location.state?.invoice : undefined;
  const shortcut = /Mac|iPhone|iPad/i.test(window.navigator.platform) ? "⌘K" : "Ctrl K";
  const open = useCallback(() => setView("palette"), [setView]);
  useCommandShortcut(open, shortcutEnabled && !view && !invoice);

  const showInvoice = useCallback(
    (transaction: Invoice) => {
      const params = new URLSearchParams(location.pathname === "/reports" ? location.search : "");
      params.set("service", transaction.service);
      setView(undefined);
      void navigate(
        { pathname: "/reports", search: params.toString() },
        { state: { invoice: transaction } },
      );
    },
    [location.pathname, location.search, navigate, setView],
  );

  const items: CommandItem[] = [
    ...services.map(({ name, path, code, availability }) => ({
      id: path,
      label:
        availability === "available"
          ? name
          : `${name} · ${availability === "not_enabled" ? "Not enabled for your account · Ask your distributor or support to enable it" : "Temporarily unavailable"}`,
      group: "Services",
      keywords: code === "credit" ? ["load wallet"] : [code],
      onSelect: () => {
        if (availability !== "not_enabled") void navigate(path);
      },
    })),
    ...pages.map(({ label, path }) => ({
      id: path,
      label,
      group: "Pages",
      keywords: path.startsWith("/profile/") ? ["Security"] : [],
      onSelect: () => void navigate(path),
    })),
    ...recent.slice(0, 5).map((transaction) => ({
      id: transaction.id,
      label: `${serviceLabelsFor(language)[transaction.service]} · ${formatInr(transaction.amount / 100)} · ${transaction.id}`,
      group: "Recent transactions",
      onSelect: () => showInvoice(transaction),
    })),
    {
      id: "find-transaction",
      label: "Find transaction by ID",
      keywords: ["invoice", "receipt"],
      onSelect: () => setView("find"),
    },
  ];

  return (
    <>
      <Tooltip title={`Search… ${shortcut}`}>
        <IconButton
          data-testid="shell-search-trigger"
          aria-label="Search"
          aria-haspopup="dialog"
          onClick={open}
          color="inherit"
        >
          <SearchOutlined fontSize="small" />
        </IconButton>
      </Tooltip>
      <GlobalStyles
        styles={Object.fromEntries(
          services
            .filter(({ availability }) => availability !== "available")
            .map(({ path }) => [
              `[role="option"][id$="-option-${encodeURIComponent(path)}"]`,
              { color: "var(--rd-text-muted)" },
            ]),
        )}
      />
      <CommandPalette items={items} open={view === "palette"} onClose={() => setView(undefined)} />
      {view === "find" && (
        <FindTransaction onClose={() => setView(undefined)} onFound={showInvoice} />
      )}
      {invoice && (
        <Suspense
          fallback={
            <Dialog open aria-label="Loading invoice">
              <DialogContent>
                <Skeleton sx={{ width: 220, height: 64 }} />
              </DialogContent>
            </Dialog>
          }
        >
          <InvoiceDialog
            id={invoice.id}
            service={invoice.service}
            onClose={() =>
              void navigate(
                { pathname: location.pathname, search: location.search },
                { replace: true, preventScrollReset: true },
              )
            }
          />
        </Suspense>
      )}
    </>
  );
}
