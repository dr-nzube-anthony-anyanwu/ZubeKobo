// Statement exports (M8.8), the same rules as the web (web/src/lib/csv.ts). Spreadsheet-safe: a cell starting
// with = + - @ or a control character is prefixed with a quote, every cell is quoted, and the file says it is a simulation.
import type { components } from "./api/openapi.d.ts";

type Period = components["schemas"]["StatementPeriod"];

export const kindLabels: Record<string, string> = {
  OPENING: "Opening credit",
  TRANSFER_OUT: "Transfer",
  TRANSFER_IN: "Transfer",
  BILL: "Bill payment",
  SAVINGS_DEPOSIT: "Savings",
  SAVINGS_WITHDRAWAL: "Savings",
  LOAN_DISBURSEMENT: "Loan",
  LOAN_REPAYMENT: "Loan",
};

export function csvCell(value: string | number | null | undefined): string {
  let text = value === null || value === undefined ? "" : String(value);
  if (/^[=+\-@\t\r]/.test(text)) text = "'" + text;
  return '"' + text.replace(/"/g, '""') + '"';
}

const naira = (kobo: number) => (kobo / 100).toFixed(2);

/** The whole file, with a byte-order mark so spreadsheet programs read ₦ and names correctly. */
export function statementCsv(p: Period, accountNumber: string, when: (iso: string) => string): string {
  const rows: (string | number)[][] = [
    ["ZubeKobo simulated statement. Not an official bank statement. No real money."],
    ["Name", p.displayName],
    ["Account number", accountNumber],
    ["Period (Lagos)", `${p.from} to ${p.to}`],
    ["Opening balance NGN", naira(p.openingKobo)],
    ["Closing balance NGN", naira(p.closingKobo)],
    [],
    ["Date and time (Lagos)", "Type", "Description", "Detail", "Status", "Amount NGN", "Change to balance NGN", "Reference"],
  ];
  for (const l of p.lines) {
    rows.push([when(l.at), kindLabels[l.kind] ?? l.kind, l.title, l.detail ?? "", l.status, naira(l.amountKobo), naira(l.deltaKobo), l.reference ?? ""]);
  }
  if (p.truncated) rows.push(["Only the first 1,000 items are included. Choose a shorter period."]);
  return "\ufeff" + rows.map((r) => r.map(csvCell).join(",")).join("\r\n");
}
