/** JSON with short objects and arrays on one line, so a diff shows one field per line. */
export function formatJson(value, width = 100) {
  return render(value, "", width) + "\n";
}

function render(value, indent, width) {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  const inline = renderInline(value);
  if (indent.length + inline.length <= width) return inline;
  const inner = indent + "  ";
  if (Array.isArray(value)) {
    return `[\n${value.map((v) => inner + render(v, inner, width)).join(",\n")}\n${indent}]`;
  }
  const entries = Object.entries(value).filter(([, v]) => v !== undefined);
  return `{\n${entries
    .map(([k, v]) => `${inner}${JSON.stringify(k)}: ${render(v, inner, width)}`)
    .join(",\n")}\n${indent}}`;
}

function renderInline(value) {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(renderInline).join(", ")}]`;
  const entries = Object.entries(value).filter(([, v]) => v !== undefined);
  if (entries.length === 0) return "{}";
  return `{ ${entries.map(([k, v]) => `${JSON.stringify(k)}: ${renderInline(v)}`).join(", ")} }`;
}
