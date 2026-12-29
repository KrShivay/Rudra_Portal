import { useId, useState } from "react";
import { Link } from "react-router-dom";
import { Card } from "@mui/material";
import { api, type ListCreditDepositBanksApiResponse } from "@rd/api-client";
import { useLanguage } from "@rd/platform";
import {
  BankMark,
  Box,
  Button,
  EmptyState,
  KeyValueList,
  SegmentedTabs,
  ServiceIcon,
  ServicePaymentHeader,
  Skeleton,
  Stack,
  Typography,
} from "@rd/ui";
import { CashBranches } from "./CashBranches";
import { DepositChallan } from "./DepositChallan";
import { modeLabels } from "./credit";
import { creditMessages } from "./messages";

export type DepositBank = ListCreditDepositBanksApiResponse["banks"][number];
const depositModeLabels = { ...modeLabels, cheque: "Cheque" };
type Mode = keyof typeof depositModeLabels;

function BankDetails({ bank }: { bank: DepositBank }) {
  const headingId = useId();
  const [dialog, setDialog] = useState<"branches" | "challan">();
  const details = bank.depositDetails;
  return (
    <Card
      data-testid={`credit-deposit-row-${bank.id}`}
      component="section"
      aria-labelledby={headingId}
      sx={{ p: 2 }}
    >
      <Stack direction="row" gap={1.5} alignItems="center" sx={{ minWidth: 0 }}>
        <BankMark name={bank.bankName} code={bank.ifsc} size="medium" />
        <Box sx={{ minWidth: 0 }}>
          <Typography id={headingId} component="h2" variant="h6">
            {bank.bankName}
          </Typography>
          <Typography variant="caption" color="text.secondary" component="div">
            {`Account ending in ${bank.accountLast4}`}
          </Typography>
        </Box>
      </Stack>
      <Stack spacing={2} sx={{ mt: 2 }}>
        <KeyValueList
          rows={[
            ...(details
              ? [
                  { label: "Account holder", value: details.accountHolder },
                  { label: "Account branch", value: details.accountBranch },
                  {
                    label: "Account number",
                    value: details.accountNumber,
                    copyText: details.accountNumber,
                    copyTestId: `credit-deposit-copy-account-${bank.id}`,
                  },
                ]
              : []),
            {
              label: "IFSC",
              value: bank.ifsc,
              copyText: bank.ifsc,
              copyTestId: `credit-deposit-copy-ifsc-${bank.id}`,
            },
            {
              label: "Deposit modes",
              value: bank.modes.map((mode) => depositModeLabels[mode]).join(", "),
            },
          ]}
        />
        {!details && (
          <Typography variant="body2" color="text.secondary">
            The full account details are unavailable. Confirm them with support before depositing.
          </Typography>
        )}
        {details?.instructions && (
          <Typography variant="body2" sx={{ whiteSpace: "pre-line", overflowWrap: "anywhere" }}>
            {details.instructions}
          </Typography>
        )}
        {(bank.hasCashBranches || details?.challanTemplate) && (
          <Stack direction="row" gap={1} flexWrap="wrap">
            {bank.hasCashBranches && (
              <Button
                data-testid={`credit-deposit-branches-${bank.id}`}
                variant="outlined"
                onClick={() => setDialog("branches")}
              >
                Find cash branches
              </Button>
            )}
            {details?.challanTemplate && (
              <Button
                data-testid={`credit-deposit-challan-${bank.id}`}
                variant="outlined"
                onClick={() => setDialog("challan")}
              >
                View cash challan
              </Button>
            )}
          </Stack>
        )}
      </Stack>
      {dialog === "branches" && <CashBranches bank={bank} close={() => setDialog(undefined)} />}
      {dialog === "challan" && details?.challanTemplate && (
        <DepositChallan
          bank={bank}
          details={{ ...details, challanTemplate: details.challanTemplate }}
          close={() => setDialog(undefined)}
        />
      )}
    </Card>
  );
}

export function Component() {
  const { language } = useLanguage();
  const msg = creditMessages[language];
  const query = api.endpoints.listCreditDepositBanks.useQuery(undefined, {
    refetchOnMountOrArgChange: true,
  });
  const [mode, setMode] = useState<Mode>();
  const banks = query.currentData?.banks ?? [];
  const visible = mode ? banks.filter((bank) => bank.modes.includes(mode)) : banks;

  return (
    <Stack data-testid="credit-deposit-screen" spacing={2}>
      <ServicePaymentHeader
        testId="credit-deposit-header"
        icon={<ServiceIcon name="settlement" />}
        title="Where to deposit"
        description="Find the company account, deposit instructions and cash deposit facilities for your bank."
        navigation={
          <Button
            data-testid="credit-deposit-back"
            component={Link}
            to="/credit"
            variant="outlined"
          >
            Back to Load wallet
          </Button>
        }
      />
      {query.isError ? (
        <EmptyState testId="credit-deposit-error" title="Could not load deposit banks">
          <Button data-testid="credit-deposit-retry" onClick={() => void query.refetch()}>
            Retry
          </Button>
        </EmptyState>
      ) : query.isFetching ? (
        <Box data-testid="credit-deposit-loading" role="status" aria-label="Loading deposit banks">
          <Skeleton sx={{ height: 180 }} />
        </Box>
      ) : banks.length === 0 ? (
        <EmptyState
          testId="credit-deposit-empty"
          title="No deposit banks available"
          description="Check back later or contact support for deposit account details."
        />
      ) : (
        <>
          <Stack spacing={0.75} alignItems="flex-start" sx={{ minWidth: 0 }}>
            <Typography aria-hidden variant="caption" color="text.secondary">
              {msg.depositMode}
            </Typography>
            <SegmentedTabs
              testId="credit-deposit-mode"
              wrap
              label={msg.depositMode}
              value={mode ?? "all"}
              onChange={(value) => setMode(value === "all" ? undefined : value)}
              tabs={[
                { value: "all", label: "All modes" },
                ...(Object.keys(depositModeLabels) as Mode[]).map((value) => ({
                  value,
                  label: depositModeLabels[value],
                })),
              ]}
            />
          </Stack>
          {visible.length === 0 ? (
            <EmptyState
              testId="credit-deposit-mode-empty"
              title="No banks for this deposit mode"
              description="Choose another deposit mode to see available company accounts."
              actionLabel="Show all modes"
              onAction={() => setMode(undefined)}
            />
          ) : (
            <Box
              data-testid="credit-deposit-list"
              sx={{
                display: "grid",
                gap: 2,
                gridTemplateColumns: { xs: "minmax(0, 1fr)", md: "repeat(2, minmax(0, 1fr))" },
                alignItems: "start",
              }}
            >
              {visible.map((bank) => (
                <BankDetails key={bank.id} bank={bank} />
              ))}
            </Box>
          )}
        </>
      )}
    </Stack>
  );
}
