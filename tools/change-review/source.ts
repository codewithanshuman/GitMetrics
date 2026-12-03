import ts from "typescript";
import { sourceFile, type Snapshot } from "./snapshot";

export interface Unit {
  name: string;
  kind: string;
  text: string;
  signature?: string;
  required?: number;
  exported: boolean;
}

export interface Dependency {
  target: string;
  specifier: string;
  symbols: string[];
  consumers: string[];
}

const printer = ts.createPrinter({ removeComments: true, newLine: ts.NewLineKind.LineFeed });

export function readModule(file: string, snapshot: Snapshot) {
  const text = snapshot.read(file);
  if (text === undefined) return undefined;
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
  const units = new Map<string, Unit>();
  const dependencies: Dependency[] = [];
  const pending: { specifier: string; symbols: string[]; bindings: string[] }[] = [];
  const localExports = new Set<string>();
  const references = new Map<string, Set<string>>();
  const moduleStatements: ts.Statement[] = [];
  const print = (node: ts.Node) => printer.printNode(ts.EmitHint.Unspecified, node, source);

  function add(name: string, node: ts.Node, exported: boolean, fn?: ts.FunctionLikeDeclaration, text = print(node)) {
    const kind = ts.SyntaxKind[node.kind];
    const key = kind + ":" + name;
    const existing = units.get(key);
    const signature = fn && [
      fn.typeParameters?.map(print).join(",") ?? "",
      fn.parameters.map(print).join(","),
      fn.type ? print(fn.type) : "",
      ts.canHaveModifiers(fn) && ts.getModifiers(fn)?.some(m => m.kind === ts.SyntaxKind.AsyncKeyword) ? "async" : "",
      "asteriskToken" in fn && fn.asteriskToken ? "generator" : "",
    ].join("|");
    const required = fn?.parameters.reduce((count, parameter, index) =>
      parameter.questionToken || parameter.initializer || parameter.dotDotDotToken ||
        (ts.isIdentifier(parameter.name) && parameter.name.text === "this") ? count :
        index + 1 - Number(index > 0 && ts.isIdentifier(fn.parameters[0].name) && fn.parameters[0].name.text === "this"), 0);
    units.set(key, {
      name, kind, text: existing ? existing.text + "\n" + text : text,
      signature: existing?.signature && signature ? existing.signature + "\n" + signature : signature,
      required: existing?.required ?? required,
      exported: exported || existing?.exported === true,
    });
    const names = references.get(name) ?? new Set<string>();
    references.set(name, names);
    function visit(child: ts.Node) {
      if (ts.isIdentifier(child)) names.add(child.text);
      ts.forEachChild(child, visit);
    }
    visit(node);
  }

  function track(specifier: ts.Expression | undefined, symbols: string[], bindings: string[]) {
    if (specifier && ts.isStringLiteralLike(specifier)) pending.push({ specifier: specifier.text, symbols, bindings });
  }

  for (const statement of source.statements) {
    const modifiers = ts.canHaveModifiers(statement) ? ts.getModifiers(statement) : undefined;
    const exported = modifiers?.some(m => m.kind === ts.SyntaxKind.ExportKeyword) ?? false;
    const isDefault = modifiers?.some(m => m.kind === ts.SyntaxKind.DefaultKeyword);
    if (ts.isImportDeclaration(statement)) {
      const clause = statement.importClause;
      const symbols = clause?.name ? ["default"] : [];
      const bindings = clause?.name ? [clause.name.text] : [];
      const named = clause?.namedBindings;
      if (named && ts.isNamespaceImport(named)) {
        symbols.push("*");
        bindings.push(named.name.text);
      } else if (named) {
        for (const element of named.elements) {
          symbols.push((element.propertyName ?? element.name).text);
          bindings.push(element.name.text);
        }
      }
      track(statement.moduleSpecifier, symbols, bindings);
    } else if (ts.isExportDeclaration(statement)) {
      const clause = statement.exportClause;
      const elements = clause && ts.isNamedExports(clause) ? clause.elements : undefined;
      track(statement.moduleSpecifier, elements?.map(element => (element.propertyName ?? element.name).text) ?? ["*"], []);
      for (const element of elements ?? []) {
        if (!statement.moduleSpecifier) localExports.add((element.propertyName ?? element.name).text);
        add(element.name.text, element, true, undefined,
          (statement.moduleSpecifier ? print(statement.moduleSpecifier) : "") + "|" + print(element));
      }
      if (clause && ts.isNamespaceExport(clause)) {
        add(clause.name.text, clause, true, undefined, print(statement));
      }
    }

    if (ts.isVariableStatement(statement)) {
      const flags = statement.declarationList.flags & ts.NodeFlags.BlockScoped;
      for (const declaration of statement.declarationList.declarations) {
        const initializer = declaration.initializer;
        const fn = initializer && (ts.isArrowFunction(initializer) || ts.isFunctionExpression(initializer)) ? initializer : undefined;
        add(print(declaration.name), declaration, exported, fn, modifiers?.map(print).join(" ") + "|" + flags + "|" + print(declaration));
      }
    } else if (ts.isFunctionDeclaration(statement) || ts.isClassDeclaration(statement) ||
      ts.isInterfaceDeclaration(statement) || ts.isTypeAliasDeclaration(statement) ||
      ts.isEnumDeclaration(statement) || ts.isModuleDeclaration(statement)) {
      const name = isDefault ? "default" : statement.name?.text;
      if (name) add(name, statement, exported, ts.isFunctionDeclaration(statement) ? statement : undefined);
    } else if (ts.isExportAssignment(statement)) {
      add(statement.isExportEquals ? "export=" : "default", statement, true);
    } else {
      moduleStatements.push(statement);
    }
  }

  for (const unit of units.values()) unit.exported ||= localExports.has(unit.name);
  if (moduleStatements.length) {
    const module = ts.factory.updateSourceFile(source, moduleStatements);
    add("(module)", module, false);
  }

  function visit(node: ts.Node) {
    if (ts.isCallExpression(node)) {
      if (node.expression.kind === ts.SyntaxKind.ImportKeyword ||
        (ts.isIdentifier(node.expression) && node.expression.text === "require")) track(node.arguments[0], ["*"], []);
    } else if (ts.isImportEqualsDeclaration(node) && ts.isExternalModuleReference(node.moduleReference)) {
      track(node.moduleReference.expression, ["*"], [node.name.text]);
    }
    ts.forEachChild(node, visit);
  }
  visit(source);

  const unresolved = new Set<string>();
  for (const { specifier, symbols, bindings } of pending) {
    const target = resolve(file, specifier, snapshot.files);
    if (!target && /^\.\.?\//.test(specifier)) unresolved.add(specifier);
    if (target) dependencies.push({
      target, specifier, symbols,
      consumers: [...references].filter(([, names]) => bindings.some(binding => names.has(binding))).map(([name]) => name),
    });
  }
  return { units, dependencies, unresolved, text };
}

function resolve(file: string, specifier: string, files: Set<string>) {
  if (!specifier.startsWith("./") && !specifier.startsWith("../")) return undefined;
  const parts = file.split("/").slice(0, -1);
  for (const segment of specifier.split("/")) {
    if (segment === "..") {
      if (!parts.length) return undefined;
      parts.pop();
    } else if (segment && segment !== ".") parts.push(segment);
  }
  const target = parts.join("/");
  const substitutions = target.endsWith(".mjs") ? [target.replace(/\.mjs$/, ".mts")] :
    target.endsWith(".cjs") ? [target.replace(/\.cjs$/, ".cts")] :
    target.endsWith(".js") || target.endsWith(".jsx") ? [
      target.replace(/\.jsx?$/, ".ts"), target.replace(/\.jsx?$/, ".tsx"),
    ] : [];
  const extensions = [".ts", ".tsx", ".d.ts", ".js", ".jsx", ".mts", ".cts", ".mjs", ".cjs"];
  return [target, ...substitutions, ...extensions.map(ext => target + ext),
    ...extensions.map(ext => (target ? target + "/" : "") + "index" + ext)].find(candidate => files.has(candidate) && sourceFile.test(candidate));
}


export function syntaxErrors(file: string, text: string | undefined) {
  if (text === undefined || /\.d\.[cm]?ts$/i.test(file)) return [];
  const { diagnostics } = ts.transpileModule(text, {
    fileName: file,
    reportDiagnostics: true,
    compilerOptions: { target: ts.ScriptTarget.ESNext, jsx: ts.JsxEmit.ReactJSX },
  });
  return [...new Set(diagnostics?.filter(diagnostic => diagnostic.category === ts.DiagnosticCategory.Error)
    .map(diagnostic => ts.flattenDiagnosticMessageText(diagnostic.messageText, " ")) ?? [])];
}
