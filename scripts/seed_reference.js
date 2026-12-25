// Idempotent seed: safe to run again on the shared Atlas database.
// It inserts what is missing and NEVER deletes data or resets passwords
// of users that already exist.
import "dotenv/config";
import mongoose from "mongoose";
import bcrypt from "bcryptjs";
import User from "../src/models/User.js";
import Symbol from "../src/models/Symbol.js";
import Counterparty from "../src/models/Counterparty.js";
import Account from "../src/models/Account.js";
import Counter from "../src/models/Counter.js";

const MONGO_URI = process.env.MONGO_URI;
const DEMO_PASSWORD = process.env.DEMO_PASSWORD || "Demo@123";

// Counterparties from the historical training data (same names the risk-service
// model uses for the counterparty tier rule, Decision Logic 3.2.5).
const HISTORICAL_COUNTERPARTIES = [
  "BANK OF AMERICA", "BARCLAYS", "BARCLAYS WEALTH", "BLACKROCK", "BOFA SECURITIES",
  "CAPITAL GROUP", "CENTERVIEW", "CHARLES SCHWAB", "CITIGROUP", "COMMERZBANK",
  "CREDIT SUISSE", "DEUTSCHE BANK", "E*TRADE", "EVERCORE", "FIDELITY", "GOLDMAN SACHS",
  "GOLDMAN SACHS ASSET MANAGEMENT", "HSBC", "ING GROUP", "INTERACTIVE BROKERS", "JEFFERIES",
  "JPMORGAN CHASE", "LAZARD", "MIZUHO", "MOELIS", "MORGAN STANLEY", "NOMURA", "NORTHERN TRUST",
  "PJT PARTNERS", "RAYMOND JAMES", "ROYAL BANK OF SCOTLAND", "SANTANDER", "SOCIETE GENERALE",
  "STANDARD CHARTERED", "STATE STREET", "TOKYO MARINE", "UBS", "VANGUARD"
];

const SYMBOLS = [
  { symbol: "INFY", name: "Infosys Ltd" },
  { symbol: "RELIANCE", name: "Reliance Industries" },
  { symbol: "TCS", name: "Tata Consultancy Services" },
  { symbol: "HDFC", name: "HDFC Bank Ltd" }
];

const COUNTERPARTIES = [
  { code: "ABC_BANK", name: "ABC Bank" },
  { code: "XYZ_CAPITAL", name: "XYZ Capital Corp" },
  { code: "BNP_PARIBAS", name: "BNP Paribas SA" },
  ...HISTORICAL_COUNTERPARTIES.map((code) => ({ code, name: code }))
];

const ACCOUNTS = [
  { accountId: "ACC7788", name: "Prop Desk 1", status: "ACTIVE" },
  { accountId: "ACC1001", name: "Retail Flow Desk", status: "ACTIVE" },
  { accountId: "ACC9999", name: "Legacy Closed Desk", status: "INACTIVE" }
];

// One demo user per role (use case "User Roles" table)
const USERS = [
  { userId: "u1", username: "trader1", name: "Ravi Kumar", email: "trader@bank.com", role: "TRADER" },
  { userId: "u2", username: "ops1", name: "Asha Patil", email: "ops1@bank.com", role: "OPS_USER" },
  { userId: "u3", username: "manager1", name: "Vikram Malhotra", email: "manager@bank.com", role: "OPS_MANAGER" },
  { userId: "u4", username: "mladmin1", name: "Dr. Alan Turing", email: "mladmin@bank.com", role: "ML_ADMIN" },
  { userId: "u5", username: "admin1", name: "System Admin", email: "sysadmin@bank.com", role: "SYS_ADMIN" }
];

const upsertAll = (Model, key, rows, extra = {}) =>
  Model.bulkWrite(rows.map((r) => ({
    updateOne: { filter: { [key]: r[key] }, update: { $setOnInsert: { ...r, ...extra } }, upsert: true }
  })));

async function seedDatabase() {
  try {
    await mongoose.connect(MONGO_URI);
    console.log("Connected to MongoDB for seeding...");

    // Counters: first trade T100001, first queue item Q000001, first new user U0001
    for (const [id, seq] of [["trade", 100000], ["queue", 0], ["job", 0], ["user", 0]]) {
      await Counter.updateOne({ _id: id }, { $setOnInsert: { seq } }, { upsert: true });
    }
    console.log("Counters initialized.");

    const s = await upsertAll(Symbol, "symbol", SYMBOLS, { active: true });
    console.log(`Symbols: ${s.upsertedCount} added, ${SYMBOLS.length - s.upsertedCount} already there.`);

    const c = await upsertAll(Counterparty, "code", COUNTERPARTIES, { active: true });
    console.log(`Counterparties: ${c.upsertedCount} added, ${COUNTERPARTIES.length - c.upsertedCount} already there.`);

    const a = await upsertAll(Account, "accountId", ACCOUNTS);
    console.log(`Accounts: ${a.upsertedCount} added, ${ACCOUNTS.length - a.upsertedCount} already there.`);

    const passwordHash = await bcrypt.hash(DEMO_PASSWORD, 10);
    const u = await User.bulkWrite(USERS.map((usr) => ({
      updateOne: {
        filter: { username: usr.username },
        update: { $setOnInsert: { ...usr, passwordHash, active: true, tokenVersion: 0, createdBy: "seed" } },
        upsert: true
      }
    })));
    console.log(`Users: ${u.upsertedCount} added, ${USERS.length - u.upsertedCount} already there (passwords untouched).`);
    if (u.upsertedCount) console.log(`New demo users have password: ${DEMO_PASSWORD}`);

    console.log("Database seeding complete!");
    process.exit(0);
  } catch (err) {
    console.error("Seeding failed:", err);
    process.exit(1);
  }
}

seedDatabase();
