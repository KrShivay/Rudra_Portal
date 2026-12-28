import { useEffect, useRef, useState } from "react";
import { MenuItem } from "@mui/material";
import { useNavigate } from "react-router-dom";
import {
  useCreatePgSessionMutation,
  useLookupPgBinMutation,
  useQuotePgMutation,
  type CreatePgSessionApiArg,
  type GetPgConfigApiResponse,
  type QuotePgApiResponse,
} from "@rd/api-client";
import {
  describeApiError,
  extractFieldErrors,
  isUnresolvedMoneyError,
  useLeaveGuard,
} from "@rd/platform";
import {
  Box,
  Button,
  KeyValueList,
  Panel,
  QuickAmounts,
  SearchSelect,
  Stack,
  TpinDialog,
  Typography,
} from "@rd/ui";
import { CustomerOtp } from "./CustomerOtp";
import { amountError, PgField, PgProblem, usePgForm, usePgMessages } from "./PgForm";
import {
  accountLabel,
  hostedUrl,
  localPgReturn,
  methodLabel,
  money,
  parsePaise,
  validBin,
  validMobile,
  type Account,
} from "./pg";

type PaymentFields =
  "customerMobile" | "method" | "category" | "amount" | "bin" | "last4" | "expectedFee";
type SubmitBody<T> = T extends { tpin: string } ? Omit<T, "tpin"> : never;
type Session = SubmitBody<CreatePgSessionApiArg["body"]>;
type Intent = Pick<
  Extract<Session, { mode: "settle_now" }>,
  "accountId" | "amount" | "category" | "bin" | "last4" | "expectedFee"
>;
const formFields = {
  customerMobile: "customerMobile",
  method: "method",
  category: "category",
  amount: "amount",
  bin: "bin",
  last4: "last4",
  expectedFee: "expectedFee",
  "intent.category": "category",
  "intent.amount": "amount",
  "intent.bin": "bin",
  "intent.last4": "last4",
  "intent.expectedFee": "expectedFee",
} as const;

function limitSuggestions(value: number, range: { minAmount: number; maxAmount: number }) {
  const { minAmount, maxAmount } = range;
  const below = value < minAmount;
  const limit = below ? minAmount : maxAmount;
  const step = 10_000; // ₹100, in paise
  const first = below ? Math.ceil(limit / step) * step : Math.floor(limit / step) * step;
  return [
    ...new Set([limit, ...Array.from({ length: 5 }, (_, i) => first + (below ? i : -i) * step)]),
  ]
    .filter((amount) => amount >= minAmount && amount <= maxAmount)
    .slice(0, 5)
    .sort((a, b) => b - a);
}

export function Collect({
  config,
  customer,
  onBack,
}: {
  config: GetPgConfigApiResponse;
  customer?: { id: string; account: Account };
  onBack?: () => void;
}) {
  const msg = usePgMessages();
  const form = usePgForm<PaymentFields>();
  const navigate = useNavigate();
  const [mobile, setMobile] = useState("");
  const [method, setMethod] = useState<"card" | "net_banking">("card");
  const [bin, setBin] = useState("");
  const [last4, setLast4] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [amount, setAmount] = useState("");
  const [quote, setQuote] = useState<QuotePgApiResponse>();
  const [otpRef, setOtpRef] = useState<string>();
  const [tpinOpen, setTpinOpen] = useState(false);
  const [pinError, setPinError] = useState<string>();
  const [unresolved, setUnresolved] = useState(false);
  const [target, setTarget] = useState<{ url: string; external: boolean }>();
  const attempt = useRef<{ key: string; signature: string }>();
  const submitting = useRef(false);
  const [lookup, looking] = useLookupPgBinMutation();
  const [getQuote, quoting] = useQuotePgMutation();
  const [create, creating] = useCreatePgSessionMutation();
  const busy = looking.isLoading || quoting.isLoading || creating.isLoading;
  const category = config.categories.find(({ id }) => id === categoryId);
  const typedAmount = parsePaise(amount);
  const outsideLimits =
    !!customer &&
    !!category &&
    typedAmount !== undefined &&
    (typedAmount < category.minAmount || typedAmount > category.maxAmount);
  const suggestions = outsideLimits ? limitSuggestions(typedAmount, category) : undefined;

  const guard = useLeaveGuard(
    !target &&
      Boolean(
        customer ||
        busy ||
        mobile ||
        bin ||
        last4 ||
        categoryId ||
        amount ||
        method === "net_banking",
      ),
    {
      title: msg.leaveTitle,
      message: unresolved ? msg.unresolved : msg.leaveMessage,
      stayLabel: msg.stay,
      leaveLabel: msg.leave,
      blockSearch: true,
    },
  );

  useEffect(() => {
    if (!target) return;
    if (target.external) window.location.assign(target.url);
    else navigate(target.url, { replace: true });
  }, [target, navigate]);

  async function review() {
    const value = parsePaise(amount);
    if (
      !form.validate(() => ({
        customerMobile: customer || validMobile(mobile) ? undefined : msg.mobileInvalid,
        bin: method !== "card" || validBin(bin) ? undefined : msg.binRequired,
        last4: method !== "card" || /^\d{4}$/.test(last4) ? undefined : msg.last4Required,
        category: category ? undefined : msg.categoryRequired,
        amount: amountError(amount, category ?? config, msg),
      })) ||
      !category ||
      value === undefined
    )
      return;

    const base = { amount: value, category: category.id };
    try {
      if (method === "card") await lookup({ body: { bin } }).unwrap();
      setQuote(
        await getQuote({
          body: method === "card" ? { ...base, method, bin, last4 } : { ...base, method },
        }).unwrap(),
      );
    } catch (error) {
      form.fail(error, formFields);
    } finally {
      looking.reset();
      quoting.reset();
    }
  }

  function edit() {
    setQuote(undefined);
    setOtpRef(undefined);
    setPinError(undefined);
  }

  const base = quote &&
    category && { amount: quote.amount, category: category.id, expectedFee: quote.fee };
  const intent: Intent | undefined = base &&
    customer && { ...base, accountId: customer.account.id, bin, last4 };

  async function submit(tpin: string) {
    if (!base || submitting.current) return;
    const body: Session | undefined = customer
      ? intent && otpRef
        ? { ...intent, mode: "settle_now", method: "card", customerId: customer.id, otpRef }
        : undefined
      : method === "card"
        ? {
            ...base,
            mode: "settle_later",
            accountId: null,
            customerMobile: mobile,
            method,
            bin,
            last4,
          }
        : { ...base, mode: "settle_later", accountId: null, customerMobile: mobile, method };
    if (!body) return;

    const signature = JSON.stringify(body);
    if (attempt.current?.signature !== signature)
      attempt.current = { signature, key: crypto.randomUUID() };
    submitting.current = true;
    setPinError(undefined);
    try {
      const result = await create({
        body: { ...body, tpin },
        "idempotency-key": attempt.current.key,
      }).unwrap();
      setTpinOpen(false);
      setUnresolved(false);
      const returnUrl = `/pg/return?id=${encodeURIComponent(result.id)}`;
      if (result.redirectUrl) {
        try {
          const url = hostedUrl(result.redirectUrl);
          const local = localPgReturn(url);
          setTarget({ url: local ?? url, external: !local });
        } catch {
          setTarget({ url: returnUrl, external: false });
        }
      } else setTarget({ url: returnUrl, external: false });
    } catch (error) {
      const fields = extractFieldErrors(error);
      const code = (error as { data?: { code?: string } }).data?.code;
      if (fields?.tpin || code === "TPIN_INVALID") {
        setPinError(fields?.tpin ?? describeApiError(error).message);
        return;
      }
      setTpinOpen(false);
      if (unresolved || isUnresolvedMoneyError(error) || code === "REQUEST_IN_PROGRESS") {
        setUnresolved(true);
        form.setProblem({ message: msg.unresolved, pending: true });
      } else {
        if (fields && !fields.accountId && !fields.customerId && !fields.otpRef) edit();
        if (fields?.otpRef || code === "PG_OTP_REQUIRED" || code === "PG_OTP_EXPIRED")
          setOtpRef(undefined);
        form.fail(error, formFields);
      }
    } finally {
      submitting.current = false;
      creating.reset();
    }
  }

  return (
    <Panel title={msg.paymentDetails} testId="pg-collect-panel">
      <Stack spacing={2} data-testid={quote ? "pg-collect-quote" : undefined}>
        {!quote ? (
          <Stack
            component="form"
            data-testid="pg-collect-form"
            noValidate
            autoComplete="off"
            ref={form.formRef}
            spacing={2}
            onSubmit={(event) => {
              event.preventDefault();
              if (!busy && !outsideLimits) void review();
            }}
          >
            {customer ? (
              <Typography>{accountLabel(customer.account)}</Typography>
            ) : (
              <Box
                sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr" }, gap: 2 }}
              >
                <PgField
                  name="customerMobile"
                  label={msg.payerMobile}
                  value={mobile}
                  disabled={busy}
                  inputProps={{
                    inputMode: "tel",
                    maxLength: 10,
                    "data-testid": "pg-collect-mobile",
                  }}
                  feedback={form.helperFor("customerMobile")}
                  onChange={(event) => {
                    setMobile(event.target.value);
                    form.clearError("customerMobile");
                  }}
                />
                <PgField
                  select
                  data-testid="pg-collect-method-field"
                  testId="pg-collect-method"
                  name="method"
                  label={msg.method}
                  value={method}
                  disabled={busy}
                  feedback={form.helperFor("method")}
                  onChange={(event) => {
                    setMethod(event.target.value === "card" ? "card" : "net_banking");
                    setBin("");
                    setLast4("");
                    form.clearAll();
                  }}
                >
                  <MenuItem value="card" data-testid="pg-collect-method-card">
                    {msg.card}
                  </MenuItem>
                  <MenuItem value="net_banking" data-testid="pg-collect-method-net-banking">
                    {msg.netBanking}
                  </MenuItem>
                </PgField>
              </Box>
            )}
            {method === "card" && (
              <Box
                sx={{ display: "grid", gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr" }, gap: 2 }}
              >
                <PgField
                  name="bin"
                  FormHelperTextProps={{
                    ...{ "data-testid": "pg-collect-bin-error" },
                    "aria-live": undefined,
                  }}
                  label={msg.bin}
                  value={bin}
                  disabled={busy}
                  feedback={form.helperFor("bin")}
                  inputProps={{
                    inputMode: "numeric",
                    maxLength: 6,
                    "data-testid": "pg-collect-bin",
                  }}
                  onChange={(event) => {
                    setBin(event.target.value.replace(/\D/g, ""));
                    form.clearError("bin");
                  }}
                />
                <PgField
                  name="last4"
                  label={msg.last4}
                  value={last4}
                  disabled={busy}
                  feedback={form.helperFor("last4")}
                  inputProps={{
                    inputMode: "numeric",
                    maxLength: 4,
                    "data-testid": "pg-collect-last-four",
                  }}
                  onChange={(event) => {
                    setLast4(event.target.value.replace(/\D/g, ""));
                    form.clearError("last4");
                  }}
                />
              </Box>
            )}
            <SearchSelect
              key={msg.category}
              name="category"
              testId="pg-collect-category"
              label={msg.category}
              value={category ?? null}
              options={config.categories}
              getOptionKey={(item) => item.id}
              getOptionLabel={(item) => msg.categories[item.id] ?? item.id}
              renderOption={(item) => ({
                primary: (
                  <span data-testid={`pg-collect-category-${item.id.toLowerCase()}`}>
                    {msg.categories[item.id] ?? item.id}
                  </span>
                ),
              })}
              noOptionsText={msg.noCategories}
              disabled={busy}
              error={form.errorFor("category")}
              helperText={form.helperFor(
                "category",
                category
                  ? `${money(category.minAmount)} – ${money(category.maxAmount)}`
                  : undefined,
              )}
              onChange={(item) => {
                setCategoryId(item?.id ?? "");
                form.clearError("category");
              }}
            />
            <PgField
              name="amount"
              FormHelperTextProps={{
                ...{ "data-testid": "pg-collect-amount-error" },
                "aria-live": undefined,
              }}
              label={msg.amount}
              value={amount}
              disabled={busy}
              inputProps={{ inputMode: "decimal", "data-testid": "pg-collect-amount" }}
              feedback={
                form.helperFor("amount") ??
                form.helperFor("expectedFee") ??
                (outsideLimits ? amountError(amount, category, msg) : undefined)
              }
              onChange={(event) => {
                setAmount(event.target.value);
                form.clearError("amount");
                form.clearError("expectedFee");
              }}
            />
            {category && (
              <QuickAmounts
                amounts={suggestions ?? category.suggestedAmounts}
                value={typedAmount}
                max={category.maxAmount}
                disabled={busy}
                testId={suggestions ? "pg-collect-limit-amounts" : "pg-collect-quick-amounts"}
                onChange={(value) => {
                  setAmount(String(value / 100));
                  form.clearError("amount");
                  form.clearError("expectedFee");
                }}
              />
            )}
            <Stack direction="row" gap={1}>
              {onBack && (
                <Button onClick={onBack} disabled={busy} testId="pg-collect-back">
                  {msg.back}
                </Button>
              )}
              <Button
                type="submit"
                variant="contained"
                disabled={busy || outsideLimits}
                testId="pg-collect-review"
              >
                {msg.review}
              </Button>
            </Stack>
          </Stack>
        ) : (
          <>
            <KeyValueList
              rows={[
                { label: msg.method, value: methodLabel(quote, msg) },
                { label: msg.category, value: category && msg.categories[category.id] },
                { label: msg.amount, value: money(quote.amount) },
                { label: msg.fee, value: money(quote.fee) },
                {
                  label: customer ? msg.net : msg.walletCredit,
                  value: money(quote.settlementAmount),
                },
              ]}
            />
            {customer && intent && !otpRef ? (
              <CustomerOtp
                customerId={customer.id}
                body={{ purpose: "payment", intent }}
                onVerified={(result) => setOtpRef(result.otpRef)}
                onFailure={(error) => {
                  const fields = extractFieldErrors(error);
                  if (!fields || !Object.keys(fields).some((key) => key in formFields))
                    return false;
                  edit();
                  form.fail(error, formFields);
                  return true;
                }}
              />
            ) : (
              <Button
                variant="contained"
                testId="pg-collect-checkout"
                disabled={busy || !!target}
                onClick={() => {
                  setPinError(undefined);
                  setTpinOpen(true);
                }}
              >
                {unresolved ? msg.retry : msg.checkout}
              </Button>
            )}
            {!unresolved && (
              <Button testId="pg-collect-edit" disabled={busy || !!target} onClick={edit}>
                {msg.edit}
              </Button>
            )}
          </>
        )}
        {tpinOpen && (
          <TpinDialog
            testId="pg-collect-tpin"
            open
            busy={creating.isLoading}
            title={msg.tpin}
            error={pinError}
            onCancel={() => setTpinOpen(false)}
            onSubmit={(tpin) => void submit(tpin)}
          />
        )}
        <PgProblem problem={form.problem} onClose={() => form.setProblem(undefined)} />
        {guard}
      </Stack>
    </Panel>
  );
}
