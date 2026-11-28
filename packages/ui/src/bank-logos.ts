// eslint-disable-next-line @typescript-eslint/triple-slash-reference -- Include the asset declaration when apps compile UI source.
/// <reference path="./assets.d.ts" />

import AIRP from "./assets/banks/AIRP.svg";
import AUBL from "./assets/banks/AUBL.svg";
import BARB from "./assets/banks/BARB.svg";
import BDBL from "./assets/banks/BDBL.svg";
import BKID from "./assets/banks/BKID.png";
import CBIN from "./assets/banks/CBIN.png";
import CIUB from "./assets/banks/CIUB.svg";
import CNRB from "./assets/banks/CNRB.svg";
import CSBK from "./assets/banks/CSBK.svg";
import DCBL from "./assets/banks/DCBL.svg";
import DLXB from "./assets/banks/DLXB.svg";
import ESFB from "./assets/banks/ESFB.svg";
import ESMF from "./assets/banks/ESMF.svg";
import FDRL from "./assets/banks/FDRL.svg";
import FINO from "./assets/banks/FINO.svg";
import HDFC from "./assets/banks/HDFC.svg";
import IBKL from "./assets/banks/IBKL.svg";
import ICIC from "./assets/banks/ICIC.svg";
import IDFB from "./assets/banks/IDFB.svg";
import IDIB from "./assets/banks/IDIB.svg";
import INDB from "./assets/banks/INDB.svg";
import IOBA from "./assets/banks/IOBA.svg";
import IPOS from "./assets/banks/IPOS.svg";
import JAKA from "./assets/banks/JAKA.svg";
import JIOP from "./assets/banks/JIOP.svg";
import JSFB from "./assets/banks/JSFB.png";
import KARB from "./assets/banks/KARB.svg";
import KKBK from "./assets/banks/KKBK.svg";
import KVBL from "./assets/banks/KVBL.svg";
import MAHB from "./assets/banks/MAHB.png";
import NTBL from "./assets/banks/NTBL.png";
import PSIB from "./assets/banks/PSIB.svg";
import PUNB from "./assets/banks/PUNB.svg";
import PYTM from "./assets/banks/PYTM.svg";
import RATN from "./assets/banks/RATN.png";
import SBIN from "./assets/banks/SBIN.svg";
import SIBL from "./assets/banks/SIBL.svg";
import SURY from "./assets/banks/SURY.svg";
import TMBL from "./assets/banks/TMBL.svg";
import UBIN from "./assets/banks/UBIN.svg";
import UCBA from "./assets/banks/UCBA.svg";
import UJVN from "./assets/banks/UJVN.svg";
import UTIB from "./assets/banks/UTIB.svg";
import YESB from "./assets/banks/YESB.svg";

export type BankLogoEntry = {
  readonly code: string;
  readonly file: string;
  readonly match: RegExp;
};

/**
 * Registry of the 44 bundled bank logos. Matching checks the bank name first
 * (excluding Gramin / Co-operative / Sahakari / Urban banks that reuse a
 * sponsor's IFSC prefix) and, when an IFSC or 4-letter prefix is given,
 * requires its first 4 letters to match `code`.
 */
export const BANK_LOGOS: readonly BankLogoEntry[] = [
  { code: "AIRP", file: AIRP, match: /\bairtel\s+payments?\s+bank\b|\bairtel\s+bank\b/i },
  { code: "AUBL", file: AUBL, match: /\bau\s+small\s+finance\s+bank\b|\bau\s+(?:bank|sfb)\b/i },
  { code: "BARB", file: BARB, match: /^(?:the\s+)?bank\s+of\s+baroda\b|\bbob\b/i },
  { code: "BDBL", file: BDBL, match: /\bbandhan(?:\s+bank)?\b/i },
  { code: "BKID", file: BKID, match: /^(?:the\s+)?bank\s+of\s+india\b|\bboi\b/i },
  { code: "CBIN", file: CBIN, match: /^(?:the\s+)?central\s+bank\s+of\s+india\b|\bcbi\b/i },
  { code: "CIUB", file: CIUB, match: /^(?:the\s+)?city\s+union\s+bank\b|\bcub\b/i },
  { code: "CNRB", file: CNRB, match: /^(?:the\s+)?canara\s+bank\b|\bcanara\b/i },
  { code: "CSBK", file: CSBK, match: /\b(?:csb\s+bank|catholic\s+syrian\s+bank|csb)\b/i },
  { code: "DCBL", file: DCBL, match: /\b(?:dcb\s+bank|development\s+credit\s+bank|dcb)\b/i },
  { code: "DLXB", file: DLXB, match: /\bdhana?l(?:ax|aksh)mi\s+bank\b/i },
  {
    code: "ESFB",
    file: ESFB,
    match: /\bequitas\s+(?:small\s+finance\s+)?bank\b|\bequitas\s+sfb\b/i,
  },
  { code: "ESMF", file: ESMF, match: /\besaf\s+(?:small\s+finance\s+)?bank\b|\besaf\s+sfb\b/i },
  { code: "FDRL", file: FDRL, match: /\bfederal\s+bank\b/i },
  { code: "FINO", file: FINO, match: /\bfino\s+(?:payments?\s+)?bank\b/i },
  { code: "HDFC", file: HDFC, match: /\bhdfc\b/i },
  {
    code: "IBKL",
    file: IBKL,
    match: /\bidbi\b|\bindustrial\s+development\s+bank\s+of\s+india\b/i,
  },
  { code: "ICIC", file: ICIC, match: /\bicici\b/i },
  { code: "IDFB", file: IDFB, match: /\bidfc(?:\s+first)?(?:\s+bank)?\b/i },
  { code: "IDIB", file: IDIB, match: /^(?:the\s+)?indian\s+bank\b/i },
  { code: "INDB", file: INDB, match: /\bindusind\b/i },
  { code: "IOBA", file: IOBA, match: /^(?:the\s+)?indian\s+overseas\s+bank\b|\biob\b/i },
  { code: "IPOS", file: IPOS, match: /\bindia\s+post\s+payments?\s+bank\b|\bippb\b/i },
  {
    code: "JAKA",
    file: JAKA,
    match: /\b(?:jammu\s*(?:and|&)\s*kashmir\s+bank|j\s*&\s*k\s+bank|jkb)\b/i,
  },
  { code: "JIOP", file: JIOP, match: /\bjio\s+payments?\s+bank\b/i },
  { code: "JSFB", file: JSFB, match: /\bjana\s+(?:small\s+finance\s+)?bank\b|\bjana\s+sfb\b/i },
  { code: "KARB", file: KARB, match: /^(?:the\s+)?karnataka\s+bank\b/i },
  { code: "KKBK", file: KKBK, match: /\bkotak(?:\s+mahindra)?(?:\s+bank)?\b/i },
  { code: "KVBL", file: KVBL, match: /\bkarur\s+vysya\s+bank\b|\bkvb\b/i },
  { code: "MAHB", file: MAHB, match: /^(?:the\s+)?bank\s+of\s+maharashtra\b|\bbom\b/i },
  { code: "NTBL", file: NTBL, match: /^(?:the\s+)?nainital\s+bank\b/i },
  { code: "PSIB", file: PSIB, match: /\bpunjab\s*(?:&|and)\s*sind\s+bank\b|\bpsb\b/i },
  { code: "PUNB", file: PUNB, match: /\bpunjab\s+national\s+bank\b|\bpnb\b/i },
  { code: "PYTM", file: PYTM, match: /\bpaytm\s+(?:payments?\s+)?bank\b/i },
  { code: "RATN", file: RATN, match: /\b(?:rbl|ratnakar)\s+bank\b|\brbl\b/i },
  { code: "SBIN", file: SBIN, match: /^(?:the\s+)?state\s+bank\s+of\s+india\b|\bsbi\b/i },
  { code: "SIBL", file: SIBL, match: /^(?:the\s+)?south\s+indian\s+bank\b|\bsib\b/i },
  {
    code: "SURY",
    file: SURY,
    match: /\bsuryoday\s+(?:small\s+finance\s+)?bank\b|\bsuryoday\s+sfb\b/i,
  },
  { code: "TMBL", file: TMBL, match: /\btamilnadu?\s+mercantile\s+bank\b|\btmb\b/i },
  { code: "UBIN", file: UBIN, match: /^(?:the\s+)?union\s+bank(?:\s+of\s+india)?\b/i },
  { code: "UCBA", file: UCBA, match: /\buco\s+bank\b|\bunited\s+commercial\s+bank\b|\buco\b/i },
  {
    code: "UJVN",
    file: UJVN,
    match: /\bujjivan\s+(?:small\s+finance\s+)?bank\b|\bujjivan\s+sfb\b/i,
  },
  { code: "UTIB", file: UTIB, match: /\baxis(?:\s+bank)?\b|\buti\s+bank\b/i },
  { code: "YESB", file: YESB, match: /\byes\s+bank\b/i },
];

const EXCLUDED_BANK_NAME = /\b(?:gramin|grameena?|co[-\s]?op(?:erative)?|saha?kari|urban)\b/i;

/**
 * Look up a bank logo URL by bank name and optional IFSC / 4-letter prefix / numeric AePS IIN.
 * Never returns a sponsor logo for regional rural or co-operative banks.
 */
export function bankLogoUrl(
  name?: string | null,
  code?: string | null,
  registry: readonly BankLogoEntry[] = BANK_LOGOS,
): string | undefined {
  if (!name) return undefined;
  const normalizedName = name.trim().replace(/\s+/g, " ");
  if (!normalizedName || EXCLUDED_BANK_NAME.test(normalizedName)) return undefined;

  const trimmedCode = code?.trim().toUpperCase();
  let ifscPrefix: string | undefined;
  if (trimmedCode && !/^\d+$/.test(trimmedCode)) {
    if (!/^[A-Z]{4}/.test(trimmedCode)) return undefined;
    ifscPrefix = trimmedCode.slice(0, 4);
  }

  return registry.find(
    (entry) => (!ifscPrefix || entry.code === ifscPrefix) && entry.match.test(normalizedName),
  )?.file;
}
