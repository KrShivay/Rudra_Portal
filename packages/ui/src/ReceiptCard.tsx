import { useId } from "react";
import { Box, GlobalStyles, Paper, Stack, Typography } from "@mui/material";
import { PortalBrand } from "./BrandPanel";
import { Amount } from "./Amount";
import { KeyValueList } from "./KeyValueList";
import { StatusBadge } from "./StatusBadge";
import { formatDateTime, formatIst } from "./format";
import { useUiPaymentMessages } from "./payment-messages";
import { monoSx } from "./theme";

export { formatIst };

type ReceiptCardProps = {
  amountPaise: number;
  rows: readonly { label: string; value: string }[];
  transactionId: string;
  completedAt: string;
  testId?: string;
};

export function ReceiptCard({
  amountPaise,
  rows,
  transactionId,
  completedAt,
  testId,
}: ReceiptCardProps) {
  const titleId = useId();
  const msg = useUiPaymentMessages();

  return (
    <>
      <GlobalStyles
        styles={{
          "@media print": {
            "[data-portal-chrome], .MuiDrawer-root": { display: "none !important" },
            "[data-portal-layout]": { display: "block !important", minHeight: "0 !important" },
            "#main-content, #main-content > .MuiContainer-root": { padding: "0 !important" },
            html: { colorScheme: "light !important" },
            "html, body": { backgroundColor: "white !important" },
          },
        }}
      />
      <Paper
        component="article"
        data-testid={testId}
        aria-labelledby={titleId}
        variant="outlined"
        sx={{
          p: { xs: 2.5, sm: 4 },
          maxWidth: 650,
          "@media print": {
            maxWidth: "none",
            m: "0 !important",
            borderColor: "black",
            bgcolor: "white",
            boxShadow: "none",
            breakInside: "avoid",
            "&, & *": { color: "black !important" },
          },
        }}
      >
        <Stack spacing={2.5}>
          <Box component="header" sx={{ pb: 2, borderBottom: 1, borderColor: "divider" }}>
            <PortalBrand />
            <Typography id={titleId} component="h2" variant="h6" sx={{ mt: 1.5 }}>
              {msg.paymentReceipt}
            </Typography>
          </Box>
          <Stack
            direction="row"
            justifyContent="space-between"
            alignItems="center"
            gap={1}
            flexWrap="wrap"
          >
            <Typography variant="h2" component="p">
              <Amount value={amountPaise / 100} />
            </Typography>
            <StatusBadge status="neutral" label={msg.completed} />
          </Stack>
          <KeyValueList
            rows={rows.map(({ label, value }, index) => ({
              label,
              value: /(?:\btransaction ID|\bUTR)$/i.test(label) ? (
                <Box component="span" sx={monoSx}>
                  {value}
                </Box>
              ) : (
                value
              ),
              copyText: /(?:\breference|\bID|\bRRN|\bUTR)$/i.test(label) ? value : undefined,
              copyTestId: testId && `${testId}-copy-detail-${index}`,
            }))}
          />
          <Stack
            component="footer"
            spacing={0.5}
            sx={{ pt: 2, borderTop: 1, borderColor: "divider", overflowWrap: "anywhere" }}
          >
            <KeyValueList
              rows={[
                {
                  label: msg.transactionId,
                  value: (
                    <Box component="span" sx={monoSx}>
                      {transactionId}
                    </Box>
                  ),
                  copyText: transactionId,
                  copyTestId: testId && `${testId}-copy-id`,
                },
              ]}
            />
            <Typography variant="body2" color="text.secondary">
              {msg.completed} <time dateTime={completedAt}>{formatDateTime(completedAt)}</time>
            </Typography>
          </Stack>
        </Stack>
      </Paper>
    </>
  );
}
