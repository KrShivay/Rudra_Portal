import { supportHref } from "./transaction-links";
import { services } from "./service-labels";
import { Link as RouterLink } from "react-router-dom";
import { useGetTransactionQuery } from "@rd/api-client";
import {
  Box,
  Button,
  Dialog,
  ErrorState,
  KeyValueList,
  Link,
  Skeleton,
  Stack,
  StatusBadge,
  Typography,
  formatInr,
  formatDateTime,
} from "@rd/ui";

export function TransactionDetails({
  id,
  onClose,
  refundId,
}: {
  id: string;
  onClose: () => void;
  refundId?: string;
}) {
  const query = useGetTransactionQuery({ id }, { refetchOnMountOrArgChange: true });
  const item = query.currentData;
  return (
    <Dialog
      open
      onClose={onClose}
      fullWidth
      maxWidth="sm"
      aria-labelledby="transaction-details-title"
    >
      <Stack spacing={2} sx={{ p: 3 }}>
        <Typography id="transaction-details-title" component="h2" variant="h6">
          Transaction details
        </Typography>
        {query.isError ? (
          <ErrorState title="Transaction unavailable" onRetry={query.refetch} />
        ) : item ? (
          <Stack spacing={2}>
            <StatusBadge status={item.state} />
            <KeyValueList
              rows={[
                { label: "Transaction ID", value: item.id, copyText: item.id },
                { label: "Service", value: services[item.service] },
                { label: "Amount", value: formatInr(item.amount / 100) },
                { label: "Created (IST)", value: formatDateTime(item.createdAt) },
                { label: "Last update (IST)", value: formatDateTime(item.updatedAt) },
              ]}
            />
            {item.relatedRefundId && item.relatedRefundReference ? (
              <Box>
                <Typography variant="caption" color="text.secondary" display="block">
                  Related refund reference
                </Typography>
                <Link
                  component={RouterLink}
                  to={`/refunds?${new URLSearchParams({ refundId: item.relatedRefundId })}`}
                  sx={{ overflowWrap: "anywhere" }}
                >
                  {item.relatedRefundReference}
                </Link>
              </Box>
            ) : (
              refundId && (
                // eslint-disable-next-line rd/require-test-id -- Dashboard async bundle budget.
                <Button component={RouterLink} to={`/refunds?${new URLSearchParams({ refundId })}`}>
                  View related refund or reversal
                </Button>
              )
            )}
            {/* eslint-disable-next-line rd/require-test-id -- Dashboard async bundle budget. */}
            <Button component={RouterLink} to={supportHref(item.id, item.service)}>
              Get help with this transaction
            </Button>
          </Stack>
        ) : (
          <Skeleton sx={{ height: 150 }} />
        )}
        <Button data-testid="transaction-details-close" onClick={onClose}>
          Close
        </Button>
      </Stack>
    </Dialog>
  );
}
