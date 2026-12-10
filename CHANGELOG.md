# Changelog

## 1.0.0 (unreleased)

### Added: settle a balance in the other currency

- A party's screen has "Settle in USD" (or the other currency) next to "Settle IQD balance". It opens the repayment with the balance filled in; type what you pay or receive in the other currency, or the rate, and the other is worked out.
- Any loan entry can switch to the other currency with "Pay in USD instead" or "Receive in USD instead", and back with "Use IQD only".
- The party's balance moves in its own currency and your account in the other; nothing is converted or added across currencies, and it is never income or spending.
- The statement of account, the entry's page and Activity show the cash and the rate, such as "Repayment made from Safe: $100.00 at 1 USD = 1,590 IQD". "Use last rate" offers the rate of these settlements too.
- In the ledger export the entry is in the party's currency, with the cash under "Other amount" (renamed from "Received amount") and the rate; its journal balances through Currency exchange.

### Added: monthly budgets

- Set a monthly budget for all expenses and, if you like, for individual categories, in each of your currencies.
- Each budget shows what is spent of it, a bar with a mark for where an even pace would be, the status (On track, Ahead of pace, Over budget), what is left and how much that is a day for the rest of the month.
- Home shows your budgets under Accounts, the ones that need attention first, and invites you to set one until you do. The Budgets screen opens from Home, from Settings and from Reports, and can look back at earlier months.
- Setting a budget offers a figure based on your average spending over the last 90 days.
- Spending is counted the same way as in Reports: only expenses, only your own share of a split, never transfers, exchanges or loans.
- Hidden amounts hide budget figures too. Budgets are included in backups, and the Excel ledger export has a Budgets sheet for the month of export.

### Changed: export the whole ledger with every detail

- Settings has one "Export ledger" button offering an Excel workbook or a CSV, replacing "Export as CSV".
- The workbook has a sheet per view: Summary (balances and how to read the file), Entries (one row per entry with account, party, category, amounts, what counts as income or expense, exchange rate, note and receipts), Journal (every entry as balanced debit and credit lines), Trial balance, Accounts, Parties, Categories and Monthly.
- Figures are real numbers in each currency's own precision and dates are real dates; heading rows stay in view and can be filtered.
- The CSV is the full journal as one table.
- Deleted entries and receipt photos are not included.

### Added: currency exchange as its own entry

- Exchange is a tab in the add form and a shortcut on Home, instead of a switch hidden inside Transfer.
- Type what you give and the rate and the amount received is worked out, or type both amounts and see the rate they imply. The rate can be quoted either way round, and one tap turns the exchange round.
- "Use last rate" offers the rate of your most recent exchange.
- An exchange can stay within one account (dollars in Pocket for dinars in Pocket) or be received into another.
- Activity has an Exchanges filter, and an exchange shows what you gave, what you received and the rate.
- Exchanges still never count as income or expenses.

### Changed: statement export as PDF or Excel

- One "Export statement" button on a party opens a choice of PDF or Excel (sending the statement as text is still there underneath).
- PDF in the app's style: the blue card with the party, period and closing balance, summary tiles, a table with Debit, Credit and Dr/Cr running balance, totals, and the balance in words. Real, selectable text; long statements continue on numbered pages with the table heading repeated.
- Excel workbook with a blue heading row, real dates and exact numbers, totals as formulas, a frozen heading row and print settings.
- Names in Arabic or other scripts export correctly in both formats.
- Files are named like Statement-Ali-USD-2026-10-01_to_2026-10-31 and are built on the phone; nothing is uploaded.
- The CSV statement is replaced by the Excel workbook. The full ledger CSV export in Settings is unchanged.

### Added: split an expense with colleagues

- "Split with a party" on an expense: add one or more colleagues and type each share, or tap Split equally. The card shows what is left as your expense.
- One entry is posted: the account is credited with the whole payment, each colleague is debited with their share as a receivable, and only your part counts in Reports.
- The colleague's statement shows "Paid on behalf from Bank: Food & Drink"; they settle it later with Receive, into Pocket, Bank or any account.
- A share covering the whole payment offers "Post as loan given" instead.
- The entry's detail shows the payment, your expense and each receivable; Activity shows who it was split with.

### Added: hide amounts

- An eye button on the Home card, Activity and Reports hides every amount in the app behind dots (the currency stays), and shows them again with another tap.
- Hidden stays hidden after closing and reopening the app.
- While hidden, colours that hint at a negative balance and the below-zero warning are neutral; the amount you are typing stays visible.

### Changed: choosing the account

- The add form shows every cash and bank account as a tile in its own colour with its balance, under "Paid from", "Received into", or "From" and "To", instead of a single Account row.
- A before → after line shows the effect on the chosen account, with an amber warning when a payment would take it below zero.
- The pre-selected account is the one last used for the same kind of entry; opening balances, reconciliations and entries posted to parties no longer change it.
- "Paid by a party instead" and "On account from a party" are separate, explicit choices.
- The confirmation names the account ("Expense of $25.00 posted from Pocket") and has an Edit button.

### Changed: accounting terminology

- Standard bookkeeping wording throughout: Receivables & payables, party, receivable / payable / nil balance, Loan given, Loan received, Repayment received, Repayment made.
- Statements show Debit and Credit, running balances marked Dr or Cr, Opening balance b/f, Total debits, Total credits and Closing balance c/f, in the app, the shared text and the CSV.
- Home shows Cash & bank, Expenses today and Month to date; Reports show Expenses, Income and Net income; Activity has a Loans filter.
- Accounts are reconciled with a Reconcile screen (book balance, counted balance, reconciliation difference); new adjustments carry the note "Reconciliation adjustment".
- Stored data and backups are unchanged.

First complete version, rebuilt from scratch on Expo SDK 58.

### Added

- Onboarding: two currencies (device currency pre-selected), Safe / Pocket / Bank accounts with opening balances, optional name, nightly reminder time.
- Ledger: expenses, income, transfers and currency exchanges with a custom keypad, account and category pickers, date chips, notes and receipt photos; edit, soft delete with undo, restore with revalidation.
- Receipts inbox: camera or library capture, "needs an amount" state, add the amount later, link and detach, notes, delete.
- Home: per-currency totals, spent today and this month, account cards, quick actions, pending-receipt banner, recent entries.
- Activity: month navigation, search, type and currency filters, day grouping with totals.
- Reports: spent, received and net per currency with month-over-month change, spending by category ring chart, six-month trend.
- Accounts: balances per currency, history, reconcile with an adjustment entry, add, edit, archive and restore.
- Settings: currencies (locked once used), reminder, appearance, app lock (biometrics), categories, CSV export, privacy notes, erase all data.
- Daily local reminder that mentions waiting receipts; tapping it opens the new-expense screen.
- Light and dark themes with Inter typography; new app icon, adaptive icon, splash and notification icon.
- Domain unit tests and SQLite-backed integration tests (55 tests), CI workflow, EAS build profiles.

### Added for iPhone

- Installable Home Screen web app built from the same code: offline service worker, manifest and icons, Add to Home Screen guide in Safari, GitHub Pages publishing workflow.
- Web storage with SQLite (sql.js) saved to IndexedDB after every write; receipt photos shrunk and kept in Cache Storage.
- Nightly reminder as a daily Calendar alert for the web app.
- Backup and restore to a JSON file with photos on every platform, monthly backup reminder on Home.
- In-app confirmation dialogs, native iPhone date and time wheels, share sheet for exports.
- 90 automated tests, including the full service suite on both SQLite engines, and a 23-step browser check of the built web app.

### Added: people and debts

- People you lend to and borrow from, each with a balance per currency (owes you or you owe), a note and an optional settle-by date with overdue warning.
- Debt entries: lend, borrow, get paid back and pay back, from the add form or "I gave / I got" on a person; balance preview before saving; settle in full.
- Expenses someone else paid for you and income not yet received, recorded on the person.
- Statement of account per person and currency: period filter, opening balance, You gave / You got, running balance, totals and closing balance; share as text or CSV.
- People screen with totals, search and filters; People card and Lend/Borrow quick action on Home; Debts filter and person search in Activity.
- Database version 2 (additive), with existing ledgers and older backups upgraded automatically; 132 automated tests and a 20-step browser check for debts.

### Removed

- Android: build profiles, adaptive and notification icons, scripts and code paths. The app targets iPhone only.

- The Phase 0 placeholder shell and its phase-based plan.
