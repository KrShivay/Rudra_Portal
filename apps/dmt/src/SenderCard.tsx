import type { ReactNode } from "react";
import { Box, Chip, Stack, Typography, monoSx, statusLabel } from "@rd/ui";
import type { Sender } from "./dmt";

export function maskedNumber(value: string) {
  const lastFour = value.replace(/\D/g, "").slice(-4);
  return lastFour.length === 4 ? `••••${lastFour}` : "••••";
}

export function SenderCard({ sender, actions }: { sender: Sender; actions?: ReactNode }) {
  return (
    <Stack
      component="section"
      aria-label="Sender details"
      data-testid="dmt-sender-details"
      direction={{ xs: "column", sm: "row" }}
      justifyContent="space-between"
      alignItems={{ sm: "center" }}
      gap={1.5}
      sx={{
        p: 2,
        width: "100%",
        bgcolor: "background.default",
        borderRadius: "var(--rd-fx-radius-card)",
      }}
    >
      <Box sx={{ minWidth: 0, overflowWrap: "anywhere" }}>
        <Typography component="h3" data-testid="dmt-sender-name" variant="h5">
          {sender.name}
        </Typography>
        <Stack direction="row" alignItems="center" columnGap={1} rowGap={0.5} flexWrap="wrap">
          <Typography variant="body2" color="text.secondary" sx={monoSx}>
            {maskedNumber(sender.mobile)}
          </Typography>
          <Chip size="small" color="success" label={statusLabel(sender.status)} />
          <Chip
            size="small"
            color={sender.kyc === "verified" ? "success" : "warning"}
            variant="outlined"
            label={sender.kyc === "verified" ? "KYC verified" : "KYC pending"}
          />
        </Stack>
      </Box>
      {actions && (
        <Stack
          direction={{ xs: "column", sm: "row" }}
          flexWrap="wrap"
          gap={1}
          sx={{ flexShrink: 0 }}
        >
          {actions}
        </Stack>
      )}
    </Stack>
  );
}
