import { Chip, Paper, Stack, Typography, monoSx, statusLabel } from "@rd/ui";
import type { Sender } from "./dmt";

export function maskedNumber(value: string) {
  const lastFour = value.replace(/\D/g, "").slice(-4);
  return lastFour.length === 4 ? `••••${lastFour}` : "••••";
}

export function SenderCard({ sender }: { sender: Sender }) {
  return (
    <Paper
      variant="outlined"
      component="section"
      aria-label="Sender details"
      data-testid="dmt-sender-details"
      sx={{ p: 2, width: "100%", alignSelf: "stretch" }}
    >
      <Stack spacing={1}>
        <Typography component="h3" data-testid="dmt-sender-name" variant="h5">
          {sender.name}
        </Typography>
        <Typography variant="body2" color="text.secondary" sx={monoSx}>
          {maskedNumber(sender.mobile)}
        </Typography>
        <Stack direction="row" gap={1} flexWrap="wrap">
          <Chip size="small" color="success" label={statusLabel(sender.status)} />
          <Chip
            size="small"
            color={sender.kyc === "verified" ? "success" : "warning"}
            variant="outlined"
            label={sender.kyc === "verified" ? "KYC verified" : "KYC pending"}
          />
        </Stack>
      </Stack>
    </Paper>
  );
}
