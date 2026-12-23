import type { HealthResult } from "../health";
import type { Account } from "../schema";
import { RECORDED_LAG_DAYS } from "../count-windows";
import { utilisation } from "../seat-use";
import { csvCell } from "./practice-group-usage";

export const PORTFOLIO_CSV_FILENAME = "synthetic_legal_ai_adoption_accounts_export.csv";

const HEADERS = [
  "Account ID",
  "Account Name",
  "Account Type",
  "Total Seats",
  "Active Users",
  "Utilization Rate",
  "Health Score",
  "Health Band",
  "Renewal Date",
  "Active Users Window",
  "Lag Days",
  "Health Formula Version",
  "Data Class",
];

/**
 * The portfolio CSV behind the Export CSV button on `/`. Pure: the caller supplies each
 * account's health. An account without seats has no utilisation rate, so the cell is empty,
 * never 0. Active users are the latest week's count, so each row states that week; no lag is
 * recorded, so `Lag Days` is empty, never 0. Each score states its formula version, because
 * two exports are comparable only when the version is the same.
 */
export function portfolioCsv(
  accounts: Account[],
  healthOf: (accountId: string) => HealthResult,
  asOf: string,
): string {
  const rows = accounts.map((a) => {
    const health = healthOf(a.id);
    return [
      a.id,
      a.name,
      a.type,
      a.seats,
      a.activeUsers,
      utilisation(a.activeUsers, a.seats)?.toFixed(4),
      health.score,
      health.band,
      a.renewalDate,
      `week ending ${asOf}`,
      RECORDED_LAG_DAYS,
      health.formulaVersion,
      "synthetic",
    ];
  });
  // CRLF line ends, as RFC 4180 and the usage CSV.
  return [HEADERS, ...rows].map((row) => row.map(csvCell).join(",")).join("\r\n");
}
