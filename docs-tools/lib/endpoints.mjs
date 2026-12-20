// Finds the REST calls a function makes, by following its references through
// the SDK source.
//
// The walk is lazy, because hooks use each other for small things: most hooks
// call `useUser()` for the signed-in user, and that must not make them callers
// of "update user". Calling a hook follows what it does on mount (effects,
// queries); anything it returns is followed only when the caller uses it.

import ts from "typescript";
import { isSdkSource } from "./program.mjs";

const HTTP_METHODS = new Set(["get", "post", "put", "patch", "delete"]);

/** Request plumbing every call goes through: token refresh, not the hook's own endpoint. */
const PLUMBING = new Set([
  "useAxiosPrivate",
  "refreshAccessToken",
  "getAuthorizedToken",
  "getAuthorizedTokenForAccount",
]);

const PROJECT_BASE = "/v8/:projectId";
const FULL_URL = /^https:\/\/api\.sublay\.io/;

/**
 * @param {ts.Program} program
 * @param {ts.TypeChecker} checker
 */
export function createEndpointFinder(program, checker) {
  const providers = indexContextProviders();

  /**
   * @param {ts.Node} declaration the function to read
   * @param {Map<ts.Node, string>} exportedNames exported functions by declaration, for `via`
   */
  return function endpointsOf(declaration, exportedNames = new Map()) {
    const calls = new Map();
    const unresolved = new Set();
    const seen = new Map();
    const via = [];
    const root = declaration;
    let viaProvider;

    const context = directContextRead(root);
    if (context && providers.has(context)) {
      // The hook only reads a context: what it offers is what the provider loads.
      const sources = providers.get(context);
      viaProvider = sources.map((source) => source.name).sort();
      for (const { value, component } of sources) {
        visitBody(component, { returns: false });
        visit(value);
      }
    } else {
      visitFunction(root);
    }

    const list = [...calls.values()].sort(
      (a, b) => compare(a.path, b.path) || compare(a.method, b.method),
    );
    return {
      status: unresolved.size > 0 ? "unresolved" : list.length > 0 ? "resolved" : "none",
      ...(viaProvider && { viaProvider }),
      calls: list,
      ...(unresolved.size > 0 && { unresolved: [...unresolved].sort() }),
    };

    /** False when this node was already followed in the same way. */
    function once(node, how = "") {
      const ways = seen.get(node) ?? new Set();
      if (ways.has(how)) return false;
      seen.set(node, ways.add(how));
      return true;
    }

    function record(method, path) {
      const key = `${method} ${path}`;
      const through = via[0];
      const known = calls.get(key);
      if (!known) calls.set(key, { method, path, ...(through && { via: [through] }) });
      else if (!through) delete known.via;
      else if (known.via && !known.via.includes(through)) known.via = [...known.via, through].sort();
    }

    // -- walking --------------------------------------------------------------

    /** Everything a function does and returns. */
    function visitFunction(fn) {
      if (!once(fn, "all")) return;
      withVia(fn, () => visitBody(fn, { returns: true }));
    }

    /** What calling a hook does by itself, leaving aside what it returns. */
    function mountHook(fn) {
      if (!once(fn, "mount")) return;
      withVia(fn, () => visitBody(fn, { returns: false }));
    }

    function withVia(fn, run) {
      const name = fn === root ? undefined : exportedNames.get(fn);
      if (name) via.push(name);
      run();
      if (name) via.pop();
    }

    function visitBody(fn, { returns }) {
      for (const parameter of fn.parameters ?? []) {
        if (parameter.initializer) visit(parameter.initializer);
      }
      if (!fn.body) return;
      if (!ts.isBlock(fn.body)) {
        if (returns) visit(fn.body);
        return;
      }
      visitStatements(fn.body, returns);
    }

    function visitStatements(node, returns) {
      ts.forEachChild(node, function each(child) {
        if (ts.isReturnStatement(child) && !returns) return;
        if (ts.isFunctionDeclaration(child) || ts.isTypeNode(child)) return;
        if (ts.isVariableDeclaration(child)) {
          visitDeclaration(child);
          return;
        }
        if (
          ts.isStatement(child) ||
          ts.isVariableDeclarationList(child) ||
          ts.isCatchClause(child) ||
          ts.isCaseBlock(child) ||
          ts.isCaseOrDefaultClause(child)
        ) {
          ts.forEachChild(child, each);
          return;
        }
        visit(child);
      });
    }

    /** A local: a hook call runs now, a function waits until something uses it. */
    function visitDeclaration(declaration) {
      const initializer = declaration.initializer && unwrap(declaration.initializer);
      if (!initializer || isFunction(initializer) || deferredCallback(initializer)) return;
      if (ts.isCallExpression(initializer)) {
        const hook = resolveFunction(initializer.expression);
        if (hook && isHookName(hook.name)) {
          if (!PLUMBING.has(hook.name)) {
            mountHook(hook.node);
            initializer.arguments.forEach(visit);
          }
          return;
        }
        if (isRtkHook(initializer.expression)) {
          if (!/^useLazy|Mutation$/.test(initializer.expression.text)) visit(initializer);
          return;
        }
      }
      visit(initializer);
    }

    function visit(node) {
      node = unwrap(node);
      if (ts.isTypeNode(node)) return;
      if (isFunction(node)) {
        if (once(node, "all")) visitBody(node, { returns: true });
        return;
      }
      if (ts.isCallExpression(node)) {
        visitCall(node);
        return;
      }
      if (ts.isIdentifier(node)) {
        visitReference(node);
        return;
      }
      if (ts.isPropertyAccessExpression(node)) {
        visitProperty(node);
        return;
      }
      if (ts.isShorthandPropertyAssignment(node)) {
        followSymbol(checker.getShorthandAssignmentValueSymbol(node));
        return;
      }
      if (ts.isPropertyAssignment(node)) {
        visit(node.initializer);
        return;
      }
      if (ts.isNewExpression(node)) {
        const type = resolveSymbol(node.expression)?.valueDeclaration;
        if (type && ts.isClassDeclaration(type) && isSdkSource(type.getSourceFile()) && once(type)) {
          // Its methods count as used, except for a client class building itself.
          const self = root.parent === type;
          type.members
            .filter((m) => m.body && (ts.isConstructorDeclaration(m) || !self))
            .filter((m) => !PLUMBING.has(m.name?.getText()))
            .forEach((m) => visitStatements(m.body, true));
        }
        node.arguments?.forEach(visit);
        return;
      }
      if (ts.isBlock(node)) {
        visitStatements(node, true);
        return;
      }
      ts.forEachChild(node, visit);
    }

    function visitCall(node) {
      const request = readRequest(node);
      if (request) {
        if (request.method && request.paths) request.paths.forEach((path) => record(request.method, path));
        else unresolved.add(request.text);
        node.arguments.forEach(visit);
        return;
      }
      if (PLUMBING.has(calleeName(node))) return;
      const callback = deferredCallback(node) ?? effectCallback(node);
      if (callback) {
        // The dependency list names values, it doesn't use them.
        visit(callback);
        return;
      }
      visit(node.expression);
      node.arguments.forEach(visit);
    }

    function visitReference(identifier) {
      if (PLUMBING.has(identifier.text)) return;
      if (isRtkHook(identifier)) {
        visitRtkEndpoint(identifier);
        return;
      }
      followSymbol(resolveSymbol(identifier));
    }

    function followSymbol(symbol) {
      const declaration = symbol?.valueDeclaration;
      if (!declaration || !isSdkSource(declaration.getSourceFile())) return;
      if (ts.isFunctionDeclaration(declaration)) {
        if (!PLUMBING.has(declaration.name?.text)) visitFunction(declaration);
      } else if (ts.isBindingElement(declaration)) {
        followBinding(declaration);
      } else if (ts.isVariableDeclaration(declaration) && declaration.initializer) {
        const initializer = unwrap(declaration.initializer);
        if (!once(declaration)) return;
        if (isFunction(initializer)) visitFunction(initializer);
        else visit(initializer);
      }
    }

    /** `const { updateUser } = useUserActions()`: follow that one returned value. */
    function followBinding(element) {
      if (!once(element)) return;
      const pattern = element.parent;
      const declaration = pattern.parent;
      if (!ts.isVariableDeclaration(declaration) || !declaration.initializer) return;
      if (ts.isObjectBindingPattern(pattern) && !element.dotDotDotToken) {
        const name = (element.propertyName ?? element.name).text;
        visitPropertyOf(declaration.initializer, name);
      } else {
        visit(declaration.initializer);
      }
    }

    function visitProperty(node) {
      const target = unwrap(node.expression);
      if (isRtkEndpointAccess(node)) {
        visitRtkEndpointNamed(target.expression, node.name.text);
        return;
      }
      if (ts.isIdentifier(target)) {
        const declaration = resolveSymbol(target)?.valueDeclaration;
        if (declaration && ts.isVariableDeclaration(declaration) && declaration.initializer) {
          visitPropertyOf(declaration.initializer, node.name.text);
          return;
        }
      }
      visit(target);
    }

    /** Follow one property of the value an expression gives. */
    function visitPropertyOf(expression, name) {
      const node = unwrap(expression);
      if (!once(node, `.${name}`)) return;
      if (ts.isObjectLiteralExpression(node)) {
        const property = node.properties.find((p) => p.name?.getText() === name);
        if (property && ts.isMethodDeclaration(property)) visitFunction(property);
        else if (property) visit(property);
        else {
          node.properties
            .filter(ts.isSpreadAssignment)
            .forEach((spread) => visitPropertyOf(spread.expression, name));
        }
      } else if (ts.isConditionalExpression(node)) {
        visitPropertyOf(node.whenTrue, name);
        visitPropertyOf(node.whenFalse, name);
      } else if (ts.isIdentifier(node)) {
        const declaration = resolveSymbol(node)?.valueDeclaration;
        if (
          declaration &&
          ts.isVariableDeclaration(declaration) &&
          declaration.initializer &&
          isSdkSource(declaration.getSourceFile())
        ) {
          visitPropertyOf(declaration.initializer, name);
        }
      } else if (ts.isCallExpression(node)) {
        const callee = resolveFunction(node.expression);
        if (callee && PLUMBING.has(callee.name)) return;
        const provided = contextRead(node);
        if (provided) {
          providers.get(provided)?.forEach(({ value }) => visitPropertyOf(value, name));
        } else if (callee) {
          withVia(callee.node, () => returnsOf(callee.node).forEach((r) => visitPropertyOf(r, name)));
        } else if (deferredCallback(node) && calleeName(node) === "useMemo") {
          returnsOf(deferredCallback(node)).forEach((r) => visitPropertyOf(r, name));
        } else if (isRtkHook(node.expression)) {
          visit(node.expression);
        }
        // Anything else is a library call (`useState`, `useRef`): no request.
      } else if (ts.isAwaitExpression(node)) {
        visit(node);
      }
    }

    // -- RTK Query -------------------------------------------------------------

    function visitRtkEndpoint(identifier) {
      const endpoint = identifier.text
        .replace(/^use(Lazy)?/, "")
        .replace(/(Query|Mutation)$/, "");
      const element = resolveSymbol(identifier).valueDeclaration;
      const api = element.parent.parent.initializer;
      visitRtkEndpointNamed(api, endpoint[0].toLowerCase() + endpoint.slice(1));
    }

    function visitRtkEndpointNamed(api, name) {
      const initializer = resolveSymbol(unwrap(api))?.valueDeclaration?.initializer;
      const definition = initializer && findEndpoint(initializer, name);
      if (!definition) {
        unresolved.add(`RTK Query endpoint ${name}`);
        return;
      }
      if (!once(definition)) return;
      let found = false;
      (function scan(node) {
        if (ts.isObjectLiteralExpression(node)) {
          const url = propertyValue(node, "url");
          if (url) {
            found = true;
            const method = methodOf(node);
            const paths = readPath(url);
            if (method && paths) paths.forEach((path) => record(method, path));
            else unresolved.add(url.getText());
          }
        }
        ts.forEachChild(node, scan);
      })(definition);
      if (!found) unresolved.add(`RTK Query endpoint ${name}`);
    }
  };

  // -- requests ----------------------------------------------------------------

  /** Reads `axios.post(path)`, `client.projectInstance.get(path)` or `fetch(url, init)`. */
  function readRequest(node) {
    const callee = unwrap(node.expression);
    if (ts.isPropertyAccessExpression(callee) && HTTP_METHODS.has(callee.name.text)) {
      const receiver = checker.getTypeAtLocation(callee.expression);
      if (!/^Axios(Instance|Static)$/.test(receiver.symbol?.name ?? "")) return null;
      const internal = /\.internalInstance$/.test(callee.expression.getText());
      return {
        method: callee.name.text.toUpperCase(),
        paths: readPath(node.arguments[0], internal ? "/internal" : undefined),
        text: node.arguments[0].getText(),
      };
    }
    if (ts.isIdentifier(callee) && callee.text === "fetch" && !isOwn(resolveSymbol(callee))) {
      const init = node.arguments[1] && resolveConst(node.arguments[1]);
      return {
        method: init && ts.isObjectLiteralExpression(init) ? methodOf(init) : undefined,
        paths: readPath(node.arguments[0]),
        text: node.arguments[0].getText(),
      };
    }
    return null;
  }

  /** A request's `method`: GET when left out, undefined when it can't be read. */
  function methodOf(object) {
    const method = propertyValue(object, "method");
    return method ? literal(method) : "GET";
  }

  /** The full path(s) an expression builds, such as `/v8/:projectId/comments/:commentId`, or null. */
  function readPath(expression, base) {
    const texts = pathTexts(expression);
    if (!texts) return null;
    const paths = texts.map((text) => {
      let path = text.replace(/\?.*$/s, "");
      if (FULL_URL.test(path)) return path.replace(FULL_URL, "");
      if (path.startsWith("{base}")) path = path.slice("{base}".length);
      if (!path.startsWith("/")) return null;
      if (base) return base + path;
      return path.startsWith("/:projectId") ? `/v8${path}` : PROJECT_BASE + path;
    });
    return paths.includes(null) ? null : [...new Set(paths)];
  }

  function pathTexts(expression) {
    const node = resolveConst(expression);
    const values = stringValues(node);
    if (values) return values;
    if (ts.isConditionalExpression(node)) {
      const [a, b] = [pathTexts(node.whenTrue), pathTexts(node.whenFalse)];
      return a && b && [...a, ...b];
    }
    if (!ts.isTemplateExpression(node)) return null;

    let texts = [node.head.text];
    for (const { expression: part, literal: after } of node.templateSpans) {
      const next = [];
      for (const text of texts) {
        // Only a whole segment is a path param; anything glued on is a query string.
        const pieces =
          stringValues(resolveConst(part)) ??
          (text === "" ? leading(part) : text.endsWith("/") ? [`:${paramName(part)}`] : [""]);
        if (!pieces) return null;
        next.push(...pieces.map((piece) => text + piece + after.text));
      }
      texts = next;
    }
    return texts;
  }

  /** The start of a URL that isn't a literal: the client's base URL, or another path. */
  function leading(part) {
    const node = resolveConst(part);
    if (/\bbaseURL\b/.test(node.getText())) return ["{base}"];
    return pathTexts(node);
  }

  /** The strings an expression can be, when its type lists them. */
  function stringValues(node) {
    const type = checker.getTypeAtLocation(node);
    const types = type.isUnion() ? type.types : [type];
    return types.every((t) => t.isStringLiteral()) ? types.map((t) => t.value).sort() : null;
  }

  function paramName(expression) {
    let node = unwrap(expression);
    // encodeURIComponent(x), String(x)
    if (ts.isCallExpression(node) && node.arguments.length === 1) node = unwrap(node.arguments[0]);
    if (ts.isPropertyAccessExpression(node)) {
      if (node.name.text !== "id") return node.name.text;
      const owner = unwrap(node.expression);
      return `${(owner.name ?? owner).getText()}Id`;
    }
    return ts.isIdentifier(node) ? node.text : "param";
  }

  /** Follows `const path = ...` (and a parameter's default) to its value. */
  function resolveConst(expression) {
    let node = unwrap(expression);
    for (let i = 0; i < 5 && ts.isIdentifier(node); i++) {
      const declaration = resolveSymbol(node)?.valueDeclaration;
      const initializer =
        declaration &&
        (ts.isVariableDeclaration(declaration) ||
          ts.isParameter(declaration) ||
          ts.isBindingElement(declaration)) &&
        declaration.initializer;
      if (!initializer) break;
      node = unwrap(initializer);
    }
    return node;
  }

  // -- RTK Query ---------------------------------------------------------------

  /** An RTK Query hook, such as `useUpdateUserMutation`, destructured from its api. */
  function isRtkHook(node) {
    if (!ts.isIdentifier(node) || !/^use\w+(Query|Mutation)$/.test(node.text)) return false;
    const declaration = resolveSymbol(node)?.valueDeclaration;
    return Boolean(declaration && ts.isBindingElement(declaration) && isSdkSource(declaration.getSourceFile()));
  }

  /** `tablesApi.endpoints.fetchTableRows` */
  function isRtkEndpointAccess(node) {
    const target = unwrap(node.expression);
    return ts.isPropertyAccessExpression(target) && target.name.text === "endpoints";
  }

  function findEndpoint(initializer, name) {
    let found;
    (function scan(node) {
      if (found) return;
      if (ts.isPropertyAssignment(node) && node.name.getText() === name) {
        const value = unwrap(node.initializer);
        if (ts.isCallExpression(value) && /^builder\.(query|mutation|infiniteQuery)$/.test(value.expression.getText())) {
          found = value;
          return;
        }
      }
      ts.forEachChild(node, scan);
    })(initializer);
    return found;
  }

  // -- React -------------------------------------------------------------------

  /** Where each context gets its value: `<EntityContext.Provider value={data}>`. */
  function indexContextProviders() {
    const index = new Map();
    for (const file of program.getSourceFiles()) {
      if (!isSdkSource(file)) continue;
      (function scan(node, component) {
        if (isFunction(node)) component ??= node;
        if (ts.isJsxOpeningElement(node) && ts.isPropertyAccessExpression(node.tagName)) {
          const { expression, name } = node.tagName;
          const value = node.attributes.properties.find((p) => p.name?.getText() === "value");
          if (name.text === "Provider" && value?.initializer?.expression) {
            const owner = component.name ?? component.parent.name;
            const context = resolveSymbol(expression);
            index.set(context, [
              ...(index.get(context) ?? []),
              { value: value.initializer.expression, component, name: owner.getText() },
            ]);
          }
        }
        ts.forEachChild(node, (child) => scan(child, component));
      })(file);
    }
    return index;
  }

  /** The context behind `useContext(SomeContext)`. */
  function contextRead(node) {
    if (!ts.isCallExpression(node) || calleeName(node) !== "useContext") return null;
    return resolveSymbol(unwrap(node.arguments[0]));
  }

  /** The context a hook returns as is (possibly after checking it is there). */
  function directContextRead(fn) {
    const returns = returnsOf(fn);
    if (returns.length !== 1) return null;
    return contextRead(resolveConst(returns[0]));
  }

  function effectCallback(node) {
    return ["useEffect", "useLayoutEffect"].includes(calleeName(node)) ? node.arguments[0] : null;
  }

  // -- syntax ------------------------------------------------------------------

  /** What a function returns, leaving out functions nested in it. */
  function returnsOf(fn) {
    if (!fn?.body) return [];
    if (!ts.isBlock(fn.body)) return [unwrap(fn.body)];
    const found = [];
    (function scan(node) {
      if (isFunction(node)) return;
      if (ts.isReturnStatement(node) && node.expression) found.push(unwrap(node.expression));
      ts.forEachChild(node, scan);
    })(fn.body);
    return found;
  }

  function resolveFunction(expression) {
    const node = unwrap(expression);
    if (!ts.isIdentifier(node)) return null;
    const declaration = resolveSymbol(node)?.valueDeclaration;
    if (!declaration || !isSdkSource(declaration.getSourceFile())) return null;
    const fn = functionNode(declaration);
    return fn && { node: fn, name: declaration.name?.getText() ?? node.text };
  }

  function resolveSymbol(node) {
    const symbol = checker.getSymbolAtLocation(node);
    return symbol && symbol.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(symbol) : symbol;
  }

  function isOwn(symbol) {
    return (symbol?.declarations ?? []).some((d) => isSdkSource(d.getSourceFile()));
  }
}

/** The function a declaration holds (for a thunk, the one it runs), if any. */
export function functionNode(declaration) {
  if (ts.isFunctionDeclaration(declaration)) return declaration;
  if (ts.isVariableDeclaration(declaration) && declaration.initializer) {
    const value = unwrap(declaration.initializer);
    if (isFunction(value)) return value;
    return deferredCallback(value);
  }
  return null;
}

/** The function `useCallback` / `useMemo` / `createAsyncThunk` keeps for later. */
function deferredCallback(node) {
  if (!ts.isCallExpression(node)) return null;
  const name = calleeName(node);
  if (name === "useCallback" || name === "useMemo") return unwrap(node.arguments[0]);
  if (name === "createAsyncThunk") return unwrap(node.arguments[1]);
  return null;
}

function calleeName(node) {
  const callee = unwrap(node.expression);
  return (ts.isPropertyAccessExpression(callee) ? callee.name : callee).getText();
}

function isFunction(node) {
  return (
    ts.isArrowFunction(node) ||
    ts.isFunctionExpression(node) ||
    ts.isMethodDeclaration(node) ||
    ts.isFunctionDeclaration(node)
  );
}

function isHookName(name) {
  return /^use[A-Z]/.test(name);
}

function unwrap(node) {
  while (
    ts.isParenthesizedExpression(node) ||
    ts.isAsExpression(node) ||
    ts.isSatisfiesExpression(node) ||
    ts.isNonNullExpression(node)
  ) {
    node = node.expression;
  }
  return node;
}

function propertyValue(object, name) {
  const property = object.properties.find((p) => p.name?.getText() === name);
  if (!property) return undefined;
  return ts.isPropertyAssignment(property) ? unwrap(property.initializer) : property.name;
}

function literal(node) {
  return node && ts.isStringLiteralLike(node) ? node.text : undefined;
}

function compare(a, b) {
  return a < b ? -1 : a > b ? 1 : 0;
}
