import { useSearchParams } from "react-router-dom";
import { TodayHistory } from "@rd/history";
import { Box, SegmentedTabs, ServiceIcon, ServicePaymentHeader, Stack, Typography } from "@rd/ui";
import { BbpsAccess } from "./BbpsAccess";
import { PaymentForm } from "./PaymentForm";

function BillPayments() {
  const [params, setParams] = useSearchParams();
  const today = params.get("tab") === "today";

  return (
    <Stack spacing={2} sx={{ minWidth: 0 }}>
      <ServicePaymentHeader
        icon={<ServiceIcon name="receipt" />}
        title="Bill payments"
        description="Pay electricity, water, gas and broadband bills."
        navigation={
          <SegmentedTabs
            revealOptions
            label="Bill payments"
            value={today ? "today" : "pay"}
            onChange={(tab) => {
              const next = new URLSearchParams(params);
              if (tab === "today") next.set("tab", tab);
              else next.delete("tab");
              setParams(next);
            }}
            tabs={[
              { value: "pay", label: "Pay bill", id: "bbps-pay", panelId: "bbps-pay-panel" },
              { value: "today", label: "Today", id: "bbps-today", panelId: "bbps-today-panel" },
            ]}
          />
        }
      />
      <Box hidden={today} id="bbps-pay-panel" role="tabpanel" aria-labelledby="bbps-pay">
        <PaymentForm active={!today} />
      </Box>
      <Box hidden={!today} id="bbps-today-panel" role="tabpanel" aria-labelledby="bbps-today">
        {today && (
          <TodayHistory
            service="bbps"
            renderActions={({ account }) =>
              account && (
                <Typography
                  variant="caption"
                  sx={{
                    display: { sm: "none" },
                    order: -1,
                    width: "100%",
                    overflowWrap: "anywhere",
                  }}
                >
                  Account/consumer no. {account}
                </Typography>
              )
            }
          />
        )}
      </Box>
    </Stack>
  );
}

export function Component() {
  return (
    <BbpsAccess>
      <BillPayments />
    </BbpsAccess>
  );
}
