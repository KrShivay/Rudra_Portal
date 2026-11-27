import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { api, useGetPgPaymentQuery } from "@rd/api-client";
import { useDispatch } from "react-redux";
import {
  Alert,
  Button,
  KeyValueList,
  ServiceIcon,
  ServicePaymentHeader,
  Panel,
  Stack,
  StatusBadge,
  Typography,
} from "@rd/ui";
import { PgAccess } from "./PgPage";
import { PgReceipt } from "./PgReceipt";
import { destinationLabel, methodLabel, money, statuses, validId } from "./pg";

function Result({ id }: { id: string }) {
  const { currentData } = api.endpoints.getPgPayment.useQueryState({ id });
  const query = useGetPgPaymentQuery(
    { id },
    {
      pollingInterval: currentData?.status === "pending" ? 2500 : 0,
      refetchOnMountOrArgChange: true,
      refetchOnFocus: true,
    },
  );
  const payment = query.currentData;
  const [receipt, setReceipt] = useState(false);
  const dispatch = useDispatch();
  useEffect(() => {
    if (payment?.status === "success")
      dispatch(
        api.util.invalidateTags([
          { type: "Transaction", id: "LIST" },
          { type: "Pg", id: "PAYMENTS" },
        ]),
      );
  }, [dispatch, payment?.status]);
  return (
    <Panel title="Payment status">
      <Stack spacing={2}>
        {query.isError && (
          <Alert
            severity="error"
            action={<Button onClick={() => void query.refetch()}>Retry</Button>}
          >
            The payment status could not be loaded. Check Today before starting another payment.
          </Alert>
        )}
        {!payment && query.isFetching && (
          <Typography role="status">Checking payment status…</Typography>
        )}
        {payment && (
          <>
            <StatusBadge
              status={statuses[payment.status].badge}
              label={statuses[payment.status].label}
            />
            {payment.status === "pending" && (
              <Typography role="status">
                The result is not yet confirmed. Check this screen or Today before starting another
                payment.
              </Typography>
            )}
            {payment.status === "success" && (
              <Typography>Payment completed. View the receipt here or find it in Today.</Typography>
            )}
            {payment.status === "failed" && (
              <Typography>
                Payment did not complete. Check Today for this payment before trying again.
              </Typography>
            )}
            {payment.status === "expired" && (
              <Typography>
                The hosted session expired or was left without a confirmed payment. Check Today
                before trying again.
              </Typography>
            )}
            <KeyValueList
              rows={[
                { label: "Payment ID", value: payment.id, copyText: payment.id },
                { label: "Method", value: methodLabel(payment) },
                { label: "Amount", value: money(payment.amount) },
                { label: "Gateway fee", value: money(payment.fee) },
                { label: "Net settlement", value: money(payment.settlementAmount) },
                { label: "Destination", value: destinationLabel(payment) },
                ...(payment.providerRef
                  ? [
                      {
                        label: "Gateway reference",
                        value: payment.providerRef,
                        copyText: payment.providerRef,
                      },
                    ]
                  : []),
              ]}
            />
            {payment.status === "success" && (
              <Button onClick={() => setReceipt(true)}>View receipt</Button>
            )}
            {receipt && <PgReceipt payment={payment} onClose={() => setReceipt(false)} />}
          </>
        )}
        <Button component={Link} to="/pg?tab=today">
          Back to payments
        </Button>
      </Stack>
    </Panel>
  );
}

export function Component() {
  const [params] = useSearchParams();
  const id = params.get("id") ?? "";
  return (
    <PgAccess>
      <Stack spacing={2}>
        <ServicePaymentHeader
          icon={<ServiceIcon name="card" />}
          navigation={null}
          title="Card payments"
          description="Collect card and net banking payments from your customers."
        />
        {validId(id) ? (
          <Result key={id} id={id} />
        ) : (
          <Alert
            severity="error"
            action={
              <Button component={Link} to="/pg?tab=today">
                Back to payments
              </Button>
            }
          >
            The payment reference is missing or invalid.
          </Alert>
        )}
      </Stack>
    </PgAccess>
  );
}
