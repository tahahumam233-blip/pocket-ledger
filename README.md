# Pocket Ledger

A private, offline spending tracker for iPhone, built with Expo and React Native.

- **Two currencies, never mixed.** Pick a primary and a secondary currency; every total is shown per currency.
- **Safe, Pocket and Bank.** Three accounts out of the box (add more if you like), each holding both currencies.
- **Snap receipts now, add the amount later.** Photos wait in an inbox until you record them.
- **Split a bill.** Pay for a colleague's order with yours; their share becomes a receivable they repay later in cash or by bank, and only your part counts as spending.
- **Receivables and payables.** Post loans given and received and their repayments, and export a statement of account for each party as a PDF or an Excel workbook, styled like the app.
- **A nightly reminder** at the time you choose, as a daily Calendar alert (or a notification in the optional native build).
- **Exchange currency** within an account or between two: type the amount and the rate (or both amounts), with the last rate one tap away.
- **Settle in the other currency**: pay a dinar payable in dollars (or collect a dollar receivable in dinars) at a rate you type, in one entry.
- **Export everything.** One Excel workbook (or CSV) with every entry, a balanced journal, a trial balance, balances and monthly totals: ready for your own analysis or to hand to an assistant for a full breakdown.
- **Reports** by category and by month, transfers between accounts, balance adjustments, backup and restore with photos, dark mode, and an optional Face ID lock in the native build.
- **Hide amounts with one tap.** The eye button on Home, Activity and Reports replaces every amount with dots when you show the app to someone.
- **No account, no cloud, no ads.** Everything stays on the phone.

![App icon](assets/images/splash-icon.png)

## Get it on your phone

Install the free web app on your Home Screen. It opens full screen like any app, works offline and needs no computer once published. Publish it once with GitHub Pages (the **Publish iPhone web app** workflow), open the address in Safari, then Share, Add to Home Screen:

`https://tahahumam233-blip.github.io/pocket-ledger/`

Every step, including the one-time publishing setup and backups, is in [docs/GET_IT_ON_YOUR_PHONE.md](docs/GET_IT_ON_YOUR_PHONE.md).

## What the app does

| Area       | Behaviour                                                                                                                                                                                                                                                                               |
| ---------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Onboarding | Choose two currencies (the phone's local currency is pre-selected), turn on Safe / Pocket / Bank, enter opening balances, set the reminder time.                                                                                                                                        |
| Home       | Cash & bank per currency, expenses today and month to date, account cards, quick actions, pending-receipt banner, budgets, recent entries.                                                                                                                                              |
| Add        | Expense, income, transfer, exchange or loan with a large keypad, account tiles with balances and a before/after preview, category picker, date chips, note and receipt photos. An exchange takes what you give, what you receive and the rate, and works out whichever you leave blank. |
| Activity   | Month-by-month list grouped by day with search, type and currency filters, and per-month totals.                                                                                                                                                                                        |
| Receipts   | Camera or photo library capture into an inbox; "Add the amount" turns a receipt into an expense and links the photo.                                                                                                                                                                    |
| Reports    | Expenses, income and net income per currency, expenses by category with a ring chart, and a six-month trend.                                                                                                                                                                            |
| Budgets    | Monthly limits per currency for all expenses and per category: spent of budget, a bar with the even-pace mark, On track / Ahead of pace / Over budget, what is left a day, and a suggested figure from recent spending.                                                                 |
| Accounts   | Balances per currency, history, and "Reconcile" to post an adjustment to the counted balance.                                                                                                                                                                                           |
| Parties    | Receivables & payables: each debtor or creditor with a receivable or payable balance, a due date and a statement of account you can export as PDF or Excel.                                                                                                                             |
| Settings   | Currencies, reminder time, appearance, app lock, accounts, categories, budgets, full ledger export (Excel or CSV), privacy notes, erase all data.                                                                                                                                       |

## Development

```sh
npm install
npm run start          # Expo dev server
npm run ios            # open in the iOS Simulator (macOS)
npm run web            # browser preview of the web app
npm run build:web      # build the installable web app into dist/ (set WEB_BASE_URL for a sub-path)
npm run preview:web    # serve dist/ locally the way GitHub Pages would
npm run check          # prettier, eslint, strict TypeScript and jest
npm run test:watch
npm run doctor         # expo-doctor
```

Node.js 22 or newer and npm 10 or newer are required. Use `npm ci` for a clean install from the lockfile.

## Project layout

```
src/app/            Expo Router routes (navigation only)
src/components/     Reusable UI primitives
src/design/         Colour, spacing and typography tokens, theme provider
src/domain/         Pure TypeScript accounting rules (no React, no SQLite)
src/data/           SQLite schema, migrations, repositories, driver abstraction
src/application/    Use cases: ledger, receipts, onboarding, reminders, export
src/platform/       Thin adapters over device APIs; *.web.ts files are the iPhone web app versions
src/state/          Zustand store, query hook, boot and reminder sync
src/features/       Feature-specific screens and hooks
scripts/            Web build helpers: reminder calendar files, service worker, local server
public/             Web app HTML shell and Home Screen icons
docs/               Product, architecture, data model, privacy, decisions, backlog
```

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for the dependency rules and [docs/ACCOUNTING_RULES.md](docs/ACCOUNTING_RULES.md) for the invariants every ledger change must keep.

## Privacy

All data lives on the phone: a SQLite database and receipt photos inside the app's private storage (in the web app, the installed app's browser storage). There is no backend, sync, analytics or advertising. Deleting the app deletes the ledger, so use Settings, Back up now to keep a copy in iCloud Drive or Files. Details are in [docs/PRIVACY.md](docs/PRIVACY.md).
