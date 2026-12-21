import { useState } from "react";
import { api, type GetDmtChunkApiResponse, type TransactionView } from "@rd/api-client";
import { useLanguage } from "@rd/platform";
import {
  Alert,
  Button,
  KeyValueList,
  Paper,
  ServicePaymentReceipt,
  Stack,
  StatusPill,
  Typography,
} from "@rd/ui";
import { amountLabel } from "./dmt";
import { dmtMessages } from "./messages";

type Chunk = NonNullable<TransactionView["dmtChunks"]>[number];

export function TransferChunks({ clientRef, chunks }: { clientRef: string; chunks: Chunk[] }) {
  return (
    <Stack
      spacing={1}
      component="ul"
      data-testid="dmt-chunk-list"
      sx={{ p: 0, m: 0, listStyle: "none" }}
    >
      {chunks.map((chunk, index) => (
        <ChunkResult key={chunk.id} clientRef={clientRef} initial={chunk} number={index + 1} />
      ))}
    </Stack>
  );
}

function ChunkResult({
  clientRef,
  initial,
  number,
}: {
  clientRef: string;
  initial: Chunk;
  number: number;
}) {
  const { language } = useLanguage();
  const msg = dmtMessages[language];
  const [read, query] = api.endpoints.getDmtChunk.useLazyQuery();
  const [open, setOpen] = useState(false);
  const chunk: GetDmtChunkApiResponse =
    query.data && (initial.state === "pending" || query.data.state !== "pending")
      ? query.data
      : initial;
  const receipt = chunk.receipt;
  const check = () => void read({ clientRef, chunkId: initial.id });

  return (
    <Paper
      component="li"
      data-testid={`dmt-chunk-row-${chunk.id}`}
      variant="outlined"
      sx={{ p: 1.5 }}
    >
      <Stack spacing={1}>
        <Stack direction="row" gap={1} alignItems="center" justifyContent="space-between">
          <Typography fontWeight={600}>
            {msg.chunk(number)} · {amountLabel(chunk.amount)}
          </Typography>
          <StatusPill status={chunk.state} />
        </Stack>
        <Typography role="status" data-testid={`dmt-chunk-status-${chunk.id}`} variant="body2">
          {chunk.message}
        </Typography>
        {query.isError && (
          <Alert severity="warning" data-testid={`dmt-chunk-error-${chunk.id}`}>
            {msg.chunkUnavailable}
          </Alert>
        )}
        {chunk.state === "pending" && (
          <Button
            testId={`dmt-chunk-check-${chunk.id}`}
            disabled={query.isFetching}
            onClick={check}
          >
            {msg.checkChunk}
          </Button>
        )}
        {chunk.state === "success" && (
          <Button
            testId={`dmt-chunk-receipt-${chunk.id}`}
            disabled={query.isFetching}
            onClick={() => {
              if (!receipt) check();
              setOpen(true);
            }}
          >
            {msg.viewChunkReceipt}
          </Button>
        )}
      </Stack>
      {open && receipt && (
        <ServicePaymentReceipt
          open
          status="success"
          customerCollection={false}
          amount={receipt.amount}
          id={chunk.id}
          timestamp={receipt.completedAt ?? undefined}
          reference={{ label: msg.bankReference, value: receipt.bankRef }}
          onClose={() => setOpen(false)}
        >
          <KeyValueList
            rows={[
              { label: msg.senderMobile, value: receipt.senderMobile },
              { label: msg.beneficiary, value: receipt.beneficiaryName },
              { label: msg.bank, value: receipt.bankName },
              { label: msg.account, value: receipt.accountNumber },
              { label: msg.ifsc, value: receipt.ifsc },
              { label: msg.mode, value: receipt.mode?.toUpperCase() ?? "—" },
              ...(receipt.fee ? [{ label: msg.transferFee, value: amountLabel(receipt.fee) }] : []),
            ]}
          />
        </ServicePaymentReceipt>
      )}
    </Paper>
  );
}
