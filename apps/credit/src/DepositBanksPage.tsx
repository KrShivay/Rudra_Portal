import { useId, useState } from "react";
import { Link } from "react-router-dom";
import { Card } from "@mui/material";
import { api, type ListCreditDepositBanksApiResponse } from "@rd/api-client";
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

export type DepositBank = ListCreditDepositBanksApiResponse["banks"][number];
const depositModeLabels = { ...modeLabels, cheque: "Cheque" };
type Mode = keyof typeof depositModeLabels;

function BankDetails({ bank }: { bank: DepositBank }) {
  const headingId = useId();
  const [dialog, setDialog] = useState<"branches" | "challan">();
  const details = bank.depositDetails;
  return (
    <Card component="section" aria-labelledby={headingId} sx={{ p: 2 }}>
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
                  },
                ]
              : []),
            { label: "IFSC", value: bank.ifsc, copyText: bank.ifsc },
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
              <Button variant="outlined" onClick={() => setDialog("branches")}>
                Find cash branches
              </Button>
            )}
            {details?.challanTemplate && (
              <Button variant="outlined" onClick={() => setDialog("challan")}>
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
  const query = api.endpoints.listCreditDepositBanks.useQuery(undefined, {
    refetchOnMountOrArgChange: true,
  });
  const [mode, setMode] = useState<Mode>();
  const banks = query.currentData?.banks ?? [];
  const visible = mode ? banks.filter((bank) => bank.modes.includes(mode)) : banks;

  return (
    <Stack spacing={2}>
      <ServicePaymentHeader
        icon={<ServiceIcon name="settlement" />}
        title="Where to deposit"
        description="Find the company account, deposit instructions and cash deposit facilities for your bank."
        navigation={
          <Button component={Link} to="/credit" variant="outlined">
            Back to Load wallet
          </Button>
        }
      />
      {query.isError ? (
        <EmptyState title="Could not load deposit banks">
          <Button onClick={() => void query.refetch()}>Retry</Button>
        </EmptyState>
      ) : query.isFetching ? (
        <Box role="status" aria-label="Loading deposit banks">
          <Skeleton sx={{ height: 180 }} />
        </Box>
      ) : banks.length === 0 ? (
        <EmptyState
          title="No deposit banks available"
          description="Check back later or contact support for deposit account details."
        />
      ) : (
        <>
          <SegmentedTabs
            revealOptions
            label="Deposit mode"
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
          {visible.length === 0 ? (
            <EmptyState
              title="No banks for this deposit mode"
              description="Choose another deposit mode to see available company accounts."
              actionLabel="Show all modes"
              onAction={() => setMode(undefined)}
            />
          ) : (
            <Box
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
