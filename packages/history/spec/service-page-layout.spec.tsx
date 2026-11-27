import type { ListReportApiResponse } from "@rd/api-client";
import { screen, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { expect, it } from "vitest";
import { apiUrl, server, show, signIn } from "./harness";
import { ServicePageLayout } from "../src";

it("renders the form and rules without a repeated wallet balance or wallet loading gate", async () => {
  await signIn();
  server.use(
    http.get(apiUrl + "/v1/reports", () =>
      HttpResponse.json<ListReportApiResponse>({
        service: "bc",
        items: [],
        nextCursor: null,
        counts: { success: 0, pending: 0, failed: 0, reversed: 0 },
      }),
    ),
  );
  show(
    <ServicePageLayout
      service="bc"
      form={<p>Transfer form</p>}
      rules={[["Daily remaining", "₹1,000.00"]]}
    />,
  );
  expect(screen.getByText("Transfer form")).toBeVisible();
  expect(screen.queryByRole("status", { name: "Loading service overview" })).toBeNull();
  const panel = within(await screen.findByRole("region", { name: "Service overview" }));
  expect(panel.queryByText("Available balance")).toBeNull();
  expect(panel.getByText("Daily remaining")).toBeVisible();
});

it("renders only the form when the context is hidden", () => {
  show(<ServicePageLayout service="bc" form={<p>Transfer form</p>} showContext={false} />);
  expect(screen.getByText("Transfer form")).toBeVisible();
  expect(screen.queryByRole("region", { name: "Service overview" })).toBeNull();
  expect(screen.queryByRole("status")).toBeNull();
});
