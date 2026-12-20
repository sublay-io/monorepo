// Turns TypeScript types into the names a docs page lists: parameters, option
// fields, returned fields.

import ts from "typescript";
import { isSdkSource } from "./program.mjs";

const TYPE_FORMAT =
  ts.TypeFormatFlags.NoTruncation | ts.TypeFormatFlags.UseAliasDefinedOutsideCurrentScope;

const EMPTY = ts.TypeFlags.Undefined | ts.TypeFlags.Null | ts.TypeFlags.Void | ts.TypeFlags.Never;
const MAX_DEPTH = 4;
const MAX_TYPE_TEXT = 600;

/** @param {ts.TypeChecker} checker */
export function createShapes(checker) {
  const members = (type) => (type.isUnion() ? type.types : [type]);
  const present = (type) => members(type).filter((t) => !(t.flags & EMPTY));

  function typeText(type, { optional = false } = {}) {
    const text = checker.typeToString(type, undefined, TYPE_FORMAT).replace(/\s+/g, " ");
    // `name?: string` already says the value may be missing.
    const shown = optional ? text.replace(/^undefined \| | \| undefined$/, "") : text;
    // Only store internals print longer than this (the whole Redux state).
    return shown.length > MAX_TYPE_TEXT ? `${shown.slice(0, MAX_TYPE_TEXT)}...` : shown;
  }

  /** An object type declared in the SDKs, whose fields are worth listing. */
  function isOwnObject(type) {
    if (!(type.flags & (ts.TypeFlags.Object | ts.TypeFlags.Intersection))) return false;
    if (checker.isArrayType(type) || checker.isTupleType(type)) return false;
    if (type.getCallSignatures().length > 0) return false;
    const props = publicProperties(type);
    return props.length > 0 && props.some(isOwnSymbol);
  }

  function isOwnSymbol(symbol) {
    return (symbol.declarations ?? []).some((d) => isSdkSource(d.getSourceFile()));
  }

  function publicProperties(type) {
    return checker
      .getPropertiesOfType(type)
      .filter((p) => !(ts.getDeclarationModifierFlagsFromSymbol(p) & ts.ModifierFlags.NonPublicAccessibilityModifier));
  }

  /** A stored record (an entity, a user, ...): it has its own data model page. */
  function isRecord(type) {
    return ["id", "createdAt"].every((name) => {
      const property = checker.getPropertyOfType(type, name);
      return property && !(property.flags & ts.SymbolFlags.Optional);
    });
  }

  function propType(symbol) {
    return checker.getTypeOfSymbol(symbol);
  }

  /**
   * The fields of an options object. For a union of objects, every field of
   * every member, optional unless each member requires it; `variants` then
   * says which fields go together. Members that aren't SDK objects (a browser
   * `File`, a plain string) have no fields to list; `type` still names them.
   */
  function objectFields(members, depth, seen) {
    const objects = members.filter(isOwnObject);
    if (objects.length === 0) return null;
    if (objects.some(isRecord)) return null;
    if (depth >= MAX_DEPTH || objects.some((t) => seen.has(t))) return null;
    const nextSeen = new Set([...seen, ...objects]);

    const byName = new Map();
    const variants = [];
    for (const object of objects) {
      const variant = { fields: [], required: [] };
      for (const symbol of publicProperties(object)) {
        const fieldType = propType(symbol);
        // `entityId?: never` marks a field this member refuses.
        if (present(fieldType).length === 0 && !(fieldType.flags & ts.TypeFlags.Null)) continue;
        const optional = Boolean(symbol.flags & ts.SymbolFlags.Optional);
        variant.fields.push(symbol.name);
        if (!optional) variant.required.push(symbol.name);
        const entry = byName.get(symbol.name) ?? { symbols: [], types: [], optional: false };
        entry.symbols.push(symbol);
        entry.types.push(fieldType);
        entry.optional ||= optional;
        byName.set(symbol.name, entry);
      }
      variants.push(variant);
    }

    const fields = [...byName].map(([name, { symbols, types, optional }]) => {
      const isOptional = optional || types.length < objects.length;
      return field(name, types, isOptional, symbols, depth, nextSeen);
    });
    const distinct = new Set(variants.map((v) => JSON.stringify(v)));
    return {
      fields,
      ...(distinct.size > 1 && { variants: [...distinct].map((v) => JSON.parse(v)) }),
    };
  }

  function field(name, types, optional, symbols, depth, seen) {
    const texts = [...new Set(types.map((t) => typeText(t, { optional })))];
    const out = { name, optional, type: texts.join(" | ") };
    const values = literalValues(types);
    if (values) out.values = values;
    if (symbols.some((s) => s.getJsDocTags(checker).some((t) => t.name === "deprecated"))) {
      out.deprecated = true;
    }
    // Two members of a union can type one field differently; list the fields
    // only when there is one answer.
    const distinct = [...new Set(types)];
    if (distinct.length === 1) Object.assign(out, nestedFields(distinct[0], depth, seen));
    return out;
  }

  /** The fields of an object, or of an array's items, one level down. */
  function nestedFields(type, depth, seen) {
    const inner = present(type);
    const items = inner.every((t) => checker.isArrayType(t))
      ? inner.flatMap((t) => present(checker.getTypeArguments(t)[0]))
      : inner;
    return objectFields(items, depth + 1, seen);
  }

  /**
   * The allowed strings or numbers of a literal union, e.g. `"asc" | "desc"`,
   * also when the input takes one of them or an array of them.
   */
  function literalValues(types) {
    const all = types
      .flatMap(present)
      .flatMap((t) => (checker.isArrayType(t) ? present(checker.getTypeArguments(t)[0]) : [t]));
    if (all.length === 0) return null;
    if (!all.every((t) => t.isStringLiteral() || t.isNumberLiteral())) return null;
    return [...new Set(all.map((t) => t.value))].sort();
  }

  function parameter(symbol) {
    const declaration = symbol.valueDeclaration;
    const type = propType(symbol);
    const optional =
      Boolean(declaration && ts.isParameter(declaration) && checker.isOptionalParameter(declaration)) ||
      Boolean(symbol.flags & ts.SymbolFlags.Optional);
    // A destructured parameter has no name of its own.
    const destructured = declaration && ts.isParameter(declaration) && !ts.isIdentifier(declaration.name);
    const out = {
      name: destructured ? "props" : symbol.name,
      optional,
      type: typeText(type, { optional }),
    };
    const values = literalValues([type]);
    if (values) out.values = values;
    return Object.assign(
      out,
      objectFields(present(type), 0, new Set()) ?? nestedFields(type, 0, new Set()),
    );
  }

  /** False for a placeholder that takes nothing, such as `_: UseUserProps = {}`. */
  function isUsed(symbol) {
    return symbol.name !== "_" || checker.getPropertiesOfType(propType(symbol)).length > 0;
  }

  /** `{ params, returns }` for one call signature. */
  function signature(sig, { skipParams = 0, deep = false } = {}) {
    return {
      params: sig.getParameters().slice(skipParams).filter(isUsed).map(parameter),
      returns: returned(checker.getReturnTypeOfSignature(sig), deep),
    };
  }

  /**
   * What a function gives back. `deep` (hooks) lists each returned field and
   * the inputs of returned functions; otherwise only the field names of the
   * (awaited) result, leaving stored records to their data model pages.
   */
  function returned(type, deep) {
    const out = { type: typeText(type) };
    const calls = type.getCallSignatures();
    if (deep && calls.length > 0) {
      out.function = signatures(calls);
      return out;
    }
    if (deep) {
      const object = present(type);
      if (object.length === 1 && isOwnObject(object[0])) {
        out.fields = publicProperties(object[0]).map(returnedField);
      }
      return out;
    }
    const awaited = present(checker.getAwaitedType(type) ?? type);
    if (awaited.length > 0 && awaited.every((t) => isOwnObject(t) && !isRecord(t))) {
      out.fields = [
        ...new Set(awaited.flatMap((t) => publicProperties(t).map((p) => p.name))),
      ];
    }
    return out;
  }

  function returnedField(symbol) {
    const type = propType(symbol);
    const optional = Boolean(symbol.flags & ts.SymbolFlags.Optional);
    const out = { name: symbol.name, optional, type: typeText(type, { optional }) };
    const callable = present(type);
    if (callable.length === 1 && callable[0].getCallSignatures().length > 0) {
      out.function = signatures(callable[0].getCallSignatures());
    }
    return out;
  }

  /** One signature as an object; overloads as `{ overloads: [...] }`. */
  function signatures(calls, options) {
    const list = calls.map((sig) => signature(sig, options));
    return list.length === 1 ? list[0] : { overloads: list };
  }

  return { typeText, signatures, isOwnSymbol };
}
