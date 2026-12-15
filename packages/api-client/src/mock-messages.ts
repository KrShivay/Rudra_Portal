const messages: Record<string, string> = {
  RECHARGE_SUCCESS: "Recharge completed.",
  RECHARGE_PENDING: "Recharge is processing. Check Today for the latest status.",
  RECHARGE_FAILED: "Recharge failed.",
  RECHARGE_REVERSED: "Recharge was reversed. Check your wallet for the refund.",
  BBPS_SUCCESS: "Bill payment completed.",
  BBPS_PENDING: "Bill payment is processing. Check Today for the latest status.",
  BBPS_FAILED: "Bill payment failed.",
  BBPS_REVERSED: "Bill payment was reversed. Check your wallet for the refund.",
  BC_SUCCESS: "Transfer completed.",
  BC_PENDING: "Transfer is processing. We will update this status shortly.",
  BC_FAILED: "Transfer failed.",
  BC_REVERSED: "Transfer was reversed. Check your wallet for the refund.",
  AEPS_SUCCESS: "AePS transaction completed.",
  AEPS_PENDING: "AePS transaction is processing. Check the status before trying again.",
  AEPS_FAILED: "AePS transaction failed.",
  AEPS_REVERSED: "AePS transaction was reversed.",
  SETTLEMENT_SUCCESS: "Settlement completed.",
  SETTLEMENT_PENDING: "Settlement is processing. We'll update this when bank details are ready.",
  SETTLEMENT_FAILED: "Settlement failed.",
  SETTLEMENT_REVERSED: "Settlement was reversed. Check your wallet for the refund.",
  CREDIT_SUCCESS: "Credit request approved. Your wallet has been updated.",
  CREDIT_PENDING: "Credit request submitted. We'll update your wallet after it is approved.",
  CREDIT_FAILED: "Credit request could not be completed.",
  UPI_SUCCESS: "UPI collection completed. Your wallet has been credited.",
  UPI_PENDING: "Waiting for the customer to complete the UPI payment.",
  UPI_FAILED: "UPI collection failed.",
  UPI_EXPIRED: "The UPI QR expired before payment was completed.",
  UPI_CANCELLED: "The UPI collection was cancelled.",
  UPI_LATE_REFUNDED: "Payment arrived after the QR expired and was refunded to the customer.",
  UPI_LATE_CREDITED: "Payment arrived after the QR expired and was credited to your wallet.",
  PG_SUCCESS: "Payment completed. View the receipt here or in Today.",
  PG_PENDING: "Payment is processing. Check this screen or Today before trying again.",
  PG_FAILED: "Payment did not complete. Check Today before trying again.",
  PG_EXPIRED: "The payment session expired without confirmation. Check Today before trying again.",
  INSURANCE_SUCCESS: "LIC premium payment completed.",
  INSURANCE_PENDING: "LIC premium payment is processing. Check Today for the latest status.",
  INSURANCE_FAILED: "LIC premium payment failed.",
  CMS_SUCCESS: "Cash collection payment completed.",
  CMS_PENDING: "Cash collection payment is processing. Check Today for the latest status.",
  CMS_FAILED: "Cash collection payment failed.",
  NETWORK_SUCCESS: "Network transfer completed.",
  NETWORK_PENDING: "Network transfer is processing. Check Today for the latest status.",
  NETWORK_FAILED: "Network transfer failed.",
  DEVICE_BOOKING_PENDING: "Device booking is processing. Its status will update shortly.",
  DEVICE_BOOKING_FAILED: "Device booking failed.",
  DEVICE_BOOKING_BOOKED: "Device booked.",
  DEVICE_BOOKING_DISPATCHED: "Device has been dispatched.",
  DEVICE_BOOKING_DELIVERED: "Device has been delivered.",
  DEVICE_BOOKING_CANCELLED: "Device booking was cancelled.",
  DEVICE_BOOKING_REFUNDED: "Device booking was refunded.",
  SUBAGENT_CREATED: "Sub-agent added.",
  SUBAGENT_UPDATED: "Sub-agent details updated.",
};

// Mirrors the BFF outcomeMessage: a failed or reversed result with a known Core
// reason shows the reason text, otherwise the per-service state text.
const reasons: Record<string, string> = {
  INSUFFICIENT_BALANCE:
    "Your wallet balance is too low for this transaction. Add funds and try again.",
  LIMIT_EXCEEDED:
    "This transaction exceeds the allowed limit. Try a smaller amount or try again later.",
  PARTNER_DECLINED:
    "The partner bank or operator declined this request. Check the details or try again later.",
  PARTNER_TIMEOUT:
    "The partner did not respond in time. Check Today for the final status before trying again.",
  PARTNER_REVERSED:
    "The transaction was reversed by the partner and the amount has been returned to your wallet.",
  DEADLINE_EXCEEDED: "This request expired before it could be processed. Try again.",
  CANCELLED: "The request was cancelled.",
};

export function mockOutcomeMessage(
  service: string,
  status: string,
  reasonCode?: string | null,
): string | undefined {
  if ((status === "failed" || status === "reversed") && reasonCode && reasons[reasonCode])
    return reasons[reasonCode];
  return messages[`${service.toUpperCase()}_${status.toUpperCase()}`];
}
