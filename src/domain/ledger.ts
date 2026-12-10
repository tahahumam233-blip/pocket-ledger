import type { CurrencyCode } from './currency';
import { type IsoDate, isValidIsoDate } from './dates';
import { isMinorUnits, type MinorUnits } from './money';

export type AccountKind = 'safe' | 'pocket' | 'bank' | 'other';

/**
 * Money accounts hold your own money (safe, pocket, bank). Person accounts
 * track what someone owes you (positive balance) or what you owe them
 * (negative balance).
 */
export type AccountClass = 'money' | 'person';

export type Account = {
  id: string;
  name: string;
  kind: AccountKind;
  accountClass: AccountClass;
  icon: string;
  color: string;
  sortOrder: number;
  /** Free text, used for people (phone number, how you know them). */
  note: string;
  /** For people: the date the balance is expected to be settled. */
  dueDate: IsoDate | null;
  createdAt: string;
  archivedAt: string | null;
};

/**
 * What happened with a person. Lend and repay move money from your account
 * to the person; borrow and collect move money from the person to your account.
 */
export type DebtAction = 'lend' | 'borrow' | 'collect' | 'repay';

export const DEBT_ACTIONS: readonly DebtAction[] = ['lend', 'borrow', 'collect', 'repay'];

/** True when the action moves money out of your account towards the person. */
export function debtGoesToPerson(action: DebtAction): boolean {
  return action === 'lend' || action === 'repay';
}

/** Which side of an entry a cash or bank account sits on, as chosen in the entry form. */
export type MoneySide =
  | { kind: 'expense' | 'income' }
  | { kind: 'transfer'; side: 'from' | 'to' }
  | { kind: 'debt'; action: DebtAction };

/**
 * The signed change an entry makes to the chosen cash or bank account, used to
 * preview its balance before posting. Expenses, transfers out, loans given and
 * repayments made reduce it; income, transfers in, loans received and
 * repayments received increase it.
 */
export function moneyAccountChange(side: MoneySide, amountMinor: MinorUnits): MinorUnits {
  const amount = Math.abs(amountMinor);
  switch (side.kind) {
    case 'expense':
      return -amount;
    case 'income':
      return amount;
    case 'transfer':
      return side.side === 'from' ? -amount : amount;
    case 'debt':
      return debtGoesToPerson(side.action) ? -amount : amount;
  }
}

export type CategoryKind = 'expense' | 'income';

export type Category = {
  id: string;
  name: string;
  kind: CategoryKind;
  icon: string;
  color: string;
  sortOrder: number;
  isSystem: boolean;
  archivedAt: string | null;
};

export type TransactionKind = 'expense' | 'income' | 'transfer' | 'opening' | 'adjustment';

export type LineRole = 'main' | 'source' | 'destination';

export type LedgerLine = {
  id: string;
  transactionId: string;
  accountId: string;
  currency: CurrencyCode;
  amountMinor: MinorUnits;
  role: LineRole;
};

export type LineInput = Omit<LedgerLine, 'id' | 'transactionId'>;

export type Transaction = {
  id: string;
  kind: TransactionKind;
  /** Set on transfers between your account and a person. */
  debtAction: DebtAction | null;
  postedDate: IsoDate;
  categoryId: string | null;
  note: string;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
};

export type TransactionWithLines = Transaction & { lines: LedgerLine[] };

export const NOTE_MAX_LENGTH = 500;

/** Kinds that count toward income and expense reports. */
export const REPORTABLE_KINDS: ReadonlySet<TransactionKind> = new Set(['expense', 'income']);

/** Part of a payment that was for someone else, such as a colleague's lunch. */
export type ExpenseShare = { personId: string; amountMinor: MinorUnits };

export type ExpenseDraft = {
  kind: 'expense';
  accountId: string;
  currency: CurrencyCode;
  /** The whole payment that left the account, including any shares for other people. */
  amountMinor: MinorUnits;
  categoryId: string;
  postedDate: IsoDate;
  note: string;
  /**
   * Shares paid on behalf of parties. Each is debited to that party as a receivable
   * in the same entry; only what is left counts as your expense.
   */
  shares?: ExpenseShare[];
};

export type IncomeDraft = {
  kind: 'income';
  accountId: string;
  currency: CurrencyCode;
  amountMinor: MinorUnits;
  categoryId: string;
  postedDate: IsoDate;
  note: string;
};

export type TransferDraft = {
  kind: 'transfer';
  fromAccountId: string;
  toAccountId: string;
  currency: CurrencyCode;
  amountMinor: MinorUnits;
  /** When set to a different currency this transfer is an exchange. */
  toCurrency?: CurrencyCode;
  /** Required for exchanges: the amount received in `toCurrency`. */
  toAmountMinor?: MinorUnits;
  postedDate: IsoDate;
  note: string;
};

/** Money exchanged with a person: lending, borrowing and paying back. */
export type DebtDraft = {
  kind: 'debt';
  action: DebtAction;
  personId: string;
  /** Your money account the cash comes from or goes into. */
  accountId: string;
  /** The currency of the party's balance this entry changes. */
  currency: CurrencyCode;
  /** What the entry posts to the party, in `currency`. */
  amountMinor: MinorUnits;
  /**
   * Set when the money moves in another currency, such as a dinar payable
   * settled in dollars: the currency paid or received in cash.
   */
  cashCurrency?: CurrencyCode;
  /** Required with `cashCurrency`: the amount paid or received in it. */
  cashAmountMinor?: MinorUnits;
  postedDate: IsoDate;
  note: string;
};

/** Signed system entries: opening balances and reconciliation adjustments. */
export type SignedDraft = {
  kind: 'opening' | 'adjustment';
  accountId: string;
  currency: CurrencyCode;
  amountMinor: MinorUnits;
  postedDate: IsoDate;
  note: string;
};

export type TransactionDraft = ExpenseDraft | IncomeDraft | TransferDraft | DebtDraft | SignedDraft;

export type DraftErrorCode =
  | 'amount_required'
  | 'amount_not_positive'
  | 'amount_zero'
  | 'amount_invalid'
  | 'account_required'
  | 'account_unknown'
  | 'account_archived'
  | 'same_account'
  | 'category_required'
  | 'category_unknown'
  | 'category_kind_mismatch'
  | 'category_archived'
  | 'currency_unknown'
  | 'exchange_amount_required'
  | 'cash_amount_required'
  | 'person_required'
  | 'not_a_person'
  | 'person_not_allowed'
  | 'debt_action_invalid'
  | 'share_duplicate'
  | 'share_too_large'
  | 'date_invalid'
  | 'note_too_long';

export type DraftError = { field: string; code: DraftErrorCode; message: string };

export type DraftContext = {
  accounts: ReadonlyMap<string, Account>;
  categories: ReadonlyMap<string, Category>;
  currencies: ReadonlySet<CurrencyCode>;
};

export type DraftValidation =
  | {
      ok: true;
      lines: LineInput[];
      categoryId: string | null;
      /** The kind stored in the ledger; debts are stored as transfers. */
      kind: TransactionKind;
      debtAction: DebtAction | null;
    }
  | { ok: false; errors: DraftError[] };

export class LedgerError extends Error {
  readonly errors: DraftError[];

  constructor(errors: DraftError[]) {
    super(errors.map((error) => error.message).join(' '));
    this.name = 'LedgerError';
    this.errors = errors;
  }
}

function checkAccount(
  context: DraftContext,
  accountId: string,
  field: string,
  errors: DraftError[],
): Account | null {
  if (!accountId) {
    errors.push({ field, code: 'account_required', message: 'Choose an account.' });
    return null;
  }
  const account = context.accounts.get(accountId);
  if (!account) {
    errors.push({ field, code: 'account_unknown', message: 'That account no longer exists.' });
    return null;
  }
  if (account.archivedAt) {
    errors.push({ field, code: 'account_archived', message: `${account.name} is archived.` });
  }
  return account;
}

function checkCurrency(
  context: DraftContext,
  currency: string,
  field: string,
  errors: DraftError[],
): void {
  if (!context.currencies.has(currency)) {
    errors.push({ field, code: 'currency_unknown', message: `${currency} is not set up.` });
  }
}

function checkPositiveAmount(amount: unknown, field: string, errors: DraftError[]): void {
  if (!isMinorUnits(amount)) {
    errors.push({ field, code: 'amount_invalid', message: 'Enter a valid amount.' });
    return;
  }
  if (amount <= 0) {
    errors.push({ field, code: 'amount_not_positive', message: 'Enter an amount above zero.' });
  }
}

/**
 * Shares must name distinct parties with amounts above zero, and leave part of the
 * payment as your own expense; a payment wholly for others is a loan given instead.
 */
function checkShares(
  context: DraftContext,
  draft: Pick<ExpenseDraft, 'accountId' | 'amountMinor'>,
  shares: readonly ExpenseShare[],
  errors: DraftError[],
): void {
  const payer = context.accounts.get(draft.accountId);
  if (payer?.accountClass === 'person') {
    errors.push({
      field: 'accountId',
      code: 'person_not_allowed',
      message: 'Pay a split from a cash or bank account.',
    });
  }
  const seen = new Set<string>();
  let total = 0;
  shares.forEach((share, index) => {
    const field = `shares.${index}`;
    if (!share.personId) {
      errors.push({ field, code: 'person_required', message: 'Choose a party for each share.' });
    } else {
      const person = checkAccount(context, share.personId, field, errors);
      if (person && person.accountClass !== 'person') {
        errors.push({ field, code: 'not_a_person', message: 'Choose a party for each share.' });
      }
      if (seen.has(share.personId)) {
        errors.push({
          field,
          code: 'share_duplicate',
          message: `${person?.name ?? 'That party'} is already in the split.`,
        });
      }
      seen.add(share.personId);
    }
    checkPositiveAmount(share.amountMinor, `${field}.amountMinor`, errors);
    if (isMinorUnits(share.amountMinor)) total += share.amountMinor;
  });
  if (isMinorUnits(draft.amountMinor) && draft.amountMinor > 0 && total >= draft.amountMinor) {
    errors.push({
      field: 'shares',
      code: 'share_too_large',
      message:
        'The shares must leave part of the payment as your expense. For a payment wholly for someone else, post a loan given.',
    });
  }
}

/** What is left as your own expense after the shares paid for other people. */
export function ownShareOf(
  totalMinor: MinorUnits,
  shares: readonly Pick<ExpenseShare, 'amountMinor'>[],
): MinorUnits {
  return shares.reduce((rest, share) => rest - share.amountMinor, totalMinor);
}

function checkSignedAmount(amount: unknown, field: string, errors: DraftError[]): void {
  if (!isMinorUnits(amount)) {
    errors.push({ field, code: 'amount_invalid', message: 'Enter a valid amount.' });
    return;
  }
  if (amount === 0) {
    errors.push({ field, code: 'amount_zero', message: 'The amount cannot be zero.' });
  }
}

function checkCategory(
  context: DraftContext,
  categoryId: string,
  kind: CategoryKind,
  errors: DraftError[],
): void {
  if (!categoryId) {
    errors.push({ field: 'categoryId', code: 'category_required', message: 'Pick a category.' });
    return;
  }
  const category = context.categories.get(categoryId);
  if (!category) {
    errors.push({
      field: 'categoryId',
      code: 'category_unknown',
      message: 'That category no longer exists.',
    });
    return;
  }
  if (category.kind !== kind) {
    errors.push({
      field: 'categoryId',
      code: 'category_kind_mismatch',
      message: `${category.name} is not a${kind === 'income' ? 'n income' : 'n expense'} category.`,
    });
  }
  if (category.archivedAt) {
    errors.push({
      field: 'categoryId',
      code: 'category_archived',
      message: `${category.name} is archived.`,
    });
  }
}

function checkCommon(draft: TransactionDraft, errors: DraftError[]): void {
  if (!isValidIsoDate(draft.postedDate)) {
    errors.push({ field: 'postedDate', code: 'date_invalid', message: 'Pick a valid date.' });
  }
  if (draft.note.length > NOTE_MAX_LENGTH) {
    errors.push({
      field: 'note',
      code: 'note_too_long',
      message: `Notes are limited to ${NOTE_MAX_LENGTH} characters.`,
    });
  }
}

/**
 * Validates a draft against the current accounts, categories and currencies
 * and produces the ledger lines that implement it. Sign conventions:
 * income and incoming transfers are positive, expenses and outgoing transfers
 * are negative, and same-currency transfers always sum to zero.
 */
export function validateDraft(draft: TransactionDraft, context: DraftContext): DraftValidation {
  const errors: DraftError[] = [];
  checkCommon(draft, errors);

  switch (draft.kind) {
    case 'expense':
    case 'income': {
      checkAccount(context, draft.accountId, 'accountId', errors);
      checkCurrency(context, draft.currency, 'currency', errors);
      checkPositiveAmount(draft.amountMinor, 'amountMinor', errors);
      checkCategory(context, draft.categoryId, draft.kind, errors);
      const shares = draft.kind === 'expense' ? (draft.shares ?? []) : [];
      if (draft.kind === 'expense' && shares.length > 0) {
        checkShares(context, draft, shares, errors);
      }
      if (errors.length > 0) return { ok: false, errors };
      const signed = draft.kind === 'expense' ? -draft.amountMinor : draft.amountMinor;
      return {
        ok: true,
        kind: draft.kind,
        debtAction: null,
        categoryId: draft.categoryId,
        lines: [
          {
            accountId: draft.accountId,
            currency: draft.currency,
            amountMinor: signed,
            role: 'main',
          },
          // Dr each party for its share: a receivable, not part of your expense.
          ...shares.map((share): LineInput => ({
            accountId: share.personId,
            currency: draft.currency,
            amountMinor: share.amountMinor,
            role: 'destination',
          })),
        ],
      };
    }
    case 'transfer': {
      const from = checkAccount(context, draft.fromAccountId, 'fromAccountId', errors);
      const to = checkAccount(context, draft.toAccountId, 'toAccountId', errors);
      for (const [account, field] of [
        [from, 'fromAccountId'],
        [to, 'toAccountId'],
      ] as const) {
        if (account?.accountClass === 'person') {
          errors.push({
            field,
            code: 'person_not_allowed',
            message: `Use a loan entry to post to or from ${account.name}.`,
          });
        }
      }
      const toCurrency = draft.toCurrency ?? draft.currency;
      const isExchange = toCurrency !== draft.currency;
      // An exchange may stay in one account (dollars in Pocket for dinars in Pocket);
      // a plain transfer to the same account would do nothing.
      if (!isExchange && draft.fromAccountId && draft.fromAccountId === draft.toAccountId) {
        errors.push({
          field: 'toAccountId',
          code: 'same_account',
          message: 'Choose two different accounts.',
        });
      }
      checkCurrency(context, draft.currency, 'currency', errors);
      checkPositiveAmount(draft.amountMinor, 'amountMinor', errors);
      let toAmount = draft.amountMinor;
      if (isExchange) {
        checkCurrency(context, toCurrency, 'toCurrency', errors);
        if (draft.toAmountMinor === undefined) {
          errors.push({
            field: 'toAmountMinor',
            code: 'exchange_amount_required',
            message: `Enter the amount received in ${toCurrency}.`,
          });
        } else {
          checkPositiveAmount(draft.toAmountMinor, 'toAmountMinor', errors);
          toAmount = draft.toAmountMinor;
        }
      }
      if (errors.length > 0) return { ok: false, errors };
      return {
        ok: true,
        kind: 'transfer',
        debtAction: null,
        categoryId: null,
        lines: [
          {
            accountId: draft.fromAccountId,
            currency: draft.currency,
            amountMinor: -draft.amountMinor,
            role: 'source',
          },
          {
            accountId: draft.toAccountId,
            currency: toCurrency,
            amountMinor: toAmount,
            role: 'destination',
          },
        ],
      };
    }
    case 'debt': {
      if (!DEBT_ACTIONS.includes(draft.action)) {
        errors.push({
          field: 'action',
          code: 'debt_action_invalid',
          message: 'Choose the loan entry type.',
        });
      }
      if (!draft.personId) {
        errors.push({ field: 'personId', code: 'person_required', message: 'Choose a party.' });
      } else {
        const person = checkAccount(context, draft.personId, 'personId', errors);
        if (person && person.accountClass !== 'person') {
          errors.push({ field: 'personId', code: 'not_a_person', message: 'Choose a party.' });
        }
      }
      const account = checkAccount(context, draft.accountId, 'accountId', errors);
      if (account?.accountClass === 'person') {
        errors.push({
          field: 'accountId',
          code: 'person_not_allowed',
          message: 'Choose a cash or bank account.',
        });
      }
      checkCurrency(context, draft.currency, 'currency', errors);
      checkPositiveAmount(draft.amountMinor, 'amountMinor', errors);
      // Paid or received in another currency: the cash side carries its own amount.
      const cashCurrency = draft.cashCurrency ?? draft.currency;
      let cashAmount = draft.amountMinor;
      if (cashCurrency !== draft.currency) {
        checkCurrency(context, cashCurrency, 'cashCurrency', errors);
        if (draft.cashAmountMinor === undefined) {
          errors.push({
            field: 'cashAmountMinor',
            code: 'cash_amount_required',
            message: `Enter the amount ${debtGoesToPerson(draft.action) ? 'paid' : 'received'} in ${cashCurrency}.`,
          });
        } else {
          checkPositiveAmount(draft.cashAmountMinor, 'cashAmountMinor', errors);
          cashAmount = draft.cashAmountMinor;
        }
      }
      if (errors.length > 0) return { ok: false, errors };
      const toPerson = debtGoesToPerson(draft.action);
      const moneyLine: LineInput = {
        accountId: draft.accountId,
        currency: cashCurrency,
        amountMinor: toPerson ? -cashAmount : cashAmount,
        role: toPerson ? 'source' : 'destination',
      };
      const personLine: LineInput = {
        accountId: draft.personId,
        currency: draft.currency,
        amountMinor: toPerson ? draft.amountMinor : -draft.amountMinor,
        role: toPerson ? 'destination' : 'source',
      };
      return {
        ok: true,
        kind: 'transfer',
        debtAction: draft.action,
        categoryId: null,
        lines: toPerson ? [moneyLine, personLine] : [personLine, moneyLine],
      };
    }
    case 'opening':
    case 'adjustment': {
      checkAccount(context, draft.accountId, 'accountId', errors);
      checkCurrency(context, draft.currency, 'currency', errors);
      checkSignedAmount(draft.amountMinor, 'amountMinor', errors);
      if (errors.length > 0) return { ok: false, errors };
      return {
        ok: true,
        kind: draft.kind,
        debtAction: null,
        categoryId: null,
        lines: [
          {
            accountId: draft.accountId,
            currency: draft.currency,
            amountMinor: draft.amountMinor,
            role: 'main',
          },
        ],
      };
    }
  }
}

export function assertValidDraft(draft: TransactionDraft, context: DraftContext) {
  const result = validateDraft(draft, context);
  if (!result.ok) throw new LedgerError(result.errors);
  return result;
}

/** Same-currency transfers must net to zero; exchanges and settlements in another currency carry two. */
export function isBalancedTransfer(lines: readonly Pick<LedgerLine, 'currency' | 'amountMinor'>[]) {
  if (lines.length !== 2) return false;
  const [source, destination] = lines as [LedgerLine, LedgerLine];
  if (source.currency !== destination.currency) {
    return source.amountMinor < 0 && destination.amountMinor > 0;
  }
  return source.amountMinor + destination.amountMinor === 0;
}

/** Converts a stored transaction back into an editable draft. */
export function draftFromTransaction(transaction: TransactionWithLines): TransactionDraft | null {
  const { kind, postedDate, note, lines } = transaction;
  if (kind === 'expense' || kind === 'income') {
    const line = lines.find((item) => item.role === 'main') ?? lines[0];
    if (!line || !transaction.categoryId) return null;
    const shares = lines
      .filter((item) => item !== line && item.role === 'destination')
      .map((item): ExpenseShare => ({ personId: item.accountId, amountMinor: item.amountMinor }));
    const base = {
      accountId: line.accountId,
      currency: line.currency,
      amountMinor: Math.abs(line.amountMinor),
      categoryId: transaction.categoryId,
      postedDate,
      note,
    };
    if (kind === 'income') return { kind, ...base };
    return shares.length > 0 ? { kind, ...base, shares } : { kind, ...base };
  }
  if (kind === 'transfer' && transaction.debtAction) {
    const source = lines.find((line) => line.role === 'source');
    const destination = lines.find((line) => line.role === 'destination');
    if (!source || !destination) return null;
    const toPerson = debtGoesToPerson(transaction.debtAction);
    const personLine = toPerson ? destination : source;
    const moneyLine = toPerson ? source : destination;
    return {
      kind: 'debt',
      action: transaction.debtAction,
      personId: personLine.accountId,
      accountId: moneyLine.accountId,
      currency: personLine.currency,
      amountMinor: Math.abs(personLine.amountMinor),
      ...(moneyLine.currency !== personLine.currency
        ? { cashCurrency: moneyLine.currency, cashAmountMinor: Math.abs(moneyLine.amountMinor) }
        : {}),
      postedDate,
      note,
    };
  }
  if (kind === 'transfer') {
    const source = lines.find((line) => line.role === 'source');
    const destination = lines.find((line) => line.role === 'destination');
    if (!source || !destination) return null;
    const isExchange = source.currency !== destination.currency;
    return {
      kind,
      fromAccountId: source.accountId,
      toAccountId: destination.accountId,
      currency: source.currency,
      amountMinor: Math.abs(source.amountMinor),
      ...(isExchange
        ? { toCurrency: destination.currency, toAmountMinor: destination.amountMinor }
        : {}),
      postedDate,
      note,
    };
  }
  const line = lines[0];
  if (!line) return null;
  return {
    kind,
    accountId: line.accountId,
    currency: line.currency,
    amountMinor: line.amountMinor,
    postedDate,
    note,
  };
}

/** Balances per account and currency derived purely from active ledger lines. */
export function computeBalances(
  lines: Iterable<Pick<LedgerLine, 'accountId' | 'currency' | 'amountMinor'>>,
): Map<string, Map<CurrencyCode, MinorUnits>> {
  const balances = new Map<string, Map<CurrencyCode, MinorUnits>>();
  for (const line of lines) {
    let perCurrency = balances.get(line.accountId);
    if (!perCurrency) {
      perCurrency = new Map();
      balances.set(line.accountId, perCurrency);
    }
    perCurrency.set(line.currency, (perCurrency.get(line.currency) ?? 0) + line.amountMinor);
  }
  return balances;
}
