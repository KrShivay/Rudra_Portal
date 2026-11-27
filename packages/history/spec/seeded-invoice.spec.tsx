import type { ListReportApiResponse } from "@rd/api-client";
import { screen, within } from "@testing-library/react";
import { apiUrl, show, signIn } from "./harness";
import { expect, it, vi } from "vitest";
import { InvoiceDialog } from "../src";

it.each([
  ["recharge", "Recharge receipt", "number"],
  ["bbps", "Bill payment receipt", "account"],
  ["bc", "Money transfer receipt", "accountNumber"],
  ["aeps", "AePS cash withdrawal receipt", "customerMobile"],
] as const)(
  "renders the receipt for a seeded %s report row",
  async (service, title, numberField) => {
    const now = Date.now();
    const day = (offset: number) =>
      new Date(now + 330 * 60_000 + offset).toISOString().slice(0, 10);
    await signIn();
    const query = new URLSearchParams({
      service,
      state: "success",
      from: day(-86_400_000),
      to: day(86_400_000),
    });
    const response = await fetch(`${apiUrl}/v1/reports?${query}`);
    expect(response.status).toBe(200);
    const { items } = (await response.json()) as ListReportApiResponse;
    expect(items[0]).toMatchObject({ service, state: "success" });
    const row = items[0]!;

    show(<InvoiceDialog service={service} id={row.id} onClose={vi.fn()} />);
    const receipt = within(await screen.findByRole("article", { name: title }));
    expect(receipt.getByText(row[numberField]!)).toBeVisible();
    expect(receipt.getByText(row.reference!)).toBeVisible();
  },
);
