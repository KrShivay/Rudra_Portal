import { useNavigate } from "react-router-dom";
import { useEffect, useState } from "react";
import {
  useGetPgCustomerKycQuery,
  useListPgCustomerAccountsQuery,
  useLookupPgCustomerMutation,
  useStartPgCustomerKycMutation,
  useUpdatePgCustomerProfileMutation,
  type GetPgConfigApiResponse,
  type LookupPgCustomerApiResponse,
} from "@rd/api-client";
import { useLeaveGuard } from "@rd/platform";
import { Button, Panel, SearchSelect, Stack, Typography, useToast } from "@rd/ui";
import { Accounts } from "./Accounts";
import { Collect } from "./Collect";
import { CustomerOtp } from "./CustomerOtp";
import { PgField, PgLoad, PgProblem, usePgForm, usePgMessages } from "./PgForm";
import { accountLabel, hostedUrl, localPgReturn, validMobile, type Account } from "./pg";

export function ResumeCustomer({
  customerId,
  config,
}: {
  customerId: string;
  config: GetPgConfigApiResponse;
}) {
  const query = useGetPgCustomerKycQuery({ customerId }, { refetchOnMountOrArgChange: true });
  if (query.isError) return <PgLoad retry={() => void query.refetch()} />;
  if (!query.currentData || query.isFetching) return <PgLoad />;
  return <SettleNow config={config} returnedCustomer={query.currentData} />;
}

export function SettleNow({
  config,
  returnedCustomer,
}: {
  config: GetPgConfigApiResponse;
  returnedCustomer?: LookupPgCustomerApiResponse;
}) {
  const msg = usePgMessages();
  const navigate = useNavigate();
  const { notify } = useToast();
  const form = usePgForm<"mobile" | "email" | "accountId">();
  const [mobile, setMobile] = useState("");
  const [email, setEmail] = useState("");
  const [customer, setCustomer] = useState(returnedCustomer);
  const [account, setAccount] = useState<Account | null>(null);
  const [stage, setStage] = useState<"account" | "add" | "payment">("account");
  const [hosted, setHosted] = useState<string>();
  const [addUnresolved, setAddUnresolved] = useState(false);
  const [lookup, looking] = useLookupPgCustomerMutation();
  const [start, starting] = useStartPgCustomerKycMutation();
  const [update, updating] = useUpdatePgCustomerProfileMutation();
  const hasProfile = Boolean(
    customer?.status === "verified" && customer.digiLockerVerified && customer.email,
  );
  const customerId = customer?.id ?? "";
  const accounts = useListPgCustomerAccountsQuery(
    { customerId },
    {
      skip: !hasProfile,
      refetchOnMountOrArgChange: true,
    },
  );
  const payment = stage === "payment" && customer && account;
  const busy = looking.isLoading || starting.isLoading || updating.isLoading;
  const guard = useLeaveGuard(!hosted && !payment && Boolean(mobile || customer || busy), {
    title: msg.leaveTitle,
    message: addUnresolved ? msg.unresolved : msg.leaveMessage,
    stayLabel: msg.stay,
    leaveLabel: msg.leave,
    blockSearch: true,
  });
  const available = accounts.currentData?.items.filter(({ status }) => status === "active") ?? [];

  useEffect(() => {
    if (!hosted) return;
    const local = localPgReturn(hosted);
    if (local) navigate(local, { replace: true });
    else window.location.assign(hosted);
  }, [hosted, navigate]);

  async function findCustomer() {
    if (!form.validate(() => ({ mobile: validMobile(mobile) ? undefined : msg.mobileInvalid })))
      return;
    try {
      setCustomer(await lookup({ body: { mobile } }).unwrap());
    } catch (error) {
      form.fail(error, { mobile: "mobile" });
    } finally {
      looking.reset();
    }
  }

  async function startKyc() {
    try {
      const result = await start({ customerId }).unwrap();
      try {
        setHosted(hostedUrl(result.redirectUrl));
      } catch {
        form.setProblem({ message: msg.invalidRedirect });
      }
    } catch (error) {
      form.fail(error);
    } finally {
      starting.reset();
    }
  }

  async function saveEmail() {
    const value = email.trim();
    if (
      !form.validate(() => ({
        email:
          /^[^\s@]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/.test(value) &&
          value.length <= 254 &&
          /^[\x21-\x7E]+$/.test(value)
            ? undefined
            : msg.emailInvalid,
      }))
    )
      return;
    try {
      const result = await update({ customerId, body: { email: value } }).unwrap();
      setCustomer(result);
      notify({ message: result.message });
    } catch (error) {
      form.fail(error, { email: "email" });
    } finally {
      updating.reset();
    }
  }

  if (payment)
    return (
      <Collect
        config={config}
        customer={{ id: customer.id, mobile: customer.mobile, account }}
        onBack={() => setStage("account")}
      />
    );

  return (
    <Stack spacing={2}>
      {!customer ? (
        <Panel testId="pg-customer-lookup" title={msg.settleNow}>
          <Stack
            data-testid="pg-customer-form"
            component="form"
            noValidate
            autoComplete="off"
            ref={form.formRef}
            spacing={2}
            onSubmit={(event) => {
              event.preventDefault();
              if (!busy) void findCustomer();
            }}
          >
            <PgField
              name="mobile"
              label={msg.customerMobile}
              value={mobile}
              inputProps={{ "data-testid": "pg-customer-mobile", inputMode: "tel", maxLength: 10 }}
              disabled={busy}
              feedback={form.helperFor("mobile")}
              onChange={(event) => {
                setMobile(event.target.value);
                form.clearError("mobile");
              }}
            />
            <Button testId="pg-customer-find" variant="contained" type="submit" disabled={busy}>
              {msg.lookupCustomer}
            </Button>
          </Stack>
        </Panel>
      ) : (
        <>
          <Stack
            direction="row"
            alignItems="center"
            justifyContent="space-between"
            gap={1}
            flexWrap="wrap"
          >
            <Typography>
              {customer.name ? `${customer.name} · ` : ""}
              {customer.mobile}
            </Typography>
            {stage === "account" && customer.status === "verified" && (
              <Button
                testId="pg-customer-change"
                disabled={busy}
                onClick={() => {
                  setCustomer(undefined);
                  setAccount(null);
                  setMobile("");
                  setEmail("");
                  form.clearAll();
                }}
              >
                {msg.changeCustomer}
              </Button>
            )}
          </Stack>
          {customer.status === "otp_required" ? (
            <Panel testId="pg-customer-verification" title={msg.settleNow}>
              <CustomerOtp
                customerId={customer.id}
                body={{ purpose: "onboarding" }}
                onVerified={(result) => setCustomer(result.customer)}
              />
              <Button
                testId="pg-customer-verification-back"
                onClick={() => {
                  setCustomer(undefined);
                  setMobile("");
                }}
              >
                {msg.back}
              </Button>
            </Panel>
          ) : !customer.digiLockerVerified || customer.status === "kyc_required" ? (
            <Panel testId="pg-customer-kyc" title={msg.kyc}>
              <Stack spacing={2}>
                {returnedCustomer && (
                  <Typography data-testid="pg-customer-kyc-incomplete" role="status">
                    {msg.kycIncomplete}
                  </Typography>
                )}
                <Button
                  testId="pg-customer-kyc-start"
                  variant="contained"
                  disabled={busy || !!hosted}
                  onClick={() => void startKyc()}
                >
                  {msg.startKyc}
                </Button>
                <Button
                  testId="pg-customer-kyc-back"
                  disabled={busy || !!hosted}
                  onClick={() => {
                    setCustomer(undefined);
                    setMobile("");
                  }}
                >
                  {msg.back}
                </Button>
              </Stack>
            </Panel>
          ) : !customer.email ? (
            <Panel testId="pg-customer-contact" title={msg.settleNow}>
              <Stack
                data-testid="pg-customer-contact-form"
                component="form"
                noValidate
                autoComplete="off"
                ref={form.formRef}
                spacing={2}
                onSubmit={(event) => {
                  event.preventDefault();
                  if (!busy) void saveEmail();
                }}
              >
                {returnedCustomer && (
                  <Typography data-testid="pg-customer-kyc-complete" role="status">
                    {msg.kycComplete}
                  </Typography>
                )}
                <PgField
                  inputProps={{ "data-testid": "pg-customer-email" }}
                  name="email"
                  label={msg.email}
                  type="email"
                  value={email}
                  disabled={busy}
                  feedback={form.helperFor("email")}
                  onChange={(event) => {
                    setEmail(event.target.value);
                    form.clearError("email");
                  }}
                />
                <Button
                  testId="pg-customer-save-email"
                  variant="contained"
                  type="submit"
                  disabled={busy}
                >
                  {msg.saveEmail}
                </Button>
              </Stack>
            </Panel>
          ) : stage === "add" ? (
            <Accounts
              customerId={customer.id}
              onBack={() => setStage("account")}
              onUnresolved={setAddUnresolved}
              onAdded={(saved) => {
                setAccount(saved);
                setStage("payment");
                void accounts.refetch();
              }}
            />
          ) : (
            <Panel testId="pg-customer-bank" title={msg.bankAccount}>
              <Stack
                data-testid="pg-customer-bank-form"
                component="form"
                noValidate
                ref={form.formRef}
                spacing={2}
                onSubmit={(event) => {
                  event.preventDefault();
                  if (
                    form.validate(() => ({ accountId: account ? undefined : msg.accountRequired }))
                  )
                    setStage("payment");
                }}
              >
                {accounts.isError ? (
                  <PgLoad retry={() => void accounts.refetch()} />
                ) : !accounts.currentData ? (
                  <PgLoad />
                ) : (
                  <>
                    {available.length ? (
                      <SearchSelect
                        testId="pg-customer-account"
                        label={msg.bankAccount}
                        options={available}
                        value={account}
                        name="accountId"
                        error={form.errorFor("accountId")}
                        helperText={form.helperFor("accountId")}
                        getOptionKey={(item) => item.id}
                        getOptionLabel={accountLabel}
                        onChange={(item) => {
                          setAccount(item);
                          form.clearError("accountId");
                        }}
                      />
                    ) : (
                      <Typography>{msg.noAccounts}</Typography>
                    )}
                    <Stack direction="row" flexWrap="wrap" gap={1}>
                      <Button
                        testId="pg-customer-add-account"
                        variant="outlined"
                        onClick={() => setStage("add")}
                      >
                        {msg.addAccount}
                      </Button>
                      {available.length > 0 && (
                        <Button testId="pg-customer-continue" variant="contained" type="submit">
                          {msg.continue}
                        </Button>
                      )}
                    </Stack>
                  </>
                )}
              </Stack>
            </Panel>
          )}
        </>
      )}
      {guard}
      <PgProblem problem={form.problem} onClose={() => form.setProblem(undefined)} />
    </Stack>
  );
}
