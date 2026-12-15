import { randomBytes } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { hashPassword } from "@rd/server-kit/password";
import { parseSdkConfig } from "@rd/server-kit/sdk-config";
import { and, eq } from "drizzle-orm";
import { sha256Hex } from "../modules/sdk/auth.js";
import { sdkClients, sdkConfigs, sdkOptionItems, sdkOptionLists } from "../modules/sdk/schema.js";
import { loadConfig } from "../platform/config.js";
import { createDatabase } from "../platform/db.js";

const OPTION_LISTS: Array<{
  key: string;
  titleKey: string;
  items: Array<{ value: string; labelKey: string; labelEn: string; sort: number }>;
}> = [
  {
    key: "businessTypeData",
    titleKey: "options.businessType.title",
    items: [
      {
        value: "kirana",
        labelKey: "options.businessType.kirana",
        labelEn: "Kirana Store",
        sort: 1,
      },
      {
        value: "pharmacy",
        labelKey: "options.businessType.pharmacy",
        labelEn: "Pharmacy",
        sort: 2,
      },
      {
        value: "telecom",
        labelKey: "options.businessType.telecom",
        labelEn: "Mobile & Telecom",
        sort: 3,
      },
      {
        value: "travel",
        labelKey: "options.businessType.travel",
        labelEn: "Travel Agency",
        sort: 4,
      },
    ],
  },
  {
    key: "businessPotentialData",
    titleKey: "options.businessPotential.title",
    items: [
      {
        value: "high",
        labelKey: "options.businessPotential.high",
        labelEn: "High (> 50k/month)",
        sort: 1,
      },
      {
        value: "medium",
        labelKey: "options.businessPotential.medium",
        labelEn: "Medium (10k-50k/month)",
        sort: 2,
      },
      {
        value: "low",
        labelKey: "options.businessPotential.low",
        labelEn: "Low (< 10k/month)",
        sort: 3,
      },
    ],
  },
  {
    key: "businessUpsellingData",
    titleKey: "options.businessUpselling.title",
    items: [
      { value: "aeps", labelKey: "options.businessUpselling.aeps", labelEn: "AePS", sort: 1 },
      {
        value: "dmt",
        labelKey: "options.businessUpselling.dmt",
        labelEn: "Money Transfer",
        sort: 2,
      },
      {
        value: "bbps",
        labelKey: "options.businessUpselling.bbps",
        labelEn: "Bill Payments",
        sort: 3,
      },
      {
        value: "recharge",
        labelKey: "options.businessUpselling.recharge",
        labelEn: "Recharge",
        sort: 4,
      },
    ],
  },
  {
    key: "taskCategoryData",
    titleKey: "options.taskCategory.title",
    items: [
      {
        value: "new_onboarding",
        labelKey: "options.taskCategory.newOnboarding",
        labelEn: "New Onboarding",
        sort: 1,
      },
      {
        value: "reactivation",
        labelKey: "options.taskCategory.reactivation",
        labelEn: "Reactivation",
        sort: 2,
      },
      {
        value: "upsell",
        labelKey: "options.taskCategory.upsell",
        labelEn: "Product Upsell",
        sort: 3,
      },
    ],
  },
];

async function main() {
  const config = loadConfig(process.env);
  if (config.DEPLOY_ENV === "production") {
    console.error("Refusing to run sdk:seed in production (DEPLOY_ENV=production).");
    process.exit(1);
  }

  const database = createDatabase(config);
  const db = database.db;

  try {
    // 1. Seed sample configs from contracts/sdk-config/samples/*.json
    const samplesDir = new URL("../../../contracts/sdk-config/samples/", import.meta.url).pathname;
    const files = (await readdir(samplesDir)).filter((f) => f.endsWith(".json")).sort();
    const journeyIds: string[] = [];

    for (const file of files) {
      const raw = JSON.parse(await readFile(join(samplesDir, file), "utf8")) as unknown;
      const parsed = parseSdkConfig(raw);
      const key = parsed.kind === "brand" ? parsed.key : parsed.id;
      const version = parsed.kind === "journey" ? parsed.version : 1;
      if (parsed.kind === "journey") journeyIds.push(parsed.id);

      const checksum = sha256Hex(JSON.stringify(parsed));
      const [existing] = await db
        .select({ id: sdkConfigs.id })
        .from(sdkConfigs)
        .where(
          and(
            eq(sdkConfigs.kind, parsed.kind),
            eq(sdkConfigs.key, key),
            eq(sdkConfigs.status, "published"),
          ),
        )
        .limit(1);

      if (!existing) {
        await db.insert(sdkConfigs).values({
          kind: parsed.kind,
          key,
          version,
          status: "published",
          body: parsed,
          checksum,
          createdBy: "dev:seed",
          publishedAt: new Date(),
          publishedBy: "dev:seed",
        });
        console.log(`Seeded published ${parsed.kind} config: ${key} (v${version})`);
      }
    }

    // 2. Seed fictional dev SDK client
    const devClientId = "dev-field-app";
    const [existingClient] = await db
      .select({ id: sdkClients.id })
      .from(sdkClients)
      .where(eq(sdkClients.clientId, devClientId))
      .limit(1);

    if (!existingClient) {
      const secret = randomBytes(24).toString("base64url");
      const secretHash = await hashPassword(secret);
      await db.insert(sdkClients).values({
        tenant: "rudrapay-default",
        name: "Dev Field App (Fictional)",
        clientId: devClientId,
        secretHash,
        allowedJourneys: journeyIds,
        allowedOrigins: [],
        status: "active",
      });
      console.log(`Seeded dev SDK client: client_id=${devClientId} secret=${secret}`);
    } else {
      console.log(`Dev SDK client already exists: client_id=${devClientId}`);
    }

    // 3. Seed fictional option lists and items
    for (const list of OPTION_LISTS) {
      await db
        .insert(sdkOptionLists)
        .values({
          key: list.key,
          titleKey: list.titleKey,
          ownerRoleIds: [],
          status: "active",
        })
        .onConflictDoNothing({ target: sdkOptionLists.key });

      for (const item of list.items) {
        await db
          .insert(sdkOptionItems)
          .values({
            listKey: list.key,
            value: item.value,
            labelKey: item.labelKey,
            labelEn: item.labelEn,
            parentValue: null,
            sort: item.sort,
            status: "active",
          })
          .onConflictDoNothing({ target: [sdkOptionItems.listKey, sdkOptionItems.value] });
      }
    }
    console.log(`Seeded ${OPTION_LISTS.length} SDK option lists.`);
  } finally {
    await database.close();
  }
}

await main();
