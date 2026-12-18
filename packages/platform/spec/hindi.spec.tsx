import { act, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { setLanguage } from "@rd/ui";
import { ConfigErrorScreen, useLanguage } from "../src";
import { describeApiError } from "../src/errors";
import { platformMessages } from "../src/i18n";
import { serviceLabel, serviceLabelsFor } from "../src/service-catalogue";

afterEach(() => act(() => setLanguage("en")));

function ServiceName() {
  const { language } = useLanguage();
  return <p>{serviceLabel("recharge", undefined, language)}</p>;
}

it("renders Hindi text in components once the Hindi pack has loaded", async () => {
  render(
    <>
      <ConfigErrorScreen />
      <ServiceName />
    </>,
  );
  expect(screen.getByText("Recharge")).toBeVisible();
  act(() => setLanguage("hi"));
  expect(await screen.findByRole("button", { name: "पोर्टल दोबारा लोड करें" })).toBeVisible();
  expect(screen.getByText("रीचार्ज")).toBeVisible();
});

it("returns Hindi text from helpers given 'hi'", async () => {
  await platformMessages.load();
  expect(describeApiError(undefined, "hi").message).toBe("कुछ गड़बड़ हुई। फिर से कोशिश करें।");
  expect(describeApiError(undefined).message).toBe("Something went wrong. Please try again.");
  expect(serviceLabelsFor("hi").recharge).toBe("रीचार्ज");
  expect(serviceLabel("recharge", undefined, "hi")).toBe("रीचार्ज");
  expect(serviceLabel("recharge")).toBe("Recharge");
});
