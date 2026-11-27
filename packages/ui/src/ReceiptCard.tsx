import { useId } from "react";
import { Box, GlobalStyles, Paper, Stack, Typography } from "@mui/material";
import { PortalBrand } from "./BrandPanel";
import { Amount } from "./Amount";
import { KeyValueList } from "./KeyValueList";
import { StatusBadge } from "./StatusBadge";
import { monoSx } from "./theme";

const dateTime = new Intl.DateTimeFormat("en-IN", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Asia/Kolkata",
});

export const formatIst = (time: string) => `${dateTime.format(new Date(time))} IST`;

type ReceiptCardProps = {
  title: string;
  ariaLabel?: string;
  amountPaise: number;
  rows: readonly { label: string; value: string }[];
  transactionId: string;
  completedAt: string;
};

export function ReceiptCard({
  title,
  ariaLabel,
  amountPaise,
  rows,
  transactionId,
  completedAt,
}: ReceiptCardProps) {
  const titleId = useId();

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
        aria-label={ariaLabel}
        aria-labelledby={ariaLabel ? undefined : titleId}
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
              {title}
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
            <StatusBadge status="neutral" label="Completed" />
          </Stack>
          <KeyValueList
            rows={rows.map(({ label, value }) => ({
              label,
              value: /(?:\btransaction ID|\bUTR)$/i.test(label) ? (
                <Box component="span" sx={monoSx}>
                  {value}
                </Box>
              ) : (
                value
              ),
              copyText: /(?:\breference|\bID|\bRRN|\bUTR)$/i.test(label) ? value : undefined,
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
                  label: "Transaction ID",
                  value: (
                    <Box component="span" sx={monoSx}>
                      {transactionId}
                    </Box>
                  ),
                  copyText: transactionId,
                },
              ]}
            />
            <Typography variant="body2" color="text.secondary">
              Completed <time dateTime={completedAt}>{formatIst(completedAt)}</time>
            </Typography>
          </Stack>
        </Stack>
      </Paper>
    </>
  );
}
