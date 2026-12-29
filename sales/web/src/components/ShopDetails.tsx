import { Box, Card, Link as MuiLink, Stack, Typography } from "@mui/material";
import OpenInNewOutlined from "@mui/icons-material/OpenInNewOutlined";
import { KeyValueList } from "@rd/ui";
import type { Client } from "../api";
import type {
  SalesJoinersDetailApiResponse,
  SalesLeadsDetailApiResponse,
} from "../api/generated-api";
import type { Messages } from "../messages";
import { formatIstDateTime } from "../time";
import { Photo } from "./Photo";

export function ShopDetails({
  lead,
  client,
  m,
  canReadLead,
}: {
  lead: SalesLeadsDetailApiResponse | SalesJoinersDetailApiResponse;
  client: Client;
  m: Messages;
  canReadLead: boolean;
}) {
  const isJoiner = "leadId" in lead;
  const leadId = isJoiner ? lead.leadId : lead.id;
  const prefix = isJoiner ? "sales-joiner" : "sales-lead";
  return (
    <>
      {canReadLead && lead.shopPhotoFileId && (
        <Card sx={{ p: 2 }} component="section" aria-labelledby={prefix + "-photo-heading"}>
          <Stack spacing={1.5}>
            <Typography id={prefix + "-photo-heading"} component="h2" variant="h2">
              {m.lead.photoHeading}
            </Typography>
            <Photo
              id={leadId}
              load={client.leadPhoto}
              m={m}
              testId={prefix + "-photo"}
              alt={isJoiner ? m.lead.photoHeading : m.lead.photoAlt}
            />
          </Stack>
        </Card>
      )}
      <Card sx={{ p: 2 }} component="section" aria-labelledby={prefix + "-details-heading"}>
        <Stack spacing={1.5}>
          <Typography id={prefix + "-details-heading"} component="h2" variant="h2">
            {isJoiner ? m.joiners.details : m.lead.detailsHeading}
          </Typography>
          <KeyValueList
            rows={[
              { label: m.leads.customer, value: lead.customerName },
              { label: m.leads.shop, value: lead.shopName },
              { label: m.lead.type, value: m.leads.customerType[lead.customerType] },
              { label: m.lead.outcome, value: m.leads.outcome[lead.outcome] },
              ...(isJoiner
                ? [
                    { label: m.joiners.code, value: lead.agentCode ?? "—" },
                    {
                      label: m.status,
                      value: lead.agentStatus === "active" ? m.active : m.joiners.blocked,
                    },
                    { label: m.joiners.approved, value: formatIstDateTime(lead.approvedAt) },
                    {
                      label: m.joiners.lastVisit,
                      value: lead.lastVisitAt
                        ? formatIstDateTime(lead.lastVisitAt)
                        : m.joiners.never,
                    },
                  ]
                : [{ label: m.status, value: m.leads.leadStatus[lead.status] }]),
              { label: m.leads.rmn, value: lead.rmn },
              ...(lead.alternateMobile
                ? [{ label: m.lead.alternateMobile, value: lead.alternateMobile }]
                : []),
              ...(lead.email ? [{ label: m.lead.email, value: lead.email }] : []),
              {
                label: m.leads.owner,
                value: `${lead.ownerName} (${lead.ownerEmployeeCode})`,
              },
              {
                label: m.lead.businessType,
                value: lead.businessTypeLabel || lead.businessType,
              },
              {
                label: m.lead.businessPotential,
                value: lead.businessPotentialLabel || lead.businessPotential,
              },
              ...(lead.productsInterestedLabels.length > 0
                ? [
                    {
                      label: m.lead.productsInterested,
                      value: lead.productsInterestedLabels.join(", "),
                    },
                  ]
                : []),
              ...(lead.competitor ? [{ label: m.lead.competitor, value: lead.competitor }] : []),
              ...(lead.remarks ? [{ label: m.lead.remarks, value: lead.remarks }] : []),
              { label: m.leads.formSubmitted, value: formatIstDateTime(lead.formSubmittedAt) },
              ...(lead.nextVisitAt
                ? [{ label: m.leads.nextVisit, value: formatIstDateTime(lead.nextVisitAt) }]
                : []),
              ...(lead.kycSubmittedAt
                ? [
                    {
                      label: m.leads.kycSubmitted,
                      value: formatIstDateTime(lead.kycSubmittedAt),
                    },
                  ]
                : []),
              { label: m.leads.createdAt, value: formatIstDateTime(lead.createdAt) },
              { label: m.leads.updatedAt, value: formatIstDateTime(lead.updatedAt) },
            ]}
          />
        </Stack>
      </Card>

      <Card sx={{ p: 2 }} component="section" aria-labelledby={prefix + "-location-heading"}>
        <Stack spacing={1.5}>
          <Typography id={prefix + "-location-heading"} component="h2" variant="h2">
            {m.lead.locationHeading}
          </Typography>
          <KeyValueList
            rows={[
              { label: m.lead.address, value: lead.shopAddress },
              { label: m.lead.city, value: lead.city },
              { label: m.lead.district, value: lead.district },
              { label: m.lead.state, value: lead.state },
              { label: m.lead.pincode, value: lead.pincode },
              {
                label: m.lead.coordinates,
                value: `${lead.latitude.toFixed(6)}, ${lead.longitude.toFixed(6)}`,
              },
              {
                label: m.member.accuracy,
                value: `${Math.round(lead.accuracyM)} ${m.member.meters}`,
              },
              { label: m.lead.fixTime, value: formatIstDateTime(lead.locationFixAt) },
            ]}
          />
          <Box>
            <MuiLink
              href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
                `${lead.latitude},${lead.longitude}`,
              )}`}
              target="_blank"
              rel="noopener noreferrer"
              data-testid={prefix + "-map-link"}
              sx={{ minHeight: 44, display: "inline-flex", alignItems: "center", gap: 0.5 }}
            >
              {m.openInMaps}
              <OpenInNewOutlined fontSize="small" />
            </MuiLink>
          </Box>
        </Stack>
      </Card>
    </>
  );
}
