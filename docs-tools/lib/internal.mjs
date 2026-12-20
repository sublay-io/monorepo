// Reads internal.json: what is deliberately left out of the docs, and why.

const KINDS = ["routes", "exports", "functions", "params"];

/** `has(kind, name)` says whether something is listed; `unused()` finds leftovers. */
export function createInternal(lists) {
  const used = new Set();
  const listed = new Set();
  for (const kind of Object.keys(lists)) {
    if (!KINDS.includes(kind)) throw new Error(`internal.json: unknown list "${kind}"`);
    for (const { names, reason } of lists[kind]) {
      if (!names?.length || !reason) throw new Error(`internal.json: every entry in "${kind}" needs names and a reason`);
      for (const name of names) listed.add(`${kind} ${name}`);
    }
  }
  return {
    has(kind, name) {
      const key = `${kind} ${name}`;
      if (listed.has(key)) used.add(key);
      return listed.has(key);
    },
    unused: () => [...listed].filter((key) => !used.has(key)),
  };
}
