# Accounting rules

These are invariants, not preferences. Tests in `src/domain/*.test.ts` and `src/application/services.integration.test.ts` enforce them.

1. Money is stored and computed as signed integer minor units. Parsing user input never uses floating point; formatting is centralized in `src/domain/money.ts`.
2. Currency metadata (fraction digits, symbol, position) is centralized in `src/domain/currency.ts`. Amounts in different currencies are never added together.
3. Balances are derived only from active ledger lines. Opening balances are `opening` transactions. Nothing stores or mutates a balance.
4. Income is positive, expenses are negative. Transfers out are negative on the source and positive on the destination; same-currency transfers sum to zero and are written, edited, soft-deleted and restored atomically with their transaction.
5. Exchanges are transfers with two currencies; both lines are required, and both amounts are the user's own: either typed, or worked out on screen from a rate the user typed and shown before saving. The app never looks a rate up. An exchange may stay within one account (dollars in Pocket for dinars in Pocket) or move between two. The rate is not stored; it is the ratio of the two amounts, quoted on the currency that makes it read above one (1 USD = 1,310 IQD). Converting at a rate uses exact integer arithmetic, rounded half up to the smallest unit of the currency received.
6. Reconciliation appends an `adjustment` equal to actual minus ledger balance. It never edits history, and a zero difference writes nothing.
7. Soft-deleted transactions affect neither balances nor reports. Restoring re-validates the entry against current accounts, categories and currencies.
8. Income and expense reports exclude transfers, exchanges, opening balances and adjustments.
9. Accounts and categories with history are archived, never deleted. A currency with history cannot be replaced.
10. Editing validates the complete replacement before the write transaction opens, and replaces every line of the transaction in one transaction.
11. Posting dates are `YYYY-MM-DD` in local time; audit timestamps are UTC ISO strings. They are never mixed.

## Receivables and payables (parties)

12. A party (debtor or creditor) is a ledger account of class `person`. Its balance per currency is a receivable when it is a debit (positive) balance and a payable when it is a credit (negative) balance. Party balances are never added to the cash and bank totals on Home.
13. A loan entry is a zero-sum transfer between one of your cash or bank accounts and the party, tagged with an action:

| Action (stored) | Label              | Cash or bank | Party  | Effect on the party      |
| --------------- | ------------------ | ------------ | ------ | ------------------------ |
| `lend`          | Loan given         | Credit (−)   | Debit  | Increases the receivable |
| `repay`         | Repayment made     | Credit (−)   | Debit  | Reduces the payable      |
| `borrow`        | Loan received      | Debit (+)    | Credit | Increases the payable    |
| `collect`       | Repayment received | Debit (+)    | Credit | Reduces the receivable   |

14. Loan entries are excluded from income and expense reports, like other transfers. A loan entry must be between exactly one party and one of your cash or bank accounts. The party line is in the currency of the balance it changes. The cash line is normally in the same currency and the two sum to zero; it may instead be in the other currency, to settle or lend in that currency (a dinar payable paid in dollars). Then, as for an exchange (rule 5), both amounts are the user's own, typed or worked out on screen from a typed rate; the rate is not stored but read from the two amounts; and each currency moves only by its own line, so nothing is converted or mixed. The party's balance changes in its own currency only and the cash account in the other. The rate of such an entry is offered as the last rate for the next exchange or settlement.
15. An expense may be posted to a party ("expense paid by party", paid on your behalf): it counts as an expense and credits the party, creating or increasing a payable. Income posted to a party ("on account") counts as income and debits the party, creating a receivable. Writing off a balance is posted the same way, as an expense or income against the party.
16. A party's opening balance is an `opening` entry on their account and is excluded from reports.
17. A statement of account for a party and currency lists every active line in date order with Debit and Credit columns and a running balance marked Dr or Cr. Lines before the period start form the opening balance b/f; the closing balance c/f equals the party's ledger balance at the end of the period, and opening + total debits − total credits = closing. An entry settled in another currency shows the cash and the rate in its description, such as "Repayment made from Safe: $100.00 at 1 USD = 1,590 IQD"; its debit or credit is the amount in the statement's currency.
18. An expense can be split with parties when you pay for them too, such as a team food order. It is one entry: the cash or bank account is credited with the whole payment, each party is debited with its share (a receivable, role `destination`), and the category is debited with what is left, which is your expense. Shares must name distinct parties, be above zero and leave part of the payment as your expense; a payment wholly for someone else is a loan given. Reports total the lines of an expense, so only your part counts, and each entry is counted once. Editing, deleting and restoring a split changes all its lines together. The party's statement shows the share as "Paid on behalf from Bank: Food & Drink"; the party settles it later with a repayment received into any cash or bank account.

## Budgets

19. A budget is a monthly limit in one currency, either for all expenses or for one expense category, with at most one per category (or all expenses) and currency. It is a plan, not an entry: setting, changing or removing a budget never posts anything and never changes a balance. The limit is the only stored figure.
20. Spending against a budget is exactly what Reports count as expenses for that month and currency: expense entries only, your own share of a split, deleted entries excluded. Transfers, exchanges, loans, repayments, opening balances and adjustments never count. Budgets and spending in different currencies are never combined. Spending starts again from zero on the 1st; nothing carries over.
21. Status: over budget when spending is above the limit; ahead of pace when it is above an even pace (limit × days gone, counting today ÷ days in the month, rounded down); otherwise on track. Left = limit − spending, negative when over. A day = what is left ÷ the days still to come including today, rounded down to the currency's smallest unit.
22. Budgets on archived categories are hidden and not counted; restoring the category brings them back. Removing a category that was never used removes its budgets with it. Replacing a currency removes that currency's budgets. A suggested budget is the average daily spending over up to the last 90 days (at least 7) times the days in the month, rounded up to two significant figures; it is only ever offered, never applied by itself.

## Terminology

The app uses standard bookkeeping terms. Internal identifiers (`person`, `lend`, `borrow`, `collect`, `repay`, `owes_you`, `you_owe`, `settled`) are unchanged so stored data and backups stay compatible.

| Shown in the app                   | Meaning                                                                                          |
| ---------------------------------- | ------------------------------------------------------------------------------------------------ |
| Cash & bank                        | Total of your money accounts (Safe, Pocket, Bank) per currency                                   |
| Expenses, Income, Net income       | Report totals; net income is income less expenses                                                |
| Party                              | A debtor or creditor account                                                                     |
| Receivable / Payable / Nil balance | Debit, credit or zero party balance                                                              |
| Dr / Cr                            | Side of a running balance on a statement                                                         |
| Opening balance b/f, Closing c/f   | Balance brought forward into and carried forward out of a statement period                       |
| Reconcile, Book balance            | Compare the ledger balance with a count; any difference is posted as a reconciliation adjustment |
