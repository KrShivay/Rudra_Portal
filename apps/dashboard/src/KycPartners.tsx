import { Link } from "react-router-dom";
import { useListPartnerKycQuery } from "@rd/api-client";
import { Button, Panel, Stack, StatusBadge, Typography } from "@rd/ui";
import { formatDateTime } from "./ist";

const labels = {
  not_started: "Not started",
  in_progress: "In progress",
  rejected: "Rejected",
} as const;

// Shown only to distributors: BFF answers 403 for everyone else, so the section stays hidden.
export function KycPartners() {
  const partners = useListPartnerKycQuery({ limit: 25 });
  if (!partners.data) return null;
  return (
    <Panel title="Partner KYC" description="Agents you manage whose KYC is not finished.">
      {partners.data.items.length === 0 ? (
        <Typography color="text.secondary">No partner KYC is pending.</Typography>
      ) : (
        <Stack component="ul" spacing={1.5} sx={{ listStyle: "none", m: 0, p: 0 }}>
          {partners.data.items.map((item) => (
            <Stack
              component="li"
              key={item.id}
              direction="row"
              justifyContent="space-between"
              alignItems="flex-start"
              gap={2}
              flexWrap="wrap"
            >
              <div>
                <Typography fontWeight={700}>{item.name}</Typography>
                <Typography variant="caption" color="text.secondary" component="div">
                  {item.mobileMasked} · Updated {formatDateTime(item.updatedAt)}
                </Typography>
                {item.reason && (
                  <Typography variant="caption" color="error" component="div">
                    {item.reason.message}
                  </Typography>
                )}
              </div>
              <Stack direction="row" alignItems="center" gap={1}>
                <StatusBadge
                  status={item.status === "rejected" ? "failed" : "pending"}
                  label={labels[item.status]}
                />
                <Button
                  data-testid="kyc-partner-view"
                  component={Link}
                  to={`/kyc/partners/${item.id}`}
                  size="small"
                  aria-label={`View KYC record of ${item.name}`}
                >
                  View
                </Button>
              </Stack>
            </Stack>
          ))}
        </Stack>
      )}
    </Panel>
  );
}
