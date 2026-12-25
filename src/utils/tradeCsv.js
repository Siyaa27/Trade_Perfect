import { parse } from "csv-parse/sync";

// Header names accepted for each field. Matching ignores case, spaces, _ and -,
// so "Trade ID", "trade_id", "TRADEID" and "tradeId" all work (provided datasets + our template).
const HEADER_ALIASES = {
  tradeId: ["tradeid", "id"],
  tradeType: ["tradetype", "type", "side", "direction"],
  symbol: ["symbol", "security", "ticker"],
  quantity: ["quantity", "qty"],
  price: ["price"],
  counterparty: ["counterparty", "cpty", "counterpartyname"],
  tradeDate: ["tradedate"],
  settlementDate: ["settlementdate", "settledate", "settlement"],
  accountId: ["accountid", "account", "accountno", "accountnumber"],
  traderName: ["tradername", "trader"],
  ssiMatched: ["ssimatched", "ssi", "ssimatch"],
  currencyMatched: ["currencymatched", "currency", "currencymatch", "ccymatched"],
};
const LOOKUP = Object.fromEntries(Object.entries(HEADER_ALIASES).flatMap(([field, names]) => names.map((n) => [n, field])));
const squash = (h) => String(h).replace(/^﻿/, "").toLowerCase().replace(/[^a-z0-9]/g, "");

export const normalizeHeader = (h) => LOOKUP[squash(h)] ?? String(h).trim();

// Dates: YYYY-MM-DD as is; M/D/YYYY (the provided datasets) -> YYYY-MM-DD.
// If the first part is above 12 it can only be a day, so D/M/YYYY is read instead.
export function toIsoDate(v) {
  const s = String(v ?? "").trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const m = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (!m) return s;   // left as is: the validator reports it as an invalid date
  let [, a, b, y] = m;
  let month = Number(a), day = Number(b);
  if (month > 12 && day <= 12) [month, day] = [day, month];
  return `${y}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

// Parse a trades CSV into rows keyed by our field names, dates normalised. Extra columns are ignored.
export function readTradeCsv(buffer) {
  const records = parse(buffer, {
    columns: (header) => header.map(normalizeHeader),
    bom: true, skip_empty_lines: true, trim: true, relax_column_count: true
  });
  for (const r of records) {
    if ("tradeDate" in r) r.tradeDate = toIsoDate(r.tradeDate);
    if ("settlementDate" in r) r.settlementDate = toIsoDate(r.settlementDate);
  }
  return records;
}
