// The list of known failures: { page: { rule: [message, ...] } }. Messages have
// no line numbers, so editing other parts of a page doesn't change its entries.

export function group(failures) {
  const out = {};
  const sorted = [...failures].sort((a, b) => compare(key(a), key(b)));
  for (const { page, rule, message } of sorted) ((out[page] ??= {})[rule] ??= []).push(message);
  return out;
}

/** Splits failures into `added` and `accepted`; `fixed` are the entries left over. */
export function compareWithBaseline(failures, baseline, inScope = () => true) {
  const left = new Map();
  for (const entry of entries(baseline)) {
    if (inScope(entry.page, entry.rule)) left.set(key(entry), [...(left.get(key(entry)) ?? []), entry]);
  }
  const added = [];
  const accepted = [];
  for (const failure of failures) {
    const match = left.get(key(failure))?.pop();
    (match ? accepted : added).push(failure);
  }
  return { added, accepted, fixed: [...left.values()].flat() };
}

export function withoutFixed(baseline, fixed) {
  const drop = new Map();
  for (const f of fixed) drop.set(key(f), (drop.get(key(f)) ?? 0) + 1);
  return group(
    entries(baseline).filter((entry) => {
      const times = drop.get(key(entry)) ?? 0;
      if (times > 0) drop.set(key(entry), times - 1);
      return times === 0;
    }),
  );
}

function entries(baseline) {
  return Object.entries(baseline).flatMap(([page, rules]) =>
    Object.entries(rules).flatMap(([rule, messages]) => messages.map((message) => ({ page, rule, message }))),
  );
}

function key({ page, rule, message }) {
  return `${page}\n${rule}\n${message}`;
}

function compare(a, b) {
  return a < b ? -1 : a > b ? 1 : 0;
}
