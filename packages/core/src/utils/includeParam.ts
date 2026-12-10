/**
 * An `include` as the server reads it in a query string: one comma-separated
 * value. An empty one (`""`, `[]`) counts as none, so `undefined` comes back
 * and the param is left out.
 */
export function includeParam(
  include: string | readonly string[] | null | undefined,
): string | undefined {
  if (include === undefined || include === null) return undefined;
  const value = Array.isArray(include) ? include.join(",") : (include as string);
  return value.length > 0 ? value : undefined;
}

/**
 * `body` with `include` added when one is given (a POST/PATCH sends
 * `include` in its JSON body). Without one the body goes as it is.
 */
export function withInclude<T extends Record<string, unknown>>(
  body: T,
  include: string | readonly string[] | null | undefined,
): T & { include?: string | string[] } {
  if (include === undefined || include === null) return body;
  if (Array.isArray(include) && include.length === 0) return body;
  if (include === "") return body;
  return { ...body, include: include as string | string[] };
}

/**
 * The axios config for a request whose only query param is `include`:
 * `{ params: { include } }`, or `undefined` (no config at all) without one.
 */
export function includeConfig(
  include: string | readonly string[] | null | undefined,
): { params: { include: string } } | undefined {
  const value = includeParam(include);
  return value === undefined ? undefined : { params: { include: value } };
}

/**
 * Whether an `include` (one value, a comma string or an array) asks for
 * `"files"`.
 */
export function includesFiles(
  include: string | readonly string[] | null | undefined,
): boolean {
  if (include === undefined || include === null) return false;
  const values = Array.isArray(include) ? include : [include as string];
  return values
    .flatMap((value) => value.split(","))
    .some((value) => value.trim().toLowerCase() === "files");
}

/**
 * `include` with `"files"` in it: the caller's values (a comma string or an
 * array) plus `"files"` when it isn't there yet. `useLiveChatMessages` uses it
 * so the messages it holds always come with their files and avatars.
 */
export function withFiles<T extends string>(
  include: T | readonly T[] | null | undefined,
): Array<T | "files"> {
  const values = (include === undefined || include === null
    ? []
    : Array.isArray(include)
      ? [...include]
      : [include as T])
    .flatMap((part) => part.split(","))
    .map((part) => part.trim())
    .filter((part) => part.length > 0) as Array<T | "files">;
  if (!values.some((value) => value.toLowerCase() === "files")) values.push("files");
  return values;
}
