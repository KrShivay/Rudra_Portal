import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { BANK_LOGOS, BankMark, ThemeProvider, bankLogoUrl } from "../src/index";

const CANONICAL_BANKS: ReadonlyArray<readonly [code: string, name: string]> = [
  ["AIRP", "Airtel Payments Bank"],
  ["AUBL", "AU Small Finance Bank"],
  ["BARB", "Bank of Baroda"],
  ["BDBL", "Bandhan Bank"],
  ["BKID", "Bank of India"],
  ["CBIN", "Central Bank of India"],
  ["CIUB", "City Union Bank"],
  ["CNRB", "Canara Bank"],
  ["CSBK", "CSB Bank"],
  ["DCBL", "DCB Bank"],
  ["DLXB", "Dhanlaxmi Bank"],
  ["ESFB", "Equitas Small Finance Bank"],
  ["ESMF", "ESAF Small Finance Bank"],
  ["FDRL", "Federal Bank"],
  ["FINO", "Fino Payments Bank"],
  ["HDFC", "HDFC Bank"],
  ["IBKL", "IDBI Bank"],
  ["ICIC", "ICICI Bank"],
  ["IDFB", "IDFC First Bank"],
  ["IDIB", "Indian Bank"],
  ["INDB", "IndusInd Bank"],
  ["IOBA", "Indian Overseas Bank"],
  ["IPOS", "India Post Payments Bank"],
  ["JAKA", "Jammu and Kashmir Bank"],
  ["JIOP", "Jio Payments Bank"],
  ["JSFB", "Jana Small Finance Bank"],
  ["KARB", "Karnataka Bank"],
  ["KKBK", "Kotak Mahindra Bank"],
  ["KVBL", "Karur Vysya Bank"],
  ["MAHB", "Bank of Maharashtra"],
  ["NTBL", "Nainital Bank"],
  ["PSIB", "Punjab & Sind Bank"],
  ["PUNB", "Punjab National Bank"],
  ["PYTM", "Paytm Payments Bank"],
  ["RATN", "RBL Bank"],
  ["SBIN", "State Bank of India"],
  ["SIBL", "South Indian Bank"],
  ["SURY", "Suryoday Small Finance Bank"],
  ["TMBL", "Tamilnad Mercantile Bank"],
  ["UBIN", "Union Bank of India"],
  ["UCBA", "UCO Bank"],
  ["UJVN", "Ujjivan Small Finance Bank"],
  ["UTIB", "Axis Bank"],
  ["YESB", "Yes Bank"],
];

const VARIANT_SPELLINGS: ReadonlyArray<readonly [name: string, code: string]> = [
  ["STATE BANK OF INDIA", "SBIN"],
  ["SBI", "SBIN"],
  ["ICICI BANK LIMITED", "ICIC"],
  ["Axis Bank", "UTIB"],
  ["AXIS BANK", "UTIB"],
  ["IDFC First Bank Ltd", "IDFB"],
  ["INDIA POST PAYMENT BANK", "IPOS"],
  ["J&K Bank", "JAKA"],
  ["Jammu and Kashmir Bank", "JAKA"],
  ["CATHOLIC SYRIAN BANK", "CSBK"],
  ["CSB Bank", "CSBK"],
  ["DEVELOPMENT CREDIT BANK", "DCBL"],
  ["DCB Bank", "DCBL"],
  ["The Federal Bank Ltd.", "FDRL"],
  ["Dhanlaxmi Bank", "DLXB"],
  ["Dhanalakshmi Bank", "DLXB"],
  ["Ratnakar Bank", "RATN"],
  ["RBL Bank Limited", "RATN"],
  ["Bank of India", "BKID"],
  ["Indian Bank", "IDIB"],
  ["South Indian Bank", "SIBL"],
  ["Indian Overseas Bank", "IOBA"],
  ["Union Bank of India", "UBIN"],
  ["City Union Bank", "CIUB"],
];

const EXCLUDED_BANKS: ReadonlyArray<readonly [name: string, code: string | null]> = [
  ["Chhattisgarh Rajya Gramin Bank", "SBIN0001234"],
  ["Assam Gramin Vikash Bank", "PUNB0001234"],
  ["Karnataka Vikas Grameena Bank", "SBIN0001234"],
  ["Bangalore City Coop Bank", "INDB0001234"],
  ["Fictional Cooperative Bank", "HDFC0001234"],
  ["Cosmos Co-operative Bank", "COSB0000001"],
  ["Janata Sahakari Bank", "JSBP0000001"],
  ["Nagar Urban Co-operative Bank", "HDFC0000001"],
  ["SBI Gramin Bank", "SBIN0001234"],
  ["HDFC Urban Bank", "HDFC0001234"],
  ["Chhattisgarh Rajya Gramin Bank", null],
];

const PREFIX_MISMATCHES: ReadonlyArray<readonly [name: string, code: string]> = [
  ["State Bank of India", "HDFC0001234"],
  ["HDFC Bank", "ICIC"],
  ["Axis Bank", "SBIN0000001"],
  ["ICICI Bank Ltd", "AB"],
];

const entryFor = (code: string) => BANK_LOGOS.find((entry) => entry.code === code);

it("renders two-letter decorative initials ignoring filler words", () => {
  const { container } = render(
    <ThemeProvider>
      <BankMark name="South Inland Bank" />
      <BankMark name="First Example Bank Ltd." size="medium" />
      <BankMark name="Acorn Bank" />
      <BankMark name="Fictional Cooperative Bank" />
    </ThemeProvider>,
  );
  expect(screen.getByText("SI")).toHaveAttribute("aria-hidden", "true");
  expect(screen.getByText("FE")).toHaveAttribute("aria-hidden", "true");
  expect(screen.getByText("AC")).toHaveAttribute("aria-hidden", "true");
  expect(screen.getByText("FC")).toHaveAttribute("aria-hidden", "true");
  expect(container.querySelectorAll("img")).toHaveLength(0);
});

describe("bank logo matching", () => {
  it("contains all 44 unique bank entries", () => {
    expect(BANK_LOGOS).toHaveLength(44);
    expect(new Set(BANK_LOGOS.map((entry) => entry.code)).size).toBe(44);
    expect(CANONICAL_BANKS.map(([code]) => code).sort()).toEqual(
      BANK_LOGOS.map((entry) => entry.code).sort(),
    );
  });

  it.each(CANONICAL_BANKS)(
    "matches canonical bank %s (%s) by name alone, matching IFSC/prefix, and numeric IIN",
    (code, name) => {
      const expected = entryFor(code)?.file;
      expect(expected).toBeTruthy();
      expect(bankLogoUrl(name)).toBe(expected);
      expect(bankLogoUrl(name, null)).toBe(expected);
      expect(bankLogoUrl(name, `${code}0001234`)).toBe(expected);
      expect(bankLogoUrl(name, code.toLowerCase())).toBe(expected);
      expect(bankLogoUrl(name, "508534")).toBe(expected);
    },
  );

  it.each(VARIANT_SPELLINGS)("matches common bank spelling %j to %s", (name, code) => {
    const expected = entryFor(code)?.file;
    expect(expected).toBeTruthy();
    expect(bankLogoUrl(name)).toBe(expected);
    expect(bankLogoUrl(name, `${code}0000001`)).toBe(expected);
  });

  it.each(EXCLUDED_BANKS)(
    "returns no logo for Gramin/co-op/sahakari/urban bank %j (even with code %j)",
    (name, code) => {
      expect(bankLogoUrl(name, code)).toBeUndefined();
      const { container } = render(
        <ThemeProvider>
          <BankMark name={name} code={code ?? null} />
        </ThemeProvider>,
      );
      expect(container.querySelector("img")).toBeNull();
    },
  );

  it.each(PREFIX_MISMATCHES)(
    "returns no logo when IFSC prefix mismatches (%j with %j)",
    (name, code) => {
      expect(bankLogoUrl(name, code)).toBeUndefined();
    },
  );
});

it("renders matched bank logo and falls back to initials on image error", () => {
  const expected = entryFor("ICIC")!.file;
  const { container } = render(
    <ThemeProvider>
      <BankMark name="ICICI Bank Ltd" code="ICIC0001234" size="medium" />
    </ThemeProvider>,
  );
  const img = container.querySelector("img");
  expect(img).not.toBeNull();
  expect(img).toHaveAttribute("src", expected);
  expect(img).toHaveAttribute("alt", "");

  fireEvent.error(img!);
  expect(container.querySelector("img")).toBeNull();
  expect(screen.getByText("IC")).toHaveAttribute("aria-hidden", "true");
});
