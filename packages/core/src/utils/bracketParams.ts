/**
 * Flattens a filter object into bracket-notation query params
 * (`titleFilters[hasTitle]`, `metadataFilters[includes][rank]`, ...), which the
 * server's query parser rebuilds into the object.
 *
 * `null` and `undefined` values mean "not set" and are left out. Booleans are
 * sent as `"true"` / `"false"`, the strings the API's filter flags
 * (`hasTitle`, `hasContent`, `hasAttachments`, `hasDescription`) accept.
 */
export function serializeBracketParams(
  obj: object | null | undefined,
  prefix: string,
): Record<string, unknown> {
  const params: Record<string, unknown> = {};
  if (obj == null) return params;

  for (const [key, value] of Object.entries(obj)) {
    const paramKey = prefix ? `${prefix}[${key}]` : key;

    if (value === null || value === undefined) continue;

    if (Array.isArray(value)) {
      value.forEach((item, index) => {
        if (item === null || item === undefined) return;
        if (typeof item === "object") {
          Object.assign(
            params,
            serializeBracketParams(item, `${paramKey}[${index}]`),
          );
        } else {
          params[`${paramKey}[${index}]`] = toParamValue(item);
        }
      });
    } else if (typeof value === "object") {
      Object.assign(
        params,
        serializeBracketParams(value, paramKey),
      );
    } else {
      params[paramKey] = toParamValue(value);
    }
  }

  return params;
}

function toParamValue(value: unknown): unknown {
  return typeof value === "boolean" ? (value ? "true" : "false") : value;
}
