/**
 * The stock after each movement, for a ledger listed newest first. What is on hand now is the
 * balance after the newest movement; each older one is that, less everything that came after it.
 * Works page by page: loading older pages only adds rows at the end.
 */
export function balancesAfter(deltas: readonly number[], onHandNow: number): number[] {
  const balances: number[] = [];
  let balance = onHandNow;
  for (const delta of deltas) {
    balances.push(balance);
    balance -= delta;
  }
  return balances;
}
