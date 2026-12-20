// Seed: demo user, medications, 7 days of adherence logs, and a test API key.
// Idempotent: wipes the demo user's data and recreates it.
// Run: node scripts/seed.mjs
import { PrismaClient } from "@prisma/client";
import crypto from "node:crypto";

const prisma = new PrismaClient();

const EMAIL = "demo@medconfirm.app";
const TZ = "Asia/Kuala_Lumpur";
const DEVICE_ID = "xiaozhi-living-room";
const DEVICE_NAME = "Xiaozhi speaker (living room)";
const TEST_RAW_KEY =
  "mk_devtest_0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";

function key(d, daysAgo) {
  const dt = new Date(d + "T00:00:00.000Z");
  dt.setUTCDate(dt.getUTCDate() - daysAgo);
  return dt.toISOString().slice(0, 10);
}

function todayInKL() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(new Date());
}

async function main() {
  const existing = await prisma.user.findUnique({ where: { email: EMAIL } });
  if (existing) {
    await prisma.user.delete({ where: { id: existing.id } }); // cascades meds/logs/keys
  }

  const user = await prisma.user.create({
    data: { email: EMAIL, name: "Demo Patient", timezone: TZ },
  });

  const meds = await Promise.all([
    prisma.medication.create({
      data: {
        userId: user.id,
        name: "Metformin",
        aliases: ["metformin", "met", "sugar pill"],
        dose: "500 mg",
        slot: "morning",
        scheduledTime: new Date(1970, 0, 1, 8, 0, 0),
        graceMinutes: 30,
      },
    }),
    prisma.medication.create({
      data: {
        userId: user.id,
        name: "Vitamin D",
        aliases: ["vitamin d", "vit d", "sunshine pill"],
        dose: "1000 IU",
        slot: "afternoon",
        scheduledTime: new Date(1970, 0, 1, 13, 0, 0),
        graceMinutes: 45,
      },
    }),
    prisma.medication.create({
      data: {
        userId: user.id,
        name: "Amlodipine",
        aliases: ["amlodipine", "blood pressure pill"],
        dose: "5 mg",
        slot: "evening",
        scheduledTime: new Date(1970, 0, 1, 20, 0, 0),
        graceMinutes: 30,
      },
    }),
    prisma.medication.create({
      data: {
        userId: user.id,
        name: "Atorvastatin",
        aliases: ["atorvastatin", "statin"],
        dose: "20 mg",
        slot: "bedtime",
        scheduledTime: new Date(1970, 0, 1, 22, 0, 0),
        graceMinutes: 60,
      },
    }),
  ]);

  const apiKey = await prisma.apiKey.create({
    data: {
      userId: user.id,
      keyHash: crypto.createHash("sha256").update(TEST_RAW_KEY).digest("hex"),
      keyPrefix: TEST_RAW_KEY.slice(0, 11),
      deviceId: DEVICE_ID,
      deviceName: DEVICE_NAME,
      scopes: ["med:read", "med:confirm", "med:manage"],
    },
  });

  // 7 days of logs: KL is UTC+8; takenAt = scheduled wall clock - 8h in UTC.
  const today = todayInKL();
  const schedMin = { Metformin: 480, "Vitamin D": 780, Amlodipine: 1200, Atorvastatin: 1320 };
  // pattern per daysAgo: [met, vit, aml, atorv] null = missed
  const pattern = {
    6: [0, 0, 0, 0],
    5: [0, 0, 0, null],
    4: [10, 0, 0, 0],
    3: [null, 0, 5, 0],
    2: [0, 0, 0, 0],
    1: [0, 0, null, 0],
    0: [15, null, null, null], // today: morning taken only, rest of day still ahead
  };

  const logs = [];
  for (const [daysAgo, states] of Object.entries(pattern)) {
    const day = key(today, Number(daysAgo));
    // backdate meds creation so history counts them on earlier days
    meds.forEach((m) => {
      const off = states[meds.indexOf(m)];
      if (off === null || off === undefined) return;
      const base = day + "T00:00:00.000Z";
      const t = new Date(new Date(base).getTime() + (schedMin[m.name] + off - 480) * 60000);
      const useWeb = daysAgo === "0";
      logs.push({
        userId: user.id,
        medicationId: m.id,
        apiKeyId: useWeb ? null : apiKey.id,
        deviceId: useWeb ? null : DEVICE_ID,
        slot: m.slot,
        scheduledDate: new Date(day + "T00:00:00.000Z"),
        takenAt: t,
        source: useWeb ? "web" : "xiaozhi",
        note: null,
      });
    });
  }

  // Medications must exist "before" past days: set createdAt to 8 days ago via direct SQL
  await prisma.$executeRawUnsafe(
    `UPDATE medications SET created_at = NOW() - INTERVAL '8 days' WHERE user_id = '${user.id}'`,
  );

  await prisma.medicationLog.createMany({ data: logs });

  const counts = {
    meds: await prisma.medication.count({ where: { userId: user.id } }),
    logs: await prisma.medicationLog.count({ where: { userId: user.id } }),
    keys: await prisma.apiKey.count({ where: { userId: user.id } }),
  };
  console.log("Seed complete:", counts);
  console.log("Demo login email:", EMAIL);
  console.log("Test API key (dev only):", TEST_RAW_KEY);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
