import assert from "node:assert/strict";
import { test } from "node:test";
import { csvCell, statementCsv } from "./csv.ts";

test("cells that a spreadsheet would run as formulas are neutralised", () => {
  for (const danger of ["=1+1", "+234", "-5", "@SUM(A1)", "\tx", "\rx"]) {
    assert.equal(csvCell(danger).startsWith("\"'"), true, JSON.stringify(danger));
  }
  assert.equal(csvCell("Ada"), '"Ada"');
  assert.equal(csvCell('say "hi"'), '"say ""hi"""');
  assert.equal(csvCell(null), '""');
});

test("a statement file says it is simulated and keeps the account number's leading zero", () => {
  const csv = statementCsv(
    {
      from: "2026-12-01", to: "2026-12-24", timeZone: "Africa/Lagos", displayName: "=Evil Name", walletReference: "ZK-X",
      openingKobo: 0, closingKobo: 8_000_000, truncated: false, generatedAt: "2026-12-24T10:00:00Z",
      lines: [{ id: "00000000-0000-4000-8000-000000000001", kind: "TRANSFER_OUT", status: "POSTED", amountKobo: 2_000_000,
        deltaKobo: -2_000_000, title: "To Bisi", detail: "•••• 5193", reference: "ZKT-1", at: "2026-12-24T09:00:00Z" }],
    },
    "0804625193",
    () => "24 Dec 2026, 10:00",
  );
  assert.ok(csv.startsWith("\ufeff\"ZubeKobo simulated statement. Not an official bank statement. No real money.\""));
  assert.ok(csv.includes('"Account number","0804625193"'));
  assert.ok(csv.includes(`"Name","'=Evil Name"`), "formula in a name is neutralised");
  assert.ok(csv.includes(`"-20000.00"`.replace('"-', `"'-`)), "negative amounts are quoted safely");
  assert.ok(!csv.includes("ZK-X"), "the internal wallet reference is not exported");
});
