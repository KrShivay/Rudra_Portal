import { useEffect, useState } from "react";
import { Link as MuiLink, Stack, Typography } from "@mui/material";
import { Link, useParams } from "react-router-dom";
import type { Client, SalesError } from "../api";
import type { SalesJoinersDetailApiResponse, SalesMeApiResponse } from "../api/generated-api";
import { ShopDetails } from "../components/ShopDetails";
import { ErrorState, LoadingState, NoPermissionState } from "../components/States";
import { VisitHistory } from "../components/VisitHistory";
import type { Messages } from "../messages";

type Props = { client: Client; user: SalesMeApiResponse; m: Messages };
const linkStyle = {
  minHeight: 44,
  display: "inline-flex",
  alignItems: "center",
  alignSelf: "start",
};

export default function JoinerDetailScreen(props: Props) {
  const { agentId } = useParams();
  return <Joiner key={agentId} agentId={agentId!} {...props} />;
}

function Joiner({ client, user, m, agentId }: Props & { agentId: string }) {
  const canRead = user.permissions.includes("sales.joiners.read");
  const canReadLead = user.permissions.includes("sales.leads.read");
  const [detail, setDetail] = useState<SalesJoinersDetailApiResponse>();
  const [error, setError] = useState<SalesError>();
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    if (!canRead) return;
    let active = true;
    setError(undefined);
    void client.joinerDetail(agentId).then(
      (result) => {
        if (active) setDetail(result);
      },
      (err: SalesError) => {
        if (active) setError(err);
      },
    );
    return () => {
      active = false;
    };
  }, [agentId, canRead, client, retry]);
  return (
    <Stack spacing={2} data-testid="sales-joiner-detail-screen" sx={{ overflowWrap: "anywhere" }}>
      <MuiLink component={Link} to="/joiners" sx={linkStyle} data-testid="sales-joiner-back">
        ← {m.joiners.back}
      </MuiLink>
      <Typography component="h1" variant="h1">
        {detail?.shopName ?? m.joiners.details}
      </Typography>
      {!canRead ? (
        <NoPermissionState testId="sales-joiner-no-permission" m={m} />
      ) : error ? (
        <ErrorState
          testId="sales-joiner-error"
          retryTestId="sales-joiner-retry"
          m={m}
          error={error}
          onRetry={() => setRetry((n) => n + 1)}
        />
      ) : !detail ? (
        <LoadingState m={m} testId="sales-joiner-loading" />
      ) : (
        <>
          {canReadLead && (
            <MuiLink
              component={Link}
              to={`/leads/${detail.leadId}`}
              sx={linkStyle}
              data-testid="sales-joiner-lead"
            >
              {m.leads.openLead}
            </MuiLink>
          )}
          <ShopDetails lead={detail} client={client} m={m} canReadLead={canReadLead} />
          {user.permissions.includes("sales.visits.read") && (
            <VisitHistory client={client} m={m} subjectType="joiner" subjectId={agentId} />
          )}
        </>
      )}
    </Stack>
  );
}
