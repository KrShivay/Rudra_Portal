import { useEffect } from "react";
import { Link, Navigate, useNavigate, useSearchParams } from "react-router-dom";
import { api, useGetPgPaymentQuery } from "@rd/api-client";
import { useDispatch } from "react-redux";
import { Alert, Button, Panel, ServiceIcon, ServicePaymentHeader, Stack } from "@rd/ui";
import { TopUpReturn } from "./AddFunds";
import { PgAccess } from "./PgPage";
import { PgLoad, usePgMessages } from "./PgForm";
import { PaymentOutcome } from "./PaymentOutcome";
import { validId } from "./pg";

function Result({ id }: { id: string }) {
  const msg = usePgMessages();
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
  const navigate = useNavigate();
  const dispatch = useDispatch();
  const status = payment?.status;
  useEffect(() => {
    if (status === "success")
      dispatch(
        api.util.invalidateTags([
          { type: "Transaction", id: "LIST" },
          { type: "Pg", id: "PAYMENTS" },
        ]),
      );
  }, [dispatch, status]);

  return (
    <Panel testId="pg-return-status" title={msg.status}>
      <Stack spacing={2}>
        {query.isError && <PgLoad retry={() => void query.refetch()} />}
        {!query.isError && !payment && <PgLoad />}
        {payment && (
          <PaymentOutcome
            payment={payment}
            onClose={() => navigate("/pg?tab=today", { replace: true })}
          />
        )}
        <Button testId="pg-return-back" component={Link} to="/pg?tab=today" replace>
          {msg.backToPayments}
        </Button>
      </Stack>
    </Panel>
  );
}

export function Component() {
  const msg = usePgMessages();
  const [params] = useSearchParams();
  const id = params.get("id") ?? "";
  const topUpId = params.get("topUpId") ?? "";
  const customerId = params.get("customerId") ?? "";
  return (
    <PgAccess>
      {validId(customerId) && !id && !topUpId ? (
        <Navigate to={`/pg?customerId=${encodeURIComponent(customerId)}`} replace />
      ) : (
        <Stack spacing={2} data-testid="pg-return-screen">
          <ServicePaymentHeader
            testId="pg-return-header"
            icon={<ServiceIcon name="card" />}
            navigation={null}
            title={msg.title}
            description={msg.description}
          />
          {validId(topUpId) ? (
            <TopUpReturn key={topUpId} id={topUpId} />
          ) : validId(id) ? (
            <Result key={id} id={id} />
          ) : (
            <Alert
              data-testid="pg-return-invalid"
              severity="error"
              action={
                <Button testId="pg-return-back" component={Link} to="/pg" replace>
                  {msg.backToPayments}
                </Button>
              }
            >
              {msg.invalidReturn}
            </Alert>
          )}
        </Stack>
      )}
    </PgAccess>
  );
}
