# Data model

SQLite database `pocket-ledger.db` in the app's default database directory. Schema version is tracked with `PRAGMA user_version`; migrations live in `src/data/schema.ts` and run inside transactions.

## Tables

### settings

Key/value strings. Keys: `onboarding_completed`, `currencies` (JSON array, primary first), `user_name`, `reminder_enabled`, `reminder_hour`, `reminder_minute`, `theme`, `app_lock_enabled`, `reminder_signature`, `last_backup_at`, `hide_amounts` (`true` while the eye button hides amounts).

### accounts

`id`, `name`, `kind` (`safe` | `pocket` | `bank` | `other`), `icon`, `color`, `sort_order`, `created_at`, `archived_at`. An account holds balances in any currency; balances are never stored.

Added in schema version 2: `account_class` (`money` | `person`, default `money`), `note` (text, default empty) and `due_date` (`YYYY-MM-DD` or null, the date a person's balance should be settled). People use `kind = 'other'` and `icon = 'person'`.

### categories

`id`, `name`, `kind` (`expense` | `income`), `icon`, `color`, `sort_order`, `is_system`, `archived_at`. Default categories are seeded once on first launch.

### transactions

`id`, `kind` (`expense` | `income` | `transfer` | `opening` | `adjustment`), `posted_date` (`YYYY-MM-DD`, local calendar), `category_id` (nullable), `note`, `created_at`, `updated_at`, `deleted_at` (soft delete).

Added in schema version 2: `debt_action` (`lend` | `borrow` | `collect` | `repay`, null otherwise). Debts are stored with `kind = 'transfer'` so every transfer rule and report exclusion applies unchanged. A debt's party line is in the currency of the balance it changes; its cash line is usually in the same currency, and is in the other one when the balance is settled in another currency (the same two-currency shape as an exchange, no schema change).

### ledger_lines

`id`, `transaction_id` (cascade delete), `account_id`, `currency` (ISO code), `amount_minor` (signed integer), `role` (`main` | `source` | `destination`). An expense has one `main` line on the account that paid; a split expense adds one `destination` line per party for its share, so the lines net to minus your own share.

- Expense: one `main` line, negative. Income: one `main` line, positive.
- Transfer: `source` negative and `destination` positive in the same currency, summing to zero.
- Exchange: a transfer whose `destination` line is in the other currency with its own amount. Both lines may be on the same account. No rate is stored.
- Opening balance and adjustment: one signed `main` line.

### receipts

`id`, `file_name` (inside `Documents/receipts`), `width`, `height`, `note`, `captured_at`, `transaction_id` (nullable; null means "needs an amount"), `deleted_at`.

### budgets

Added in schema version 3. `id`, `category_id` (an expense category, or null for the budget that covers all expenses), `currency` (ISO code), `amount_minor` (the monthly limit, a positive integer), `created_at`, `updated_at`. A unique index on `(IFNULL(category_id, ''), currency)` allows one budget per scope and currency. Only the limit is stored: spending, what is left and the status are worked out from the ledger each time.

## Migrations

| Version | Change                                                                                                                                                                                                                   |
| ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1       | Initial schema                                                                                                                                                                                                           |
| 2       | People and debts: `accounts.account_class`, `accounts.note`, `accounts.due_date`, `transactions.debt_action`, index on `account_class`. Additive `ALTER TABLE` only; existing rows keep their data and get the defaults. |
| 3       | Monthly budgets: the `budgets` table and its unique scope index. Additive; no existing table changes.                                                                                                                    |

Backups made with schema version 1 restore into version 2 with the same defaults. Backups made before version 3 have no `budgets` table and restore with no budgets.

## Derived values

- Balance per account and currency = `SUM(amount_minor)` of lines whose transaction is not soft-deleted.
- Reports count only `expense` and `income` transactions, grouped by currency; transfers, exchanges, opening balances and adjustments are excluded.
- Receipts listed as "recorded" are those linked to a non-deleted transaction.
- Budget spending for a month and currency is what Reports count as expenses in that month: `expense` entries only, netted over their lines so a split counts only your share.

## Money

Amounts are integers in minor units. Fraction digits per currency are defined in `src/domain/currency.ts` and follow everyday use (for example IQD is stored and shown with 0 digits, KWD with 3). Parsing and formatting never use floating point.

## Timestamps and dates

`created_at`, `updated_at`, `deleted_at`, `captured_at` and `archived_at` are UTC ISO 8601 strings. `posted_date` is a date-only string in the user's local calendar; month filters compare strings.

## Storage locations

| Platform         | Database                                                                                | Receipt photos                                  |
| ---------------- | --------------------------------------------------------------------------------------- | ----------------------------------------------- |
| Native iOS build | `pocket-ledger.db` via expo-sqlite (WAL)                                                | `Documents/receipts/<id>.<ext>`                 |
| iPhone web app   | sql.js in memory, snapshot in IndexedDB `pocket-ledger` / `snapshots` / `ledger.sqlite` | Cache Storage `pocket-ledger-receipts-v1`, JPEG |

## Backup file

`pocket-ledger-backup-YYYY-MM-DD.json` holds `format`, `version` (1), `schemaVersion`, `exportedAt`, every row of every table, and receipt photos as base64 keyed by file name. Restore validates the format, version, schema version, column types and file names, then replaces all tables in one transaction with foreign keys enforced; any invalid row leaves the ledger untouched. The `last_backup_at` setting records when a backup file was last saved.
