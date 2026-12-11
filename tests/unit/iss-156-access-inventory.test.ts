import fs from "node:fs";
import path from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import { iss156QueryInventory } from "../fixtures/iss-156-access-inventory";

const root = process.cwd();
const protectedTables = new Set([
  "orders",
  "orderItems",
  "bookings",
  "deliverables",
  "carts",
  "cartItems",
  "sessions",
]);
const tableNames: Record<string, string> = {
  orders: "orders",
  orderItems: "order_items",
  bookings: "bookings",
  deliverables: "deliverables",
  carts: "carts",
  cartItems: "cart_items",
  sessions: "sessions",
};
const queryMethods = new Set([
  "from",
  "insert",
  "update",
  "delete",
  "innerJoin",
  "leftJoin",
  "rightJoin",
  "fullJoin",
]);

type QueryKey = `${string}#${string}`;
type QueryCounts = Map<QueryKey, Map<string, number>>;

function sourceFiles(directory: string): string[] {
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const fullPath = path.join(directory, entry.name);
    if (entry.isDirectory()) return sourceFiles(fullPath);
    return /\.tsx?$/.test(entry.name) ? [fullPath] : [];
  });
}

function declaredName(node: ts.Node): string | null {
  const name = (node as ts.NamedDeclaration).name;
  return name && (ts.isIdentifier(name) || ts.isStringLiteral(name)) ? name.text : null;
}

/** Find a direct variable initializer name without crossing an enclosing function. */
function assignedName(node: ts.FunctionLikeDeclaration): string | null {
  let parent = node.parent;
  while (parent && !ts.isFunctionLike(parent)) {
    if (ts.isVariableDeclaration(parent) && parent.initializer) return declaredName(parent);
    parent = parent.parent;
  }
  return null;
}

function queryCountsInSource(file: string, text: string): Map<string, number> {
  const source = ts.createSourceFile(
    file,
    text,
    ts.ScriptTarget.Latest,
    true,
    file.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
  );
  const importedTables = new Map<string, string>();

  for (const statement of source.statements) {
    if (
      !ts.isImportDeclaration(statement) ||
      !ts.isStringLiteral(statement.moduleSpecifier) ||
      !statement.moduleSpecifier.text.endsWith("/schema")
    ) {
      continue;
    }
    const bindings = statement.importClause?.namedBindings;
    if (bindings && ts.isNamedImports(bindings)) {
      for (const element of bindings.elements) {
        const sourceName = element.propertyName?.text ?? element.name.text;
        if (protectedTables.has(sourceName)) importedTables.set(element.name.text, sourceName);
      }
    } else if (bindings && ts.isNamespaceImport(bindings)) {
      for (const table of protectedTables) {
        importedTables.set(`${bindings.name.text}.${table}`, table);
      }
    }
  }

  const counts = new Map<string, number>();
  const visit = (node: ts.Node, entrypoints: string[]): void => {
    let currentEntrypoints = entrypoints;
    if (
      ts.isFunctionDeclaration(node) ||
      ts.isMethodDeclaration(node) ||
      ts.isFunctionExpression(node) ||
      ts.isArrowFunction(node)
    ) {
      let name = declaredName(node) ?? assignedName(node);
      if (name && ts.isMethodDeclaration(node) && ts.isClassLike(node.parent)) {
        name = `${node.parent.name?.text ?? "<anonymous>"}.${name}`;
      }
      if (name) currentEntrypoints = [...entrypoints, name];
    }

    if (ts.isCallExpression(node)) {
      let table: string | undefined;
      const expression = node.expression;
      if (ts.isPropertyAccessExpression(expression) && queryMethods.has(expression.name.text)) {
        let argument = node.arguments[0];
        while (argument && ts.isParenthesizedExpression(argument)) argument = argument.expression;
        if (argument && ts.isIdentifier(argument)) {
          table = importedTables.get(argument.text);
        } else if (argument && ts.isPropertyAccessExpression(argument)) {
          table = importedTables.get(argument.getText(source));
        }
      }

      // Drizzle relational query API: any receiver's query.<protectedTable>.<method>().
      if (ts.isPropertyAccessExpression(expression)) {
        let cursor: ts.Expression = expression;
        const properties: string[] = [];
        while (ts.isPropertyAccessExpression(cursor)) {
          properties.unshift(cursor.name.text);
          cursor = cursor.expression;
        }
        const queryIndex = properties.indexOf("query");
        const relationalTable = queryIndex >= 0 ? properties[queryIndex + 1] : undefined;
        if (
          relationalTable &&
          queryIndex + 2 < properties.length &&
          protectedTables.has(relationalTable)
        ) {
          table = relationalTable;
        }
      }

      if (table) {
        const entrypoint = currentEntrypoints.at(-1) ?? "<top-level>";
        const key = `${entrypoint}#${tableNames[table]}`;
        counts.set(key, (counts.get(key) ?? 0) + 1);
      }
    }

    ts.forEachChild(node, (child) => visit(child, currentEntrypoints));
  };
  visit(source, []);
  return counts;
}

function queryCountsForSource(file: string): Map<string, number> {
  return queryCountsInSource(file, fs.readFileSync(file, "utf8"));
}

function discoverInventory(): QueryCounts {
  const discovered: QueryCounts = new Map();
  for (const file of sourceFiles(path.join(root, "src"))) {
    const relative = path.relative(root, file).split(path.sep).join("/");
    for (const [entrypointAndTable, count] of queryCountsForSource(file)) {
      const splitAt = entrypointAndTable.lastIndexOf("#");
      const entrypoint = entrypointAndTable.slice(0, splitAt);
      const table = entrypointAndTable.slice(splitAt + 1);
      const key: QueryKey = `${relative}#${entrypoint}`;
      const tables = discovered.get(key) ?? new Map<string, number>();
      tables.set(table, (tables.get(table) ?? 0) + count);
      discovered.set(key, tables);
    }
  }
  return discovered;
}

describe("ISS-156 protected-table access inventory", () => {
  it("classifies each direct protected-table query site by access class", () => {
    const expected: QueryCounts = new Map();
    const seenEntries = new Set<string>();
    for (const entry of iss156QueryInventory) {
      const key: QueryKey = `${entry.file}#${entry.entrypoint}`;
      expect(seenEntries.has(key), `duplicate inventory entry ${key}`).toBe(false);
      seenEntries.add(key);
      expect(entry.access.length, `${key} has no access class`).toBeGreaterThan(0);
      expect(new Set(entry.access).size, `${key} has repeated access classes`).toBe(
        entry.access.length,
      );
      for (const table of entry.tables) {
        const tables = expected.get(key) ?? new Map<string, number>();
        tables.set(table, (tables.get(table) ?? 0) + 1);
        expected.set(key, tables);
      }
    }

    const format = (inventory: QueryCounts) =>
      [...inventory.entries()]
        .map(
          ([key, tables]) =>
            `${key} :: ${[...tables]
              .sort(([a], [b]) => a.localeCompare(b))
              .map(([table, count]) => `${table}×${count}`)
              .join(",")}`,
        )
        .sort();
    expect(format(discoverInventory())).toEqual(format(expected));
  });

  it("counts protected tables from named and namespace imports", () => {
    const namedSource = `import { orders } from "@/infrastructure/db/schema";
const q = db.select().from(orders);
`;
    const namespaceSource = `import * as schema from "@/infrastructure/db/schema";
const q = db.select().from(schema.orders);
`;
    expect(queryCountsInSource("named.ts", namedSource).get("<top-level>#orders")).toBe(1);
    expect(queryCountsInSource("namespace.ts", namespaceSource).get("<top-level>#orders")).toBe(1);
  });

  it("counts parenthesized table arguments and relational queries on member receivers", () => {
    const sourceText = `import { orders } from "@/infrastructure/db/schema";
const a = db.select().from((orders));
const b = ctx.db.query.orders.findMany();
`;
    expect(queryCountsInSource("member-receiver.ts", sourceText)).toEqual(
      new Map([["<top-level>#orders", 2]]),
    );
  });

  it("has no unclassified raw-SQL references to the protected tables", () => {
    const sqlTableReference =
      /\b(?:FROM|JOIN|UPDATE|INSERT\s+INTO|DELETE\s+FROM)\s+(?:(?:"?public"?)\s*\.\s*)?"?(?:orders|order_items|bookings|deliverables|carts|cart_items|sessions)"?(?![A-Za-z0-9_])/i;
    expect(sqlTableReference.test('SELECT * FROM "orders"')).toBe(true);
    expect(sqlTableReference.test("UPDATE public.bookings SET status = 'confirmed'")).toBe(true);
    const unclassified = sourceFiles(path.join(root, "src")).flatMap((file) => {
      const matches = fs.readFileSync(file, "utf8").match(sqlTableReference);
      return matches ? [path.relative(root, file).split(path.sep).join("/")] : [];
    });
    expect(unclassified).toEqual([]);
  });

  it("keeps every access class and protected-table name within the documented vocabulary", () => {
    const classes = new Set(["U", "G", "P", "A", "C", "S"]);
    const tables = new Set([
      "orders",
      "order_items",
      "bookings",
      "deliverables",
      "carts",
      "cart_items",
      "sessions",
    ]);
    for (const entry of iss156QueryInventory) {
      expect(fs.existsSync(path.join(root, entry.file)), entry.file).toBe(true);
      for (const access of entry.access) expect(classes.has(access)).toBe(true);
      for (const table of entry.tables) expect(tables.has(table)).toBe(true);
    }
  });
});
