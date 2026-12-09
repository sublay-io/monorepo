/** A filter flag as the API takes it: `"true"` / `"false"`; left out when not set. */
export function flagParam(
  value: boolean | null | undefined
): "true" | "false" | undefined {
  return value == null ? undefined : value ? "true" : "false";
}

/**
 * A reaction sort as it may be sent: only with a `top` sort. The server
 * refuses `sortByReaction` (and `replySortByReaction`) with any other sort, so
 * it is dropped instead.
 */
export function reactionForTopSort<R>(
  sortBy: string | null | undefined,
  reaction: R | null | undefined
): R | undefined {
  return sortBy === "top" && reaction != null ? reaction : undefined;
}
