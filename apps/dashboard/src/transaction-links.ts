export function supportHref(reference: string, service: string) {
  return `/support?${new URLSearchParams({ reference, service })}`;
}

export function transactionHref(id: string, service: string) {
  return service === "bc" || service === "aeps"
    ? `/${service === "bc" ? "dmt" : "aeps"}?tab=today&transactionId=${encodeURIComponent(id)}`
    : undefined;
}
