import { useRouter } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ScrollView, type ScrollViewInstance, StyleSheet, View } from 'react-native';

import { AmountKeypad } from '@/components/amount-keypad';
import { AppText } from '@/components/app-text';
import { BottomSheet } from '@/components/bottom-sheet';
import { Button } from '@/components/button';
import { Card } from '@/components/card';
import { Chip } from '@/components/chip';
import { CurrencyToggle } from '@/components/currency-toggle';
import { DateField } from '@/components/date-field';
import { InputRow, SelectRow } from '@/components/form-row';
import { Icon } from '@/components/icon';
import { IconBadge } from '@/components/icon-badge';
import { DebtBalanceText } from '@/components/debt-balance-text';
import { PersonAvatar } from '@/components/person-avatar';
import {
  AccountPickerSheet,
  CategoryPickerSheet,
  PersonPickerSheet,
} from '@/components/picker-sheets';
import { PressableScale } from '@/components/pressable-scale';
import { ReceiptThumbnail } from '@/components/receipt-thumbnail';
import { Screen } from '@/components/screen';
import { SegmentedControl } from '@/components/segmented-control';
import type { Receipt } from '@/data';
import { useTheme } from '@/design';
import {
  type Account,
  type Category,
  DEBT_ACTION_INFO,
  DEBT_ACTIONS,
  type DebtAction,
  debtGoesToPerson,
  draftFromTransaction,
  formatAmountDraft,
  formatMoney,
  getCurrency,
  LedgerError,
  minorToDecimalString,
  moneyAccountChange,
  type MoneySide,
  ownShareOf,
  parseAmount,
  RATE_MAX_DECIMALS,
  splitEvenly,
  todayIsoDate,
  type TransactionDraft,
  type TransactionKind,
  type TransactionWithLines,
} from '@/domain';
import { haptics } from '@/platform/haptics';
import { captureFromCamera, pickFromLibrary } from '@/platform/image-capture';
import { useAmountsHidden, useLedgerStore, useServices } from '@/state/ledger-store';
import { showToast } from '@/state/toast-store';
import { KIND_LABELS } from '@/utils/transaction-presenter';

import { AccountChooser } from './account-chooser';
import { ExchangeCard, type ExchangeField } from './exchange-card';
import {
  applyQuote,
  editGive,
  editRate,
  editReceive,
  type ExchangeFields,
  flipRate,
  rateQuoteCurrency,
  shownRate,
  startExchangeFields,
  swapSides,
} from './exchange-fields';
import { SplitCard } from './split-card';

type EditableKind = 'expense' | 'income' | 'transfer' | 'exchange' | 'debt';

type TransactionFormProps = {
  mode: 'create' | 'edit';
  initialKind?: EditableKind;
  initialAccountId?: string;
  /** Preselects the person and action when opened from a person's page. */
  initialPersonId?: string;
  initialDebtAction?: DebtAction;
  /** Prefills the amount, as plain decimal text, and its currency (used by "Settle balance"). */
  initialAmount?: string;
  initialCurrency?: string;
  /** Opens a loan entry paid or received in this other currency ("Settle in USD"). */
  initialCashCurrency?: string;
  /** A pending receipt that should be linked when the entry is saved. */
  receiptId?: string;
  transaction?: TransactionWithLines;
  existingReceipts?: Receipt[];
};

const KIND_OPTIONS: { value: EditableKind; label: string }[] = [
  { value: 'expense', label: 'Expense' },
  { value: 'income', label: 'Income' },
  { value: 'transfer', label: 'Transfer' },
  { value: 'exchange', label: 'Exchange' },
  { value: 'debt', label: 'Loan' },
];

/** What the party side of a settlement in another currency does to their balance. */
const SETTLE_LABELS: Record<DebtAction, (name: string) => string> = {
  lend: (name) => `Receivable from ${name}`,
  borrow: (name) => `Payable to ${name}`,
  collect: (name) => `Reduces receivable from ${name}`,
  repay: (name) => `Reduces payable to ${name}`,
};

const DEBT_TOASTS: Record<DebtAction, string> = {
  lend: 'Loan given posted:',
  borrow: 'Loan received posted:',
  collect: 'Repayment received posted:',
  repay: 'Repayment made posted:',
};

function trimDraft(decimal: string): string {
  if (!decimal.includes('.')) return decimal;
  return decimal.replace(/0+$/, '').replace(/\.$/, '');
}

function lastUsed<T extends { id: string }>(
  items: T[],
  ids: (string | null | undefined)[],
): T | undefined {
  for (const id of ids) {
    const found = id ? items.find((item) => item.id === id) : undefined;
    if (found) return found;
  }
  return items[0];
}

export function TransactionForm({
  mode,
  initialKind = 'expense',
  initialAccountId,
  initialPersonId,
  initialDebtAction,
  initialAmount,
  initialCurrency,
  initialCashCurrency,
  receiptId,
  transaction,
  existingReceipts = [],
}: TransactionFormProps) {
  const theme = useTheme();
  const router = useRouter();
  const services = useServices();
  const snapshot = useLedgerStore((state) => state.snapshot);
  const mutate = useLedgerStore((state) => state.mutate);
  const masked = useAmountsHidden();

  const accounts = useMemo(() => snapshot?.accounts ?? [], [snapshot?.accounts]);
  const people = useMemo(() => snapshot?.people ?? [], [snapshot?.people]);
  const categories = useMemo(() => snapshot?.categories ?? [], [snapshot?.categories]);
  const currencies = snapshot?.settings.currencies ?? ['USD'];
  const balances = useMemo(
    () =>
      new Map(
        [...(snapshot?.accountBalances ?? []), ...(snapshot?.peopleBalances ?? [])].map((entry) => [
          entry.account.id,
          entry.balances,
        ]),
      ),
    [snapshot?.accountBalances, snapshot?.peopleBalances],
  );
  const recent = snapshot?.recentTransactions ?? [];
  const lastAccountIds = snapshot?.lastAccountIds;
  /** The account last used for this kind of entry, then for any entry, then the first one. */
  const defaultAccountFor = (entry: EditableKind): string =>
    lastUsed(accounts, [
      lastAccountIds?.[entry === 'exchange' ? 'transfer' : entry],
      lastAccountIds?.expense,
      lastAccountIds?.income,
      lastAccountIds?.transfer,
      lastAccountIds?.debt,
    ])?.id ?? '';
  const existingDraft = transaction ? draftFromTransaction(transaction) : null;
  const fixedKind: TransactionKind | null =
    transaction && (transaction.kind === 'opening' || transaction.kind === 'adjustment')
      ? transaction.kind
      : null;

  const [kind, setKind] = useState<EditableKind>(() => {
    if (existingDraft && existingDraft.kind !== 'opening' && existingDraft.kind !== 'adjustment') {
      // An exchange is stored as a transfer between two currencies.
      return existingDraft.kind === 'transfer' && existingDraft.toCurrency
        ? 'exchange'
        : existingDraft.kind;
    }
    return initialKind;
  });
  const [currency, setCurrency] = useState<string>(
    () =>
      existingDraft?.currency ??
      (initialCurrency && currencies.includes(initialCurrency) ? initialCurrency : undefined) ??
      currencies[0] ??
      'USD',
  );
  const digits = getCurrency(currency).fractionDigits;
  const otherCurrency = currencies.find((code) => code !== currency) ?? null;

  const [amountDraft, setAmountDraft] = useState<string>(() =>
    existingDraft
      ? trimDraft(
          minorToDecimalString(
            Math.abs(existingDraft.amountMinor),
            getCurrency(existingDraft.currency).fractionDigits,
          ),
        )
      : initialAmount && /^\d+(\.\d+)?$/.test(initialAmount)
        ? trimDraft(initialAmount)
        : '',
  );
  const exchange = kind === 'exchange';
  /**
   * A loan entry whose cash moves in the other currency, such as a dinar payable
   * settled in dollars. The party side is `currency`; the cash side the other one.
   */
  const [crossCurrency, setCrossCurrency] = useState<boolean>(() =>
    existingDraft
      ? existingDraft.kind === 'debt' &&
        Boolean(existingDraft.cashCurrency && existingDraft.cashCurrency !== existingDraft.currency)
      : Boolean(
          initialKind === 'debt' &&
          initialCashCurrency &&
          initialCashCurrency !== currency &&
          currencies.includes(initialCashCurrency),
        ),
  );
  const settling = kind === 'debt' && crossCurrency && otherCurrency !== null && !fixedKind;
  /** Two linked amounts and a rate: an exchange, or a settlement in another currency. */
  const linked = exchange || settling;
  /** The two currencies of an exchange; the amount given is always in `currency`. */
  const sides = { giveCurrency: currency, receiveCurrency: otherCurrency ?? currency };
  /** The amount received and the rate of an exchange; the amount given is `amountDraft`. */
  const [exchangeState, setExchangeState] = useState<ExchangeFields>(() => {
    const second =
      existingDraft?.kind === 'transfer' &&
      existingDraft.toCurrency &&
      existingDraft.toAmountMinor !== undefined
        ? { currency: existingDraft.toCurrency, minor: existingDraft.toAmountMinor }
        : existingDraft?.kind === 'debt' &&
            existingDraft.cashCurrency &&
            existingDraft.cashAmountMinor !== undefined
          ? { currency: existingDraft.cashCurrency, minor: existingDraft.cashAmountMinor }
          : null;
    return startExchangeFields({
      sides,
      give: second || crossCurrency ? amountDraft : '',
      receive: second
        ? trimDraft(minorToDecimalString(second.minor, getCurrency(second.currency).fractionDigits))
        : '',
      lastRate: snapshot?.lastExchangeRate,
      primaryCurrency: currencies[0],
    });
  });
  const exchangeFields: ExchangeFields = { ...exchangeState, give: amountDraft };
  const applyExchange = (next: ExchangeFields) => {
    setAmountDraft(next.give);
    setExchangeState(next);
    setError(null);
  };
  /** Which amount the keypad types into: the total, an exchange box or a share. */
  const [activeField, setActiveField] = useState<'main' | 'to' | 'rate' | number>(() =>
    // "Settle in USD" opens with the balance filled in, ready for the amount paid.
    !existingDraft && crossCurrency && amountDraft ? 'to' : 'main',
  );
  const scrollRef = useRef<ScrollViewInstance>(null);
  /** Set when a party joins the split, so the card scrolls into view above the keypad. */
  const [scrollToSplit, setScrollToSplit] = useState(false);
  /** Parties this expense was partly paid for, with their shares as typed. */
  const [shares, setShares] = useState<{ personId: string; draft: string }[]>(() =>
    existingDraft?.kind === 'expense' && existingDraft.shares
      ? existingDraft.shares.map((share) => ({
          personId: share.personId,
          draft: trimDraft(
            minorToDecimalString(
              share.amountMinor,
              getCurrency(existingDraft.currency).fractionDigits,
            ),
          ),
        }))
      : [],
  );
  const [signNegative] = useState(() =>
    Boolean(existingDraft && fixedKind && existingDraft.amountMinor < 0),
  );

  const [debtAction, setDebtAction] = useState<DebtAction>(() =>
    existingDraft?.kind === 'debt' ? existingDraft.action : (initialDebtAction ?? 'lend'),
  );
  const [personId, setPersonId] = useState<string>(() =>
    existingDraft?.kind === 'debt' ? existingDraft.personId : (initialPersonId ?? ''),
  );
  const [accountId, setAccountId] = useState<string>(() => {
    if (existingDraft)
      return existingDraft.kind === 'transfer'
        ? existingDraft.fromAccountId
        : existingDraft.accountId;
    return initialAccountId ?? defaultAccountFor(initialKind);
  });
  const [toAccountId, setToAccountId] = useState<string>(() => {
    if (existingDraft?.kind === 'transfer') return existingDraft.toAccountId;
    const from = initialAccountId ?? defaultAccountFor(initialKind);
    return accounts.find((account) => account.id !== from)?.id ?? '';
  });
  /** Where an exchange is received; until chosen, the same account it is paid from. */
  const [exchangeToId, setExchangeToId] = useState<string | null>(() =>
    existingDraft?.kind === 'transfer' && existingDraft.toCurrency
      ? existingDraft.toAccountId
      : null,
  );
  /** Once the account is picked by hand it stays put; until then it follows the entry kind. */
  const [accountTouched, setAccountTouched] = useState(
    () => Boolean(existingDraft) || Boolean(initialAccountId),
  );
  const [categoryIds, setCategoryIds] = useState<Record<'expense' | 'income', string>>(() => {
    const pick = (target: 'expense' | 'income') => {
      if (
        existingDraft &&
        (existingDraft.kind === 'expense' || existingDraft.kind === 'income') &&
        existingDraft.kind === target
      ) {
        return existingDraft.categoryId;
      }
      const ofKind = categories.filter(
        (category) => category.kind === target && !category.archivedAt,
      );
      const recentIds = recent
        .filter((item) => item.kind === target)
        .map((item) => item.categoryId);
      return lastUsed(ofKind, recentIds)?.id ?? '';
    };
    return { expense: pick('expense'), income: pick('income') };
  });
  const [postedDate, setPostedDate] = useState(() => existingDraft?.postedDate ?? todayIsoDate());
  const [note, setNote] = useState(() => existingDraft?.note ?? '');
  const [receipts, setReceipts] = useState<Receipt[]>(existingReceipts);
  const [pendingReceipt, setPendingReceipt] = useState<Receipt | null>(null);
  const [picker, setPicker] = useState<
    'account' | 'category' | 'attach' | 'person' | 'party' | 'share' | null
  >(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!receiptId) return;
    let cancelled = false;
    void services.receipts.get(receiptId).then((receipt) => {
      if (!cancelled && receipt) setPendingReceipt(receipt);
    });
    return () => {
      cancelled = true;
    };
  }, [receiptId, services.receipts]);

  const account =
    accounts.find((item) => item.id === accountId) ?? people.find((item) => item.id === accountId);
  const person = people.find((item) => item.id === personId);
  const exchangeToAccountId = exchangeToId ?? accountId;
  const toAccount = accounts.find(
    (item) => item.id === (exchange ? exchangeToAccountId : toAccountId),
  );
  const categoryKind: 'expense' | 'income' = kind === 'income' ? 'income' : 'expense';
  const category = categories.find((item) => item.id === categoryIds[categoryKind]);
  const effectiveKind: keyof typeof KIND_LABELS =
    fixedKind ?? (kind === 'exchange' ? 'transfer' : kind);
  const title =
    exchange && !fixedKind
      ? mode === 'edit'
        ? 'Edit exchange'
        : 'New exchange'
      : kind === 'debt' && !fixedKind
        ? mode === 'edit'
          ? 'Edit loan entry'
          : 'New loan entry'
        : mode === 'edit'
          ? `Edit ${KIND_LABELS[effectiveKind].toLowerCase()}`
          : `New ${KIND_LABELS[effectiveKind].toLowerCase()}`;
  const accent =
    kind === 'income'
      ? theme.colors.income
      : kind === 'transfer' || kind === 'exchange'
        ? theme.colors.transfer
        : kind === 'debt'
          ? theme.colors.primary
          : theme.colors.expense;

  const chooseAccount = (id: string) => {
    setAccountTouched(true);
    setAccountId(id);
    if (id === toAccountId) {
      setToAccountId(accounts.find((item) => item.id !== id)?.id ?? '');
    }
  };

  /**
   * Switching kind moves an untouched account to the one last used for that kind,
   * and a kind that needs your own cash or bank account drops a party picked earlier.
   */
  const changeKind = (next: EditableKind) => {
    setKind(next);
    setError(null);
    setActiveField('main');
    const wasOnParty = people.some((item) => item.id === accountId);
    const ownAccountOnly = next === 'transfer' || next === 'exchange' || next === 'debt';
    if (!accountTouched || (ownAccountOnly && wasOnParty)) {
      const nextAccount = defaultAccountFor(next);
      setAccountId(nextAccount);
      if (nextAccount === toAccountId) {
        setToAccountId(accounts.find((item) => item.id !== nextAccount)?.id ?? '');
      }
    }
  };

  const parsedAmount = parseAmount(amountDraft, digits);
  const amountMinor = parsedAmount.ok ? parsedAmount.minor : 0;
  const parsedReceive = otherCurrency
    ? parseAmount(exchangeState.receive, getCurrency(otherCurrency).fractionDigits)
    : null;
  const receiveMinor = linked && parsedReceive?.ok ? parsedReceive.minor : 0;
  const toAmountMinor = exchange ? receiveMinor : amountMinor;
  const fromSide: MoneySide =
    kind === 'transfer' || kind === 'exchange'
      ? { kind: 'transfer', side: 'from' }
      : kind === 'debt'
        ? { kind: 'debt', action: debtAction }
        : { kind };
  const fromLabel =
    kind === 'transfer'
      ? 'From'
      : kind === 'income' || (kind === 'debt' && !debtGoesToPerson(debtAction))
        ? 'Received into'
        : 'Paid from';
  const onParty = account?.accountClass === 'person';
  /** Active cash and bank accounts, plus an archived one an older entry already uses. */
  const choosable = (id: string) => {
    const archived = snapshot?.allAccounts.find(
      (item) => item.id === id && item.accountClass === 'money' && item.archivedAt,
    );
    return archived ? [...accounts, archived] : accounts;
  };

  const splitting = kind === 'expense' && !fixedKind && !onParty && shares.length > 0;
  const shareMinors = shares.map((share) => {
    const parsed = parseAmount(share.draft, digits);
    return parsed.ok ? parsed.minor : 0;
  });
  const ownMinor = ownShareOf(
    amountMinor,
    shareMinors.map((minor) => ({ amountMinor: minor })),
  );

  const addShare = (person: Account) => {
    const existing = shares.findIndex((share) => share.personId === person.id);
    if (existing >= 0) {
      setActiveField(existing);
      return;
    }
    setShares([...shares, { personId: person.id, draft: '' }]);
    setActiveField(shares.length);
    setScrollToSplit(true);
    setError(null);
  };

  const removeShare = (index: number) => {
    setShares(shares.filter((_, position) => position !== index));
    setActiveField((current) =>
      typeof current === 'number'
        ? current === index
          ? 'main'
          : current > index
            ? current - 1
            : current
        : current,
    );
  };

  /** Equal parts for everyone including you; any odd cent stays with you. */
  const splitEqually = () => {
    const parts = splitEvenly(amountMinor, shares.length + 1);
    setShares(
      shares.map((share, index) => ({
        ...share,
        draft: trimDraft(minorToDecimalString(parts[index + 1] ?? 0, digits)),
      })),
    );
    setError(null);
  };

  /** A payment wholly for one colleague is a loan given to them, not your expense. */
  const postSplitAsLoan = () => {
    const only = shares[0];
    if (!only) return;
    setKind('debt');
    setDebtAction('lend');
    setPersonId(only.personId);
    setShares([]);
    setActiveField('main');
    setError(null);
  };

  /** Turns a loan entry into one paid or received in the other currency, and back. */
  const startSettling = () => {
    if (!otherCurrency) return;
    setCrossCurrency(true);
    setExchangeState(
      startExchangeFields({
        sides,
        give: amountDraft,
        lastRate: snapshot?.lastExchangeRate,
        primaryCurrency: currencies[0],
      }),
    );
    setActiveField(amountDraft ? 'to' : 'main');
    setError(null);
  };
  const stopSettling = () => {
    setCrossCurrency(false);
    setActiveField('main');
    setError(null);
  };

  const debtPreview = (() => {
    if (kind !== 'debt' || !person) return null;
    const current = balances.get(person.id)?.[currency] ?? 0;
    const parsed = parseAmount(amountDraft, digits);
    const change = parsed.ok ? parsed.minor : 0;
    const after = current + (debtGoesToPerson(debtAction) ? change : -change);
    return { current, after };
  })();

  const switchCurrency = (code: string) => {
    if (code === currency) return;
    setCurrency(code);
    setAmountDraft('');
    setShares((current) => current.map((share) => ({ ...share, draft: '' })));
    setActiveField('main');
  };

  const attach = async (source: 'camera' | 'library') => {
    setPicker(null);
    const image = source === 'camera' ? await captureFromCamera() : await pickFromLibrary();
    if (!image) return;
    try {
      const receipt = await services.receipts.capture(image);
      setReceipts((current) => [...current, receipt]);
      haptics.light();
    } catch (caught) {
      showToast(caught instanceof Error ? caught.message : 'The photo could not be saved.', {
        tone: 'danger',
      });
    }
  };

  const buildDraft = (): TransactionDraft | null => {
    const parsed = parseAmount(amountDraft, digits);
    if (!parsed.ok || parsed.minor <= 0) {
      setError('Enter an amount above zero.');
      return null;
    }
    const base = { postedDate, note: note.trim() };
    if (fixedKind) {
      return {
        kind: fixedKind,
        accountId,
        currency,
        amountMinor: signNegative ? -parsed.minor : parsed.minor,
        ...base,
      };
    }
    if (kind === 'debt') {
      if (!personId) {
        setError('Choose a party.');
        return null;
      }
      if (settling && otherCurrency) {
        if (receiveMinor <= 0) {
          setError(
            `Enter the amount ${debtGoesToPerson(debtAction) ? 'paid' : 'received'} in ${otherCurrency}, or the rate.`,
          );
          setActiveField('to');
          return null;
        }
        return {
          kind: 'debt',
          action: debtAction,
          personId,
          accountId,
          currency,
          amountMinor: parsed.minor,
          cashCurrency: otherCurrency,
          cashAmountMinor: receiveMinor,
          ...base,
        };
      }
      return {
        kind: 'debt',
        action: debtAction,
        personId,
        accountId,
        currency,
        amountMinor: parsed.minor,
        ...base,
      };
    }
    if (kind === 'exchange') {
      if (!otherCurrency) {
        setError('An exchange needs two currencies. Add a second one in Settings.');
        return null;
      }
      if (receiveMinor <= 0) {
        setError(`Enter the amount received in ${otherCurrency}, or the rate.`);
        setActiveField('to');
        return null;
      }
      return {
        kind: 'transfer',
        fromAccountId: accountId,
        toAccountId: exchangeToAccountId,
        currency,
        amountMinor: parsed.minor,
        toCurrency: otherCurrency,
        toAmountMinor: receiveMinor,
        ...base,
      };
    }
    if (kind === 'transfer') {
      return {
        kind,
        fromAccountId: accountId,
        toAccountId,
        currency,
        amountMinor: parsed.minor,
        ...base,
      };
    }
    if (kind === 'expense' && splitting) {
      const missing = shareMinors.findIndex((minor) => minor <= 0);
      if (missing >= 0) {
        const name = people.find((item) => item.id === shares[missing]?.personId)?.name;
        setError(`Enter ${name ? `${name}'s` : 'each'} share, or remove them from the split.`);
        setActiveField(missing);
        return null;
      }
      return {
        kind,
        accountId,
        currency,
        amountMinor: parsed.minor,
        categoryId: categoryIds[categoryKind],
        ...base,
        shares: shares.map((share, index) => ({
          personId: share.personId,
          amountMinor: shareMinors[index] ?? 0,
        })),
      };
    }
    return {
      kind,
      accountId,
      currency,
      amountMinor: parsed.minor,
      categoryId: categoryIds[categoryKind],
      ...base,
    };
  };

  /** Names the account in the confirmation, so a wrong choice is noticed straight away. */
  const postedMessage = (): string => {
    const amount = formatMoney(amountMinor, currency, { masked });
    const name = account?.name ?? 'the account';
    if (fixedKind) return `${KIND_LABELS[effectiveKind]} posted.`;
    if (kind === 'debt') {
      const direction = debtGoesToPerson(debtAction) ? 'from' : 'into';
      if (settling && otherCurrency) {
        const cash = formatMoney(receiveMinor, otherCurrency, { masked });
        return `${DEBT_TOASTS[debtAction]} ${cash} ${direction} ${name} for ${amount}.`;
      }
      return `${DEBT_TOASTS[debtAction]} ${amount} ${direction} ${name}.`;
    }
    if (kind === 'exchange') {
      const received = formatMoney(receiveMinor, otherCurrency ?? currency, { masked });
      return exchangeToAccountId === accountId
        ? `Exchanged ${amount} for ${received} in ${name}.`
        : `Exchanged ${amount} from ${name} for ${received} into ${toAccount?.name ?? ''}.`;
    }
    if (kind === 'transfer') return `Transfer posted: ${name} → ${toAccount?.name ?? ''}.`;
    if (splitting) {
      const names = shares.map(
        (share) => people.find((item) => item.id === share.personId)?.name ?? 'party',
      );
      return `Paid ${amount} from ${name}: your expense ${formatMoney(ownMinor, currency, { masked })}, receivable from ${names.join(', ')}.`;
    }
    if (onParty) {
      return kind === 'income'
        ? `Income of ${amount} posted, receivable from ${name}.`
        : `Expense of ${amount} posted, paid by ${name}.`;
    }
    return kind === 'income'
      ? `Income of ${amount} posted to ${name}.`
      : `Expense of ${amount} posted from ${name}.`;
  };

  const save = async () => {
    if (saving) return;
    setError(null);
    const draft = buildDraft();
    if (!draft) {
      haptics.warning();
      return;
    }
    setSaving(true);
    try {
      let savedId = '';
      await mutate(async (s) => {
        let saved: TransactionWithLines;
        if (mode === 'edit' && transaction) {
          saved = await s.ledger.updateTransaction(transaction.id, draft);
        } else if (pendingReceipt) {
          saved = await s.receipts.recordTransaction(pendingReceipt.id, draft);
        } else {
          saved = await s.ledger.createTransaction(draft);
        }
        for (const receipt of receipts) {
          if (receipt.transactionId !== saved.id) await s.receipts.attach(receipt.id, saved.id);
        }
        savedId = saved.id;
      });
      haptics.success();
      showToast(mode === 'edit' ? 'Changes saved.' : postedMessage(), {
        tone: 'success',
        action:
          mode === 'create' && savedId
            ? {
                label: 'Edit',
                onPress: () =>
                  router.push({ pathname: '/transaction/edit/[id]', params: { id: savedId } }),
              }
            : undefined,
      });
      if (router.canGoBack()) router.back();
      else router.replace('/');
    } catch (caught) {
      haptics.error();
      setError(
        caught instanceof LedgerError
          ? (caught.errors[0]?.message ?? caught.message)
          : caught instanceof Error
            ? caught.message
            : 'Could not save.',
      );
    } finally {
      setSaving(false);
    }
  };

  const amountDisplay = (
    draft: string,
    code: string,
    active: boolean,
    onPress: () => void,
    label?: string,
  ) => {
    const info = getCurrency(code);
    const text = formatAmountDraft(draft);
    return (
      <PressableScale
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={`${label ?? 'Amount'} ${text} ${code}`}
        style={styles.amountBlock}
        scaleTo={0.99}
      >
        {label ? (
          <AppText variant="micro" tone="muted">
            {label}
          </AppText>
        ) : null}
        <View style={styles.amountRow}>
          {info.symbolPosition === 'before' ? (
            <AppText variant="heading" tone={active ? 'text' : 'subtle'}>
              {info.symbol}
            </AppText>
          ) : null}
          <AppText
            variant="amountHero"
            color={active ? accent : theme.colors.textSubtle}
            numberOfLines={1}
            adjustsFontSizeToFit
          >
            {text}
          </AppText>
          {info.symbolPosition === 'after' ? (
            <AppText variant="heading" tone={active ? 'text' : 'subtle'}>
              {info.code}
            </AppText>
          ) : null}
        </View>
      </PressableScale>
    );
  };

  const allReceipts = pendingReceipt ? [pendingReceipt, ...receipts] : receipts;

  return (
    <Screen
      scroll={false}
      edges={['top', 'bottom']}
      header={{
        title,
        close: true,
        right: (
          <Button
            label={saving ? 'Saving' : 'Save'}
            onPress={() => void save()}
            size="sm"
            loading={saving}
            testID="save-transaction"
          />
        ),
      }}
      contentStyle={styles.content}
    >
      <ScrollView
        ref={scrollRef}
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {!fixedKind && mode === 'create' ? (
          <SegmentedControl
            options={KIND_OPTIONS.map((option) => ({
              ...option,
              color:
                option.value === 'income'
                  ? theme.colors.income
                  : option.value === 'transfer' || option.value === 'exchange'
                    ? theme.colors.transfer
                    : option.value === 'debt'
                      ? theme.colors.primary
                      : theme.colors.expense,
            }))}
            value={kind}
            onChange={changeKind}
          />
        ) : null}

        {kind === 'debt' && !fixedKind ? (
          <View style={styles.actionGrid}>
            {DEBT_ACTIONS.map((action) => {
              const info = DEBT_ACTION_INFO[action];
              const selected = action === debtAction;
              return (
                <PressableScale
                  key={action}
                  onPress={() => setDebtAction(action)}
                  haptic
                  accessibilityRole="radio"
                  aria-checked={selected}
                  testID={`debt-action-${action}`}
                  style={[
                    styles.actionTile,
                    {
                      borderRadius: theme.radii.lg,
                      backgroundColor: selected ? theme.colors.primarySoft : theme.colors.surface,
                      borderColor: selected ? theme.colors.primary : theme.colors.border,
                    },
                  ]}
                >
                  <Icon
                    name={info.icon}
                    size={22}
                    color={selected ? theme.colors.primary : theme.colors.textMuted}
                    outline={!selected}
                  />
                  <AppText variant="labelStrong" tone={selected ? 'primary' : 'text'}>
                    {info.label}
                  </AppText>
                  <AppText variant="caption" tone="muted" numberOfLines={2}>
                    {info.helper}
                  </AppText>
                </PressableScale>
              );
            })}
          </View>
        ) : null}

        {linked && !fixedKind ? (
          <ExchangeCard
            giveLabel={
              settling ? SETTLE_LABELS[debtAction](person?.name ?? 'the party') : undefined
            }
            receiveLabel={
              settling ? (debtGoesToPerson(debtAction) ? 'You pay' : 'You receive') : undefined
            }
            giveCurrency={sides.giveCurrency}
            receiveCurrency={sides.receiveCurrency}
            giveDraft={amountDraft}
            receiveDraft={exchangeState.receive}
            rate={shownRate(exchangeFields, sides)}
            rateBase={exchangeState.rateBase}
            rateQuote={rateQuoteCurrency(exchangeFields, sides)}
            active={
              activeField === 'main'
                ? 'give'
                : activeField === 'to'
                  ? 'receive'
                  : activeField === 'rate'
                    ? 'rate'
                    : null
            }
            onFocus={(field: ExchangeField) =>
              setActiveField(field === 'give' ? 'main' : field === 'receive' ? 'to' : 'rate')
            }
            onSwap={() => {
              if (!otherCurrency) return;
              // The currencies change places, and the amounts go with them.
              applyExchange(swapSides(exchangeFields, sides));
              setCurrency(otherCurrency);
            }}
            onFlipRate={() => applyExchange(flipRate(exchangeFields, sides))}
            lastRate={snapshot?.lastExchangeRate ?? null}
            onUseLastRate={() => {
              const quote = snapshot?.lastExchangeRate;
              if (quote) applyExchange(applyQuote(exchangeFields, quote, sides));
            }}
          />
        ) : (
          <View
            style={[
              styles.amountCard,
              {
                backgroundColor: theme.colors.surface,
                borderColor: theme.colors.border,
                borderRadius: theme.radii.xxl,
              },
            ]}
          >
            {amountDisplay(
              amountDraft,
              currency,
              activeField === 'main',
              () => setActiveField('main'),
              splitting ? 'Total paid' : undefined,
            )}
            {currencies.length > 1 ? (
              <View style={styles.currencyRow}>
                <CurrencyToggle
                  currencies={currencies}
                  value={currency}
                  onChange={switchCurrency}
                />
              </View>
            ) : null}
          </View>
        )}

        {kind === 'debt' && !fixedKind && otherCurrency ? (
          <View style={styles.inlineChip}>
            {settling ? (
              <Chip
                label={`Use ${currency} only`}
                icon="close-circle"
                size="sm"
                onPress={stopSettling}
              />
            ) : (
              <Chip
                label={`${debtGoesToPerson(debtAction) ? 'Pay' : 'Receive'} in ${otherCurrency} instead`}
                icon="swap-horizontal"
                size="sm"
                onPress={startSettling}
              />
            )}
          </View>
        ) : null}

        {kind === 'debt' && !fixedKind ? (
          <Card padded={false}>
            <SelectRow
              label="Party"
              value={person?.name ?? ''}
              placeholder="Choose or add"
              leading={
                person ? (
                  <PersonAvatar name={person.name} color={person.color} size={28} />
                ) : undefined
              }
              icon="person"
              onPress={() => setPicker('person')}
              last
            />
          </Card>
        ) : null}

        {!fixedKind && onParty && account ? (
          <View style={styles.block}>
            <AppText variant="labelStrong">
              {kind === 'income' ? 'On account from a party' : 'Paid by a party'}
            </AppText>
            <Card padded={false}>
              <SelectRow
                label="Party"
                value={account.name}
                leading={<PersonAvatar name={account.name} color={account.color} size={28} />}
                icon="person"
                onPress={() => setPicker('party')}
                last
              />
            </Card>
            <AppText variant="caption" tone="muted">
              {kind === 'income'
                ? 'Posted to the party as a receivable until it is collected.'
                : 'The party paid on your behalf; posted as a payable to them.'}
            </AppText>
            <View style={styles.inlineChip}>
              <Chip
                label="Use cash or bank instead"
                icon="wallet"
                size="sm"
                onPress={() => chooseAccount(defaultAccountFor(kind))}
              />
            </View>
          </View>
        ) : null}

        {!fixedKind && !onParty ? (
          <AccountChooser
            label={fromLabel}
            accounts={choosable(accountId)}
            value={accountId}
            currency={settling ? sides.receiveCurrency : currency}
            balances={balances}
            changeMinor={moneyAccountChange(fromSide, settling ? receiveMinor : amountMinor)}
            onChange={(selected) => chooseAccount(selected.id)}
            testID="from-account"
            footer={
              !splitting && (kind === 'expense' || kind === 'income') ? (
                <View style={styles.footerChips}>
                  {kind === 'expense' ? (
                    <Chip
                      label="Split with a party"
                      icon="people"
                      size="sm"
                      onPress={() => setPicker('share')}
                    />
                  ) : null}
                  <Chip
                    label={
                      kind === 'income' ? 'On account from a party' : 'Paid by a party instead'
                    }
                    icon="person"
                    size="sm"
                    onPress={() => setPicker('party')}
                  />
                </View>
              ) : undefined
            }
          />
        ) : null}

        {splitting ? (
          <View
            onLayout={(event) => {
              if (!scrollToSplit) return;
              setScrollToSplit(false);
              scrollRef.current?.scrollTo({ y: event.nativeEvent.layout.y - 8, animated: true });
            }}
          >
            <SplitCard
              currency={currency}
              rows={shares.map((share, index) => ({
                person: people.find((item) => item.id === share.personId),
                draft: share.draft,
                active: activeField === index,
              }))}
              ownMinor={ownMinor}
              totalMinor={amountMinor}
              onFocus={(index) => setActiveField(index)}
              onRemove={removeShare}
              onAdd={() => setPicker('share')}
              onSplitEqually={splitEqually}
              onPostAsLoan={shares.length === 1 ? postSplitAsLoan : undefined}
            />
          </View>
        ) : null}

        {kind === 'transfer' && !fixedKind ? (
          <AccountChooser
            label="To"
            accounts={choosable(toAccountId)}
            value={toAccountId}
            currency={currency}
            balances={balances}
            changeMinor={moneyAccountChange({ kind: 'transfer', side: 'to' }, toAmountMinor)}
            onChange={(selected) => setToAccountId(selected.id)}
            disabledId={accountId}
            testID="to-account"
          />
        ) : null}

        {exchange && !fixedKind ? (
          <AccountChooser
            label="Received into"
            accounts={choosable(exchangeToAccountId)}
            value={exchangeToAccountId}
            currency={sides.receiveCurrency}
            balances={balances}
            changeMinor={moneyAccountChange({ kind: 'transfer', side: 'to' }, toAmountMinor)}
            onChange={(selected) => setExchangeToId(selected.id)}
            testID="to-account"
          />
        ) : null}

        <Card padded={false}>
          {fixedKind ? (
            <SelectRow
              label={account?.accountClass === 'person' ? 'Party' : 'Account'}
              value={account?.name ?? ''}
              leading={
                account ? (
                  account.accountClass === 'person' ? (
                    <PersonAvatar name={account.name} color={account.color} size={28} />
                  ) : (
                    <IconBadge icon={account.icon} color={account.color} size={28} solid />
                  )
                ) : undefined
              }
              icon="wallet"
              onPress={() => setPicker('account')}
            />
          ) : null}
          {(kind === 'expense' || kind === 'income') && !fixedKind ? (
            <SelectRow
              label="Category"
              value={category?.name ?? ''}
              leading={
                category ? (
                  <IconBadge icon={category.icon} color={category.color} size={28} outline />
                ) : undefined
              }
              icon="pricetag"
              onPress={() => setPicker('category')}
            />
          ) : null}
          <InputRow
            label="Note"
            icon="create"
            value={note}
            onChangeText={setNote}
            placeholder="Optional"
            maxLength={500}
            returnKeyType="done"
            last
          />
        </Card>

        {debtPreview && person ? (
          <Card muted>
            <View style={styles.previewRow}>
              <View style={styles.switchText}>
                <AppText variant="caption" tone="muted">
                  Current balance
                </AppText>
                <DebtBalanceText
                  balanceMinor={debtPreview.current}
                  currency={currency}
                  name={person.name}
                  variant="label"
                />
              </View>
              <Icon name="arrow-forward" size={18} color={theme.colors.textSubtle} />
              <View style={styles.switchText}>
                <AppText variant="caption" tone="muted">
                  After posting
                </AppText>
                <DebtBalanceText
                  balanceMinor={debtPreview.after}
                  currency={currency}
                  name={person.name}
                  variant="labelStrong"
                  testID="debt-preview-after"
                />
              </View>
            </View>
          </Card>
        ) : null}

        <View style={styles.block}>
          <AppText variant="labelStrong">Date</AppText>
          <DateField value={postedDate} onChange={setPostedDate} />
        </View>

        <View style={styles.block}>
          <View style={styles.receiptHeader}>
            <AppText variant="labelStrong">Receipt</AppText>
            <Chip label="Add photo" icon="camera" size="sm" onPress={() => setPicker('attach')} />
          </View>
          {allReceipts.length > 0 ? (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.receiptRow}
            >
              {allReceipts.map((receipt) => (
                <ReceiptThumbnail
                  key={receipt.id}
                  fileName={receipt.fileName}
                  size={72}
                  onPress={() =>
                    router.push({ pathname: '/receipt/[id]', params: { id: receipt.id } })
                  }
                />
              ))}
            </ScrollView>
          ) : (
            <AppText variant="caption" tone="subtle">
              Optional. Attach the invoice or receipt for this entry.
            </AppText>
          )}
        </View>

        {error ? (
          <View
            style={[
              styles.error,
              { backgroundColor: theme.colors.dangerSoft, borderRadius: theme.radii.md },
            ]}
          >
            <Icon name="alert-circle" size={18} color={theme.colors.danger} />
            <AppText variant="label" tone="danger" style={styles.errorText}>
              {error}
            </AppText>
          </View>
        ) : null}
      </ScrollView>

      <View
        style={[
          styles.keypad,
          { borderTopColor: theme.colors.border, backgroundColor: theme.colors.background },
        ]}
      >
        <AmountKeypad
          value={
            linked && activeField === 'to'
              ? exchangeState.receive
              : linked && activeField === 'rate'
                ? shownRate(exchangeFields, sides)
                : typeof activeField === 'number'
                  ? (shares[activeField]?.draft ?? '')
                  : amountDraft
          }
          onChange={(next) => {
            setError(null);
            if (linked) {
              applyExchange(
                activeField === 'to'
                  ? editReceive(exchangeFields, next, sides)
                  : activeField === 'rate'
                    ? editRate(exchangeFields, next, sides)
                    : editGive(exchangeFields, next, sides),
              );
            } else if (typeof activeField === 'number') {
              const index = activeField;
              setShares((current) =>
                current.map((share, position) =>
                  position === index ? { ...share, draft: next } : share,
                ),
              );
            } else setAmountDraft(next);
          }}
          fractionDigits={
            linked && activeField === 'rate'
              ? RATE_MAX_DECIMALS
              : linked && activeField === 'to'
                ? getCurrency(sides.receiveCurrency).fractionDigits
                : digits
          }
        />
      </View>

      <AccountPickerSheet
        visible={picker === 'account'}
        onClose={() => setPicker(null)}
        accounts={accounts}
        balances={balances}
        currencies={currencies}
        value={accountId}
        title="Account"
        onSelect={(selected: Account) => setAccountId(selected.id)}
      />
      <PersonPickerSheet
        visible={picker === 'party'}
        onClose={() => setPicker(null)}
        people={people}
        balances={balances}
        currencies={currencies}
        value={onParty ? accountId : ''}
        onSelect={(selected: Account) => chooseAccount(selected.id)}
        onCreate={(name) => mutate((s) => s.setup.createPerson({ name }))}
      />
      <PersonPickerSheet
        visible={picker === 'share'}
        onClose={() => setPicker(null)}
        people={people}
        balances={balances}
        currencies={currencies}
        value=""
        onSelect={addShare}
        onCreate={(name) => mutate((s) => s.setup.createPerson({ name }))}
      />
      <PersonPickerSheet
        visible={picker === 'person'}
        onClose={() => setPicker(null)}
        people={people}
        balances={balances}
        currencies={currencies}
        value={personId}
        onSelect={(selected: Account) => setPersonId(selected.id)}
        onCreate={(name) => mutate((s) => s.setup.createPerson({ name }))}
      />
      <CategoryPickerSheet
        visible={picker === 'category'}
        onClose={() => setPicker(null)}
        categories={categories}
        kind={categoryKind}
        value={categoryIds[categoryKind]}
        onSelect={(selected: Category) =>
          setCategoryIds((current) => ({ ...current, [categoryKind]: selected.id }))
        }
        onManage={() => {
          setPicker(null);
          router.push('/settings/categories');
        }}
      />
      <BottomSheet
        visible={picker === 'attach'}
        onClose={() => setPicker(null)}
        title="Attach a receipt"
        scroll={false}
      >
        <Button
          label="Take a photo"
          icon="camera"
          variant="secondary"
          onPress={() => void attach('camera')}
          fullWidth
        />
        <Button
          label="Choose from photos"
          icon="images"
          variant="secondary"
          onPress={() => void attach('library')}
          fullWidth
        />
      </BottomSheet>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: {
    paddingHorizontal: 0,
    gap: 0,
    paddingBottom: 0,
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: 20,
    gap: 16,
    paddingBottom: 16,
  },
  amountCard: {
    paddingVertical: 18,
    paddingHorizontal: 16,
    borderWidth: StyleSheet.hairlineWidth,
    gap: 10,
  },
  amountBlock: {
    alignItems: 'center',
    gap: 2,
  },
  amountRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    maxWidth: '100%',
  },
  currencyRow: {
    alignSelf: 'center',
    width: 180,
  },
  block: {
    gap: 8,
  },
  inlineChip: {
    flexDirection: 'row',
  },
  footerChips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  actionGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  actionTile: {
    flexBasis: '47%',
    flexGrow: 1,
    padding: 12,
    gap: 4,
    borderWidth: 1,
  },
  previewRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  switchText: {
    flex: 1,
    gap: 2,
  },
  receiptHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  receiptRow: {
    gap: 10,
  },
  error: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 12,
  },
  errorText: {
    flex: 1,
  },
  keypad: {
    paddingHorizontal: 12,
    paddingTop: 10,
    paddingBottom: 6,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
});
