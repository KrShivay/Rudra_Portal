import { useId, useState } from "react";
import {
  useDeactivatePgImpsBeneficiaryMutation,
  useGetPgWalletQuery,
  useListPgImpsTransfersQuery,
  useLookupPgImpsSenderMutation,
  type CreatePgImpsTransferApiResponse,
  type GetPgTransferConfigApiResponse,
  type LookupPgImpsSenderApiResponse,
} from "@rd/api-client";
import { DialogActions, DialogContent, DialogTitle } from "@mui/material";
import { Button, Dialog, KeyValueList, Panel, Stack, Typography, useToast } from "@rd/ui";
import { PgField, PgLoad, PgProblem, usePgForm, usePgMessages } from "../PgForm";
import { TransferBalance, TransferForm, useTransferGuard } from "../TransferForm";
import { money, validMobile } from "../pg";
import { BeneficiaryForm } from "./BeneficiaryForm";
import { ImpsOtp } from "./ImpsOtp";
import { ImpsReceipt, OwnedImpsReceipt } from "./ImpsReceipt";
import { ImpsTransfer } from "./ImpsTransfer";
import { RegisterSender } from "./RegisterSender";
import type { Beneficiary, SenderKey } from "./types";

export function ImpsFlow({
  service,
  config,
}: {
  service: SenderKey["service"];
  config: GetPgTransferConfigApiResponse["imps"];
}) {
  const msg = usePgMessages();
  const deactivateTitle = useId();
  const { notify } = useToast();
  const form = usePgForm<"mobile">();
  const [mobile, setMobile] = useState("");
  const [profile, setProfile] = useState<LookupPgImpsSenderApiResponse>();
  const [stage, setStage] = useState<"list" | "add" | Beneficiary>("list");
  const [removing, setRemoving] = useState<Beneficiary>();
  const [receipt, setReceipt] = useState<CreatePgImpsTransferApiResponse>();
  const [recentId, setRecentId] = useState<string>();
  const [lookup, looking] = useLookupPgImpsSenderMutation();
  const [deactivate, deactivating] = useDeactivatePgImpsBeneficiaryMutation();
  const recent = useListPgImpsTransfersQuery({ service }, { refetchOnMountOrArgChange: true });
  const wallet = useGetPgWalletQuery(undefined, { refetchOnMountOrArgChange: true });
  const guard = useTransferGuard(Boolean(mobile || looking.isLoading) && !receipt);
  const vendor = service === "VENDOR_TRANSFER";
  const sender = { service, mobile };
  const last4 = (beneficiary: Beneficiary) => beneficiary.accountNumber.slice(-4);
  const beneficiaryLabel = (beneficiary: Beneficiary) =>
    `${beneficiary.nickname}, ${beneficiary.bankName}, ${msg.bankEnding(last4(beneficiary))}`;

  async function find() {
    try {
      setProfile(await lookup({ body: sender }).unwrap());
    } catch (error) {
      form.fail(error, { mobile: "mobile" });
    } finally {
      looking.reset();
    }
  }

  async function remove(beneficiaryId: string) {
    try {
      const result = await deactivate({ body: { ...sender, beneficiaryId } }).unwrap();
      setProfile((current) =>
        current?.status === "found"
          ? {
              ...current,
              beneficiaries: current.beneficiaries.filter(({ id }) => id !== result.id),
            }
          : current,
      );
      if (result.message) notify({ message: result.message });
    } catch (error) {
      form.fail(error);
    } finally {
      deactivating.reset();
      setRemoving(undefined);
    }
  }

  function finish(result: CreatePgImpsTransferApiResponse) {
    setReceipt(result);
    setStage("list");
    setProfile((current) =>
      current?.status === "found"
        ? { ...current, remainingDailyLimit: result.remainingDailyLimit }
        : current,
    );
    void wallet.refetch();
    void recent.refetch();
  }

  return (
    <Stack spacing={2}>
      <Panel testId="pg-imps" title={vendor ? msg.vendor : msg.dmp}>
        <Stack spacing={2}>
          <TransferBalance
            label={msg.wallet}
            amount={wallet.isError ? undefined : wallet.currentData?.balance}
            onRefresh={() => void wallet.refetch()}
            refreshing={wallet.isFetching}
          />
          {wallet.isError && <PgLoad retry={() => void wallet.refetch()} />}
          {!profile ? (
            <TransferForm
              form={form}
              busy={looking.isLoading}
              onSubmit={() => {
                if (
                  form.validate(() => ({
                    mobile: validMobile(mobile) ? undefined : msg.mobileInvalid,
                  }))
                )
                  void find();
              }}
            >
              <PgField
                name="mobile"
                label={vendor ? msg.vendorMobile : msg.senderMobile}
                value={mobile}
                disabled={looking.isLoading}
                inputProps={{ "data-testid": "pg-imps-mobile", inputMode: "tel", maxLength: 10 }}
                feedback={form.helperFor("mobile")}
                onChange={(event) => {
                  setMobile(event.target.value);
                  form.clearError("mobile");
                }}
              />
              <Button
                testId="pg-imps-find"
                type="submit"
                variant="contained"
                disabled={looking.isLoading}
              >
                {vendor ? msg.findVendor : msg.findSender}
              </Button>
            </TransferForm>
          ) : (
            <>
              <Typography component="h3" variant="h6">
                {profile.status === "found" ? `${profile.name} · ${mobile}` : mobile}
              </Typography>
              {profile.status === "otp_required" ? (
                <ImpsOtp
                  body={{ ...sender, purpose: "view" }}
                  onVerified={find}
                  onBack={() => setProfile(undefined)}
                />
              ) : profile.status === "registration_required" ? (
                <RegisterSender
                  sender={sender}
                  onRegistered={setProfile}
                  onBack={() => setProfile(undefined)}
                />
              ) : stage === "add" ? (
                <BeneficiaryForm
                  sender={sender}
                  onBack={() => setStage("list")}
                  onFeePosted={() => void wallet.refetch()}
                  onAdded={(beneficiary) => {
                    setProfile({
                      ...profile,
                      beneficiaries: [
                        ...profile.beneficiaries.filter(({ id }) => id !== beneficiary.id),
                        beneficiary,
                      ],
                    });
                    setStage("list");
                  }}
                />
              ) : stage !== "list" ? (
                <ImpsTransfer
                  sender={sender}
                  beneficiary={stage}
                  config={config}
                  remaining={profile.remainingDailyLimit}
                  onBack={() => setStage("list")}
                  onReceipt={finish}
                />
              ) : (
                <>
                  <KeyValueList
                    rows={[
                      { label: msg.dailyLimit, value: money(profile.dailyLimit) },
                      { label: msg.dailyRemaining, value: money(profile.remainingDailyLimit) },
                      {
                        label: msg[profile.profile.documentType],
                        value: `•••• ${profile.profile.idLast4}`,
                      },
                    ]}
                  />
                  <Stack direction="row" gap={1} flexWrap="wrap">
                    <Button
                      testId="pg-imps-profile-back"
                      onClick={() => {
                        setProfile(undefined);
                        setMobile("");
                        form.clearAll();
                      }}
                    >
                      {msg.back}
                    </Button>
                    <Button
                      testId="pg-imps-add-beneficiary"
                      variant="outlined"
                      onClick={() => setStage("add")}
                    >
                      {msg.addBeneficiary}
                    </Button>
                  </Stack>
                  {!profile.beneficiaries.some(({ status }) => status === "active") && (
                    <Typography>{msg.noBeneficiaries}</Typography>
                  )}
                  {profile.beneficiaries
                    .filter(({ status }) => status === "active")
                    .map((beneficiary) => (
                      <Panel
                        testId={`pg-imps-beneficiary-row-${beneficiary.id}`}
                        key={beneficiary.id}
                        title={beneficiary.nickname}
                      >
                        <Stack spacing={1}>
                          <Typography>
                            {beneficiary.holderName} · {beneficiary.bankName} · ••••{" "}
                            {beneficiary.accountNumber.slice(-4)}
                          </Typography>
                          <Stack direction="row" gap={1}>
                            <Button
                              testId={`pg-imps-pay-${beneficiary.id}`}
                              variant="contained"
                              aria-label={`${msg.imps} — ${beneficiaryLabel(beneficiary)}`}
                              onClick={() => setStage(beneficiary)}
                            >
                              {msg.imps}
                            </Button>
                            <Button
                              testId={`pg-imps-deactivate-${beneficiary.id}`}
                              aria-label={`${msg.deactivate} — ${beneficiaryLabel(beneficiary)}`}
                              onClick={() => setRemoving(beneficiary)}
                            >
                              {msg.deactivate}
                            </Button>
                          </Stack>
                        </Stack>
                      </Panel>
                    ))}
                </>
              )}
              <PgProblem problem={form.problem} onClose={() => form.setProblem(undefined)} />
            </>
          )}
        </Stack>
      </Panel>
      <Panel testId="pg-imps-recent" title={msg.recentTransfers}>
        <Stack spacing={1}>
          {recent.isError ? (
            <PgLoad retry={() => void recent.refetch()} />
          ) : !recent.currentData ? (
            <PgLoad />
          ) : recent.currentData.items.length === 0 ? (
            <Typography>{msg.noRows}</Typography>
          ) : (
            recent.currentData.items
              .filter(({ status }) => status === "success")
              .slice(0, 5)
              .map((item) => (
                <Stack
                  data-testid={`pg-imps-recent-row-${item.id}`}
                  direction="row"
                  gap={1}
                  alignItems="center"
                  flexWrap="wrap"
                  key={item.id}
                >
                  <Typography>
                    {item.nickname} · {money(item.amount)}
                  </Typography>
                  <Button
                    testId={`pg-imps-receipt-${item.id}`}
                    onClick={() => setRecentId(item.id)}
                  >
                    {msg.receipt}
                  </Button>
                </Stack>
              ))
          )}
        </Stack>
      </Panel>
      {removing && (
        <Dialog
          testId="pg-imps-deactivate-dialog"
          open
          aria-labelledby={deactivateTitle}
          onClose={() => {
            if (!deactivating.isLoading) setRemoving(undefined);
          }}
        >
          <DialogTitle id={deactivateTitle}>{msg.confirmDeactivate}</DialogTitle>
          <DialogContent>
            <KeyValueList
              rows={[
                { label: msg.nickname, value: removing.nickname },
                { label: msg.bank, value: removing.bankName },
                { label: msg.accountNumber, value: `•••• ${last4(removing)}` },
              ]}
            />
          </DialogContent>
          <DialogActions>
            <Button
              testId="pg-imps-deactivate-back"
              disabled={deactivating.isLoading}
              onClick={() => setRemoving(undefined)}
            >
              {msg.back}
            </Button>
            <Button
              testId="pg-imps-deactivate-confirm"
              color="error"
              disabled={deactivating.isLoading}
              onClick={() => void remove(removing.id)}
            >
              {msg.deactivate}
            </Button>
          </DialogActions>
        </Dialog>
      )}
      {receipt && <ImpsReceipt receipt={receipt} onClose={() => setReceipt(undefined)} />}
      {recentId && <OwnedImpsReceipt id={recentId} onClose={() => setRecentId(undefined)} />}
      {guard}
    </Stack>
  );
}
