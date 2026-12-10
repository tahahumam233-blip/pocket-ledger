import type { DebtAction, ReportLine, StatementSourceLine, TransactionKind } from '@/domain';

import type { SqlExecutor } from '../sql';

export type BalanceRow = { accountId: string; currency: string; balanceMinor: number };

export function createReportsRepository(db: SqlExecutor) {
  return {
    /** Balances are always derived from active ledger lines; nothing stores a balance. */
    async balances(): Promise<BalanceRow[]> {
      const rows = await db.all<{ account_id: string; currency: string; balance: number }>(
        `SELECT l.account_id, l.currency, SUM(l.amount_minor) AS balance
         FROM ledger_lines l
         JOIN transactions t ON t.id = l.transaction_id
         WHERE t.deleted_at IS NULL
         GROUP BY l.account_id, l.currency
         ORDER BY l.account_id, l.currency`,
      );
      return rows.map((row) => ({
        accountId: row.account_id,
        currency: row.currency,
        balanceMinor: row.balance,
      }));
    },

    async reportLines(dateFrom: string, dateTo: string): Promise<ReportLine[]> {
      const rows = await db.all<{
        transaction_id: string;
        kind: TransactionKind;
        category_id: string | null;
        account_id: string;
        currency: string;
        amount_minor: number;
        posted_date: string;
      }>(
        `SELECT t.id AS transaction_id, t.kind, t.category_id, l.account_id, l.currency, l.amount_minor, t.posted_date
         FROM ledger_lines l
         JOIN transactions t ON t.id = l.transaction_id
         WHERE t.deleted_at IS NULL AND t.posted_date >= ? AND t.posted_date <= ?
         ORDER BY t.posted_date ASC`,
        [dateFrom, dateTo],
      );
      return rows.map((row) => ({
        transactionId: row.transaction_id,
        kind: row.kind,
        categoryId: row.category_id,
        accountId: row.account_id,
        currency: row.currency,
        amountMinor: row.amount_minor,
        postedDate: row.posted_date,
      }));
    },

    /** Every active line on one account in one currency, oldest first, for a statement. */
    async statementLines(accountId: string, currency: string): Promise<StatementSourceLine[]> {
      const rows = await db.all<{
        transaction_id: string;
        posted_date: string;
        created_at: string;
        kind: TransactionKind;
        debt_action: DebtAction | null;
        amount_minor: number;
        note: string;
        category_name: string | null;
        counter_account_name: string | null;
        counter_currency: string | null;
        counter_amount_minor: number | null;
      }>(
        // The counter line is the cash or bank line of the entry when there is one.
        `SELECT t.id AS transaction_id, t.posted_date, t.created_at, t.kind, t.debt_action,
                l.amount_minor, t.note, c.name AS category_name,
                a2.name AS counter_account_name, l2.currency AS counter_currency,
                l2.amount_minor AS counter_amount_minor
         FROM ledger_lines l
         JOIN transactions t ON t.id = l.transaction_id
         LEFT JOIN categories c ON c.id = t.category_id
         LEFT JOIN ledger_lines l2 ON l2.id = (
           SELECT l3.id FROM ledger_lines l3 JOIN accounts a3 ON a3.id = l3.account_id
           WHERE l3.transaction_id = t.id AND l3.id <> l.id
           ORDER BY CASE WHEN a3.account_class = 'money' THEN 0 ELSE 1 END, l3.rowid
           LIMIT 1)
         LEFT JOIN accounts a2 ON a2.id = l2.account_id
         WHERE l.account_id = ? AND l.currency = ? AND t.deleted_at IS NULL
         ORDER BY t.posted_date ASC, t.created_at ASC, t.id ASC`,
        [accountId, currency],
      );
      return rows.map((row) => ({
        transactionId: row.transaction_id,
        postedDate: row.posted_date,
        createdAt: row.created_at,
        kind: row.kind,
        debtAction: row.debt_action,
        amountMinor: row.amount_minor,
        note: row.note,
        categoryName: row.category_name,
        counterAccountName: row.counter_account_name,
        counterCurrency: row.counter_currency,
        counterAmountMinor: row.counter_amount_minor,
      }));
    },

    async counts(): Promise<{ transactions: number; receipts: number }> {
      const tx = await db.get<{ n: number }>(
        'SELECT COUNT(*) AS n FROM transactions WHERE deleted_at IS NULL',
      );
      const receipts = await db.get<{ n: number }>(
        'SELECT COUNT(*) AS n FROM receipts WHERE deleted_at IS NULL',
      );
      return { transactions: tx?.n ?? 0, receipts: receipts?.n ?? 0 };
    },
  };
}

export type ReportsRepository = ReturnType<typeof createReportsRepository>;
