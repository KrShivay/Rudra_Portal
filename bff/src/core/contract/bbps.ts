import type { BbpsBiller, BbpsFetch } from "./schemas.js";

export function validBbpsParams(biller: BbpsBiller, params: Record<string, string>) {
  return (
    Object.keys(params).every((name) => biller.params.some((param) => param.name === name)) &&
    biller.params.every(({ name, required, regex, maxLength, options }) => {
      if (!Object.hasOwn(params, name)) return !required;
      const value = params[name]!;
      if (options?.length && !options.some((option) => option.key === value)) return false;
      return value.length <= maxLength && new RegExp(`^(?:${regex})$`, "u").test(value);
    })
  );
}

export function allowedBbpsAmount(biller: BbpsBiller, amount: number, bill?: BbpsFetch) {
  if (!bill) return !biller.fetchRequired && biller.amountRule === "any";
  if (biller.amountRule === "exact") return amount === bill.amount;
  const minimum = bill.minAmount ?? 1;
  const maximum = bill.maxAmount ?? Number.MAX_SAFE_INTEGER;
  return (
    amount >= minimum &&
    amount <= maximum &&
    (biller.amountRule !== "partial" || amount <= bill.amount)
  );
}
