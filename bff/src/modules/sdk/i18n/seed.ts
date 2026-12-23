import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { and, eq } from "drizzle-orm";
import { loadConfig } from "../../../platform/config.js";
import { createDatabase } from "../../../platform/db.js";
import { messages as catalogueMessages } from "../../../platform/messages/catalogue.js";
import { sha256Hex } from "../auth.js";
import { i18nLocales, i18nPacks } from "../schema.js";
import { PORTAL_SEED_EN, PORTAL_SEED_HI } from "./portal-seed.js";

interface SeedLocale {
  tag: string;
  englishName: string;
  nativeName: string;
  script: string;
  direction: "ltr" | "rtl";
  fallbackChain: string[];
  minCompleteness: number;
  status: "draft" | "enabled" | "disabled";
}

const SEED_LOCALES: readonly SeedLocale[] = [
  {
    tag: "en",
    englishName: "English",
    nativeName: "English",
    script: "Latn",
    direction: "ltr",
    fallbackChain: [],
    minCompleteness: 100,
    status: "enabled",
  },
  {
    tag: "hi",
    englishName: "Hindi",
    nativeName: "हिन्दी",
    script: "Deva",
    direction: "ltr",
    fallbackChain: ["en"],
    minCompleteness: 80,
    status: "enabled",
  },
];

/** @public Read as text by scripts/check-i18n-keys.mjs. */
export const SEED_CHROME_EN: Record<string, string> = {
  "sdk.chrome.continue": "Continue",
  "sdk.chrome.back": "Back",
  "sdk.chrome.cancel": "Cancel",
  "sdk.chrome.close": "Close",
  "sdk.chrome.retry": "Try again",
  "sdk.chrome.copy": "Copy",
  "sdk.chrome.copied": "Copied",
  "sdk.chrome.loading": "Loading...",
  "sdk.chrome.typeInEnglish": "Type in English",
  "sdk.chrome.permission.allow": "Continue",
  "sdk.chrome.permission.openSettings": "Open settings",
  "sdk.chrome.permission.deniedTitle": "Permission required",
  "sdk.chrome.permission.deniedBody": "Please allow the requested permission to continue.",
  "sdk.chrome.permission.permanentlyDeniedBody":
    "Permission was permanently denied. Enable it in app settings and return here.",
  "sdk.chrome.outcome.successTitle": "Completed",
  "sdk.chrome.outcome.pendingTitle": "Pending",
  "sdk.chrome.outcome.failedTitle": "Request failed",
  "sdk.chrome.outcome.reversedTitle": "Reversed",
  "sdk.attendance.error.mocked": "Mock location detected. Turn off any fake-GPS app and try again.",
  "sdk.attendance.error.outsideGeofence": "You are outside the allowed attendance area.",
  "sdk.attendance.error.locationStale":
    "Your location is missing or out of date. Get a fresh location and try again.",
  "sdk.attendance.error.retakeSelfie": "The selfie could not be verified. Please retake it.",
  "sdk.attendance.freshLocation": "Get fresh location",
  "sdk.attendance.retakeSelfie": "Retake selfie",
  "sdk.attendance.recorded": "Your attendance has been recorded.",
  "sdk.attendance.alreadyRecorded": "Attendance is already recorded.",
  "sdk.attendance.atTime": "at {time}",
  "sdk.attendance.doneTitle": "Attendance already marked",
  "sdk.attendance.doneToday": "You have already checked in and checked out today.",
  "sdk.attendance.checkInTime": "Check-in",
  "sdk.attendance.checkOutTime": "Check-out",
  "sdk.attendance.done": "Done",
};

// Reuses onboarding-sdk Hindi wording where available (rd_onboarding_strings.xml).
export const SEED_CHROME_HI: Record<string, string> = {
  "sdk.chrome.continue": "आगे बढ़ें",
  "sdk.chrome.back": "पीछे जाएँ",
  "sdk.chrome.cancel": "रद्द करें",
  "sdk.chrome.close": "बंद करें",
  "sdk.chrome.retry": "फिर कोशिश करें",
  "sdk.chrome.copy": "कॉपी करें",
  "sdk.chrome.copied": "कॉपी हो गया",
  "sdk.chrome.loading": "लोड हो रहा है...",
  "sdk.chrome.typeInEnglish": "कृपया अंग्रेज़ी में लिखें",
  "sdk.chrome.permission.allow": "आगे बढ़ें",
  "sdk.chrome.permission.openSettings": "सेटिंग्स खोलें",
  "sdk.chrome.permission.deniedTitle": "अनुमति आवश्यक है",
  "sdk.chrome.permission.deniedBody": "आगे बढ़ने के लिए कृपया आवश्यक अनुमति दें।",
  "sdk.chrome.permission.permanentlyDeniedBody":
    "अनुमति स्थायी रूप से अस्वीकार की गई है। ऐप सेटिंग्स में जाकर अनुमति दें और वापस आएं।",
  "sdk.chrome.outcome.successTitle": "पूर्ण हुआ",
  "sdk.chrome.outcome.pendingTitle": "प्रक्रिया में",
  "sdk.chrome.outcome.failedTitle": "अनुरोध विफल रहा",
  "sdk.chrome.outcome.reversedTitle": "रिवर्स किया गया",
  "sdk.attendance.error.mocked": "नकली लोकेशन मिली। फ़ेक-GPS ऐप बंद करें और फिर कोशिश करें।",
  "sdk.attendance.error.outsideGeofence": "आप उपस्थिति के लिए तय क्षेत्र के बाहर हैं।",
  "sdk.attendance.error.locationStale":
    "आपकी लोकेशन नहीं मिली या पुरानी है। नई लोकेशन लेकर फिर कोशिश करें।",
  "sdk.attendance.error.retakeSelfie": "सेल्फ़ी की जाँच नहीं हो सकी। कृपया दोबारा सेल्फ़ी लें।",
  "sdk.attendance.freshLocation": "नई लोकेशन लें",
  "sdk.attendance.retakeSelfie": "सेल्फ़ी दोबारा लें",
  "sdk.attendance.recorded": "आपकी उपस्थिति दर्ज हो गई है।",
  "sdk.attendance.alreadyRecorded": "उपस्थिति पहले ही दर्ज है।",
  "sdk.attendance.atTime": "{time} पर",
  "sdk.attendance.doneTitle": "उपस्थिति पहले ही दर्ज है",
  "sdk.attendance.doneToday": "आज आप चेक-इन और चेक-आउट कर चुके हैं।",
  "sdk.attendance.checkInTime": "चेक-इन",
  "sdk.attendance.checkOutTime": "चेक-आउट",
  "sdk.attendance.done": "हो गया",
};

function sdkCodeToMessageKey(code: string): string {
  const withoutPrefix = code.replace(/^SDK_/, "");
  const parts = withoutPrefix.toLowerCase().split("_").filter(Boolean);
  const camel = parts
    .map((part, idx) => (idx === 0 ? part : part.charAt(0).toUpperCase() + part.slice(1)))
    .join("");
  return `sdk.messages.${camel}`;
}

function buildSdkMessagesSeed(): { en: Record<string, string>; hi: Record<string, string> } {
  const en: Record<string, string> = {};
  const hi: Record<string, string> = {};

  for (const [code, entry] of Object.entries(catalogueMessages)) {
    if (!code.startsWith("SDK_")) continue;
    const key = sdkCodeToMessageKey(code);
    en[key] = entry.en;
    hi[key] = entry.hi;
  }
  return { en, hi };
}

function collectTextRefs(node: unknown, out: Record<string, string>): void {
  if (!node || typeof node !== "object") return;
  if (Array.isArray(node)) {
    for (const item of node) collectTextRefs(item, out);
    return;
  }
  const obj = node as Record<string, unknown>;
  if (typeof obj.key === "string" && typeof obj.en === "string" && Object.keys(obj).length === 2) {
    out[obj.key] = obj.en;
    return;
  }
  for (const value of Object.values(obj)) {
    collectTextRefs(value, out);
  }
}

function buildSdkJourneysEnSeed(
  samplesDir = fileURLToPath(
    new URL("../../../../../contracts/sdk-config/samples/", import.meta.url),
  ),
): Record<string, string> {
  const files = readdirSync(samplesDir)
    .filter((f) => f.endsWith(".json"))
    .sort();
  const out: Record<string, string> = {};
  for (const file of files) {
    const raw = JSON.parse(readFileSync(join(samplesDir, file), "utf8")) as unknown;
    collectTextRefs(raw, out);
  }
  return Object.fromEntries(
    Object.keys(out)
      .sort()
      .map((k) => [k, out[k]!]),
  );
}

function buildSdkJourneysHiSeed(
  file = fileURLToPath(
    new URL("../../../../../contracts/sdk-config/i18n/sdk.journeys.hi.json", import.meta.url),
  ),
): Record<string, string> {
  return JSON.parse(readFileSync(file, "utf8")) as Record<string, string>;
}

export function buildAllSeedPacks() {
  const messages = buildSdkMessagesSeed();
  const journeysEn = buildSdkJourneysEnSeed();
  const journeysHi = buildSdkJourneysHiSeed();
  return [
    { namespace: "sdk.chrome", locale: "en", body: SEED_CHROME_EN },
    { namespace: "sdk.chrome", locale: "hi", body: SEED_CHROME_HI },
    { namespace: "sdk.messages", locale: "en", body: messages.en },
    { namespace: "sdk.messages", locale: "hi", body: messages.hi },
    { namespace: "sdk.journeys", locale: "en", body: journeysEn },
    { namespace: "sdk.journeys", locale: "hi", body: journeysHi },
    { namespace: "portal", locale: "en", body: PORTAL_SEED_EN },
    { namespace: "portal", locale: "hi", body: PORTAL_SEED_HI },
  ];
}

function canonicalChecksum(body: Record<string, string>): string {
  const sorted = Object.fromEntries(
    Object.keys(body)
      .sort()
      .map((k) => [k, body[k]!]),
  );
  return sha256Hex(JSON.stringify(sorted));
}

async function runI18nSeed() {
  const config = loadConfig(process.env);
  if (config.DEPLOY_ENV === "production") {
    throw new Error("Refusing to run i18n seed in production (DEPLOY_ENV=production).");
  }
  const database = createDatabase(config);
  const db = database.db;

  try {
    for (const loc of SEED_LOCALES) {
      await db.insert(i18nLocales).values(loc).onConflictDoNothing({ target: i18nLocales.tag });
    }

    for (const pack of buildAllSeedPacks()) {
      const [existing] = await db
        .select({ id: i18nPacks.id })
        .from(i18nPacks)
        .where(
          and(
            eq(i18nPacks.namespace, pack.namespace),
            eq(i18nPacks.locale, pack.locale),
            eq(i18nPacks.status, "published"),
          ),
        )
        .limit(1);

      if (!existing) {
        await db.insert(i18nPacks).values({
          namespace: pack.namespace,
          locale: pack.locale,
          version: 1,
          status: "published",
          body: pack.body,
          checksum: canonicalChecksum(pack.body),
          createdBy: "dev:seed",
          publishedAt: new Date(),
          publishedBy: "dev:seed",
        });
        console.log(
          `Seeded published i18n pack: ${pack.namespace} (${pack.locale}, ${Object.keys(pack.body).length} keys)`,
        );
      }
    }
  } finally {
    await database.close();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await runI18nSeed();
}
