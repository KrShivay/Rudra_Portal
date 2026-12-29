import { useEffect, useState } from "react";
import { Alert, Card, Link as MuiLink, Stack, Typography } from "@mui/material";
import { Link, useParams } from "react-router-dom";
import type { Client, SalesError } from "../api";
import type { SalesOverdueDetailApiResponse, SalesMeApiResponse } from "../api/generated-api";
import { formatInr, KeyValueList } from "@rd/ui";
import { formatIstDate } from "../time";
import { ErrorState, LoadingState, NoPermissionState } from "../components/States";
import { OverdueHistory } from "../components/OverdueHistory";
import type { Messages } from "../messages";

type Props = { client: Client; user: SalesMeApiResponse; m: Messages };
const linkStyle = {
  minHeight: 44,
  display: "inline-flex",
  alignItems: "center",
  alignSelf: "start",
};

export default function OverdueDetailScreen(props: Props) {
  const { id } = useParams();
  return <Loan key={id} id={id!} {...props} />;
}

function Loan({ client, user, m, id }: Props & { id: string }) {
  const canRead = user.permissions.includes("sales.overdue.read");
  const t = m.overdue;
  const [detail, setDetail] = useState<SalesOverdueDetailApiResponse>();
  const [error, setError] = useState<SalesError>();
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    if (!canRead) return;
    let active = true;
    setError(undefined);
    void client.overdueDetail(id).then(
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
  }, [id, canRead, client, retry]);
  return (
    <Stack spacing={2} data-testid="sales-overdue-detail-screen" sx={{ overflowWrap: "anywhere" }}>
      <MuiLink component={Link} to="/overdue" sx={linkStyle} data-testid="sales-overdue-back">
        ← {m.nav.overdue}
      </MuiLink>
      <Typography component="h1" variant="h1">
        {detail?.customerName ?? m.overdue.details}
      </Typography>
      {!canRead ? (
        <NoPermissionState testId="sales-overdue-no-permission" m={m} />
      ) : error ? (
        <ErrorState
          testId="sales-overdue-error"
          retryTestId="sales-overdue-retry"
          m={m}
          error={error}
          onRetry={() => setRetry((n) => n + 1)}
        />
      ) : !detail ? (
        <LoadingState m={m} testId="sales-overdue-loading" />
      ) : (
        <>
          {!detail.listed && (
            <Alert severity="info" data-testid="sales-overdue-delisted">
              {t.delisted}
            </Alert>
          )}
          <Card sx={{ p: 2 }} data-testid="sales-overdue-details">
            <KeyValueList
              rows={[
                { label: t.loanId, value: detail.loanId },
                { label: t.asOf, value: formatIstDate(detail.asOfDate) },
                { label: t.amount, value: formatInr(detail.overdueAmountPaise / 100) },
                { label: t.dpd, value: String(detail.dpd) },
                {
                  label: t.edi,
                  value: detail.ediPaise === null ? "—" : formatInr(detail.ediPaise / 100),
                },
                {
                  label: t.principal,
                  value:
                    detail.loanAmountPaise === null ? "—" : formatInr(detail.loanAmountPaise / 100),
                },
                { label: t.lender, value: detail.lender ?? "—" },
                {
                  label: t.disbursed,
                  value: detail.disbursalDate ? formatIstDate(detail.disbursalDate) : "—",
                },
                {
                  label: t.lastPayment,
                  value: detail.lastPaymentDate ? formatIstDate(detail.lastPaymentDate) : "—",
                },
                {
                  label: m.leads.owner,
                  value: `${detail.ownerName} (${detail.ownerEmployeeCode})`,
                },
                { label: m.lead.type, value: m.leads.customerType[detail.customerType] },
                { label: m.joiners.code, value: detail.agentCode ?? "—" },
                { label: m.mobile, value: detail.customerMobile || detail.customerMobileMasked },
                { label: m.lead.alternateMobile, value: detail.alternateMobile ?? "—" },
                { label: m.leads.shop, value: detail.shopName ?? "—" },
                { label: m.lead.address, value: detail.shopAddress },
                { label: m.lead.pincode, value: detail.pincode },
              ]}
            />
            {detail.latitude !== null && detail.longitude !== null && (
              <MuiLink
                sx={linkStyle}
                data-testid="sales-overdue-map"
                target="_blank"
                rel="noopener noreferrer"
                href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${detail.latitude},${detail.longitude}`)}`}
              >
                {m.openInMaps}
              </MuiLink>
            )}
          </Card>
          <OverdueHistory key={m.language} client={client} id={id} m={m} />
        </>
      )}
    </Stack>
  );
}
