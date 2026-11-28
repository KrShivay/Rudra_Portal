import { useListLicPaymentsQuery } from "@rd/api-client";
import { PaymentReports, type PaymentReportColumn } from "@rd/history";
import { Button, formatIst, StatusBadge } from "@rd/ui";
import { money, statusLabels, type Payment } from "./payment";
import { PaymentResult } from "./PaymentResult";

const statuses = (Object.entries(statusLabels) as Array<[Payment["status"], string]>).map(
  ([value, label]) => ({ value, label }),
);

const columns: readonly PaymentReportColumn<Payment>[] = [
  { key: "createdAt", label: "Created", render: (payment) => formatIst(payment.createdAt) },
  { key: "policyNumber", label: "Policy number", render: (payment) => payment.policyNumber },
  { key: "amount", label: "Premium", align: "right", render: (payment) => money(payment.amount) },
  { key: "fee", label: "Fee", align: "right", render: (payment) => money(payment.fee) },
  { key: "total", label: "Total debit", align: "right", render: (payment) => money(payment.total) },
  { key: "status", label: "Status", render: (payment) => <StatusBadge status={payment.status} /> },
  { key: "providerRef", label: "LIC reference", render: (payment) => payment.providerRef ?? "—" },
];

export function LicReports() {
  return (
    <PaymentReports
      title="Today’s LIC payments"
      tableLabel="LIC payment reports"
      statuses={statuses}
      columns={columns}
      useQuery={useListLicPaymentsQuery}
      renderAction={(payment, open) => (
        <Button onClick={() => open(payment)}>
          {payment.status === "success" ? "Invoice" : "Details"}
        </Button>
      )}
      renderDetail={(selected, { close, refetch }) => (
        <PaymentResult
          initial={selected}
          invoice={selected.status === "success"}
          onClose={() => {
            close();
            refetch();
          }}
        />
      )}
    />
  );
}
