// Adds the symbols, counterparties and accounts used in a trades CSV to the master (reference) data,
// so hard gates R-005 / R-006 / R-007 accept the provided dataset.
// Safe to run again: it only inserts what is missing and never changes or deletes existing records.
//
//   cd server
//   node scripts\load_reference_from_csv.js "C:\path\to\Trade_Dataset_20K.csv"
import "dotenv/config";
import fs from "node:fs";
import mongoose from "mongoose";
import Symbol from "../src/models/Symbol.js";
import Counterparty from "../src/models/Counterparty.js";
import Account from "../src/models/Account.js";
import { readTradeCsv } from "../src/utils/tradeCsv.js";

const file = process.argv[2];
if (!file || !fs.existsSync(file)) {
  console.error("Usage: node scripts/load_reference_from_csv.js <path to trades CSV>");
  process.exit(1);
}

const rows = readTradeCsv(fs.readFileSync(file));
const distinct = (field) => [...new Set(rows.map((r) => String(r[field] ?? "").trim().toUpperCase()).filter(Boolean))];
const symbols = distinct("symbol");
const counterparties = distinct("counterparty");
const accounts = distinct("accountId");
console.log(`Read ${rows.length} rows: ${symbols.length} symbols, ${counterparties.length} counterparties, ${accounts.length} accounts.`);

const upsert = (Model, key, values, extra) =>
  values.length ? Model.bulkWrite(values.map((v) => ({
    updateOne: { filter: { [key]: v }, update: { $setOnInsert: { [key]: v, name: v, ...extra } }, upsert: true }
  }))) : { upsertedCount: 0 };

try {
  await mongoose.connect(process.env.MONGO_URI);
  const s = await upsert(Symbol, "symbol", symbols, { active: true });
  const c = await upsert(Counterparty, "code", counterparties, { active: true });
  const a = await upsert(Account, "accountId", accounts, { status: "ACTIVE" });
  console.log(`Added: ${s.upsertedCount} symbols, ${c.upsertedCount} counterparties, ${a.upsertedCount} accounts (existing ones unchanged).`);
  console.log("Restart the backend so it reloads the reference data.");
  process.exit(0);
} catch (err) {
  console.error("Failed:", err.message);
  process.exit(1);
}
