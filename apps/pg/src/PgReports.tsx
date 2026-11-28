import { Link } from "react-router-dom";
import { useListPgPaymentsQuery } from "@rd/api-client";
import { PaymentReports, type PaymentReportColumn } from "@rd/history";
import { Button, formatIst, StatusBadge } from "@rd/ui";
import { destinationLabel, methodLabel, money, statuses, type Payment } from "./pg";
import { PgReceipt } from "./PgReceipt";

const statusOptions = (
  Object.entries(statuses) as Array<[Payment["status"], (typeof statuses)[Payment["status"]]]>
).map(([value, entry]) => ({ value, label: entry.label }));

const columns: readonly PaymentReportColumn<Payment>[] = [
  { key: "createdAt", label: "Created", render: (payment) => formatIst(payment.createdAt) },
  { key: "method", label: "Method", render: (payment) => methodLabel(payment) },
  { key: "destination", label: "Destination", render: (payment) => destinationLabel(payment) },
  { key: "amount", label: "Amount", align: "right", render: (payment) => money(payment.amount) },
  { key: "fee", label: "Fee", align: "right", render: (payment) => money(payment.fee) },
  {
    key: "settlementAmount",
    label: "Net settlement",
    align: "right",
    render: (payment) => money(payment.settlementAmount),
  },
  {
    key: "status",
    label: "Status",
    render: (payment) => (
      <StatusBadge status={statuses[payment.status].badge} label={statuses[payment.status].label} />
    ),
  },
  {
    key: "providerRef",
    label: "Gateway reference",
    render: (payment) => payment.providerRef ?? "—",
  },
];

export function PgReports() {
  return (
    <PaymentReports
      title="Today's payments"
      tableLabel="Card payment reports"
      statuses={statusOptions}
      columns={columns}
      useQuery={useListPgPaymentsQuery}
      renderAction={(payment, open) =>
        payment.status === "success" ? (
          <Button onClick={() => open(payment)}>Invoice</Button>
        ) : (
          <Button component={Link} to={`/pg/return?id=${payment.id}`}>
            Details
          </Button>
        )
      }
      renderDetail={(selected, { close }) => <PgReceipt payment={selected} onClose={close} />}
    />
  );
}
