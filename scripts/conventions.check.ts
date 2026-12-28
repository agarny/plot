#!/usr/bin/env bun

// Check that our codebase follows some of the conventions of AGENTS.md, i.e. that:
//  - in our text files, there are no trailing spaces, there is a newline at the end, and there is no comma after "e.g."
//    or "i.e.";
//  - in the comments of our code (i.e. not our Markdown files), a note is labelled "Note:" if it is the only one of its
//    comment and "Note #1:", "Note #2:", etc. otherwise, and its continuation lines are aligned under its text;
//  - in our code, an empty line separates a comment from the code to which it applies; and
//  - in our TypeScript and Vue files:
//     - a constant is named in UPPER_SNAKE_CASE;
//     - within a group of declarations, constants come first (unless they depend on another variable of their group);
//     - within a group of declarations, an empty line separates our constants from our other variables; and
//     - an empty line separates a group of declarations from the code that follows it.
// Note #1: we use the compiler API of TypeScript 6 (see the typescript-6 package alias in package.json), since that of
//          TypeScript 7 is not available from JavaScript.
// Note #2: a constant is a variable that is initialised only from literals, enum values (of an enum declared in the
//          same file), other constants, and pure operations on them. An array or object that is created from them is
//          also a constant, but only if it is never changed, which we do not check. So, we rely on its name, i.e. we
//          consider it a constant only if its name is in UPPER_SNAKE_CASE. The same goes for a regular expression with
//          the g or y flag, since using it (e.g. with exec()) may change its state. Finally, if something that is
//          declared using const has its name in UPPER_SNAKE_CASE, but we do not know its initialiser to be constant
//          (e.g. `Kind.A` if Kind is imported), then we do not check its position.
// Note #3: a function (e.g. `const f = (): void => {}`) is not a variable, so it ends a group, but it is still a
//          declaration, so there does not need to be an empty line between a group and a function that follows it. A
//          comment that is not attached to a declaration (i.e. that is followed by an empty line) also ends a group,
//          while props and emits (i.e. defineProps(), withDefaults(defineProps(), ...), and defineEmits()) are not part
//          of a group and must come before any constant or variable.

import { spawnSync } from 'bun';
import fs from 'node:fs';
import ts from 'typescript-6';
import { parse as parseVue } from 'vue/compiler-sfc';

const UPPER_SNAKE_CASE = /^[A-Z][A-Z0-9_]*$/;
const COMMA_AFTER_ABBREVIATION = /\b(e\.g|i\.e)\.,/g;
const NOTE_LABEL = /^(\s*)(Note(?: #\d+)?: )/;
const PURE_CONSTRUCTORS =
  /^(Array|Date|Map|RegExp|Set|Weak(Map|Set)|(Big(I|Ui)nt|Float|(I|Ui)nt)\d+(Clamped)?Array|Intl\.\w+)$/;
const PURE_FUNCTIONS =
  /^((Array|JSON|Math|Number|String|path)\.(?!random$)\w+|Date\.UTC|Object\.(entries|freeze|fromEntries|keys|values))$/;
const PURE_CONVERSIONS = /^(BigInt|Boolean|Number|String|parse(Float|Int))$/;
const PURE_PROPERTIES = /^(Math\.[A-Z][A-Z0-9_]*|Number\.(NaN|[A-Z][A-Z0-9_]*))$/;

// The pure methods that return a primitive, whatever they are called on, and those that may return an array or an
// object.

const PRIMITIVE_METHODS = new Set([
  'charAt',
  'charCodeAt',
  'codePointAt',
  'endsWith',
  'getTime',
  'has',
  'includes',
  'indexOf',
  'join',
  'lastIndexOf',
  'normalize',
  'padEnd',
  'padStart',
  'repeat',
  'replace',
  'replaceAll',
  'startsWith',
  'substring',
  'toExponential',
  'toFixed',
  'toISOString',
  'toLowerCase',
  'toPrecision',
  'toString',
  'toUpperCase',
  'trim',
  'trimEnd',
  'trimStart'
]);
const OTHER_PURE_METHODS = new Set([
  'at',
  'concat',
  'flat',
  'slice',
  'split',
  'toReversed',
  'toSorted',
  'toSpliced',
  'with'
]);

const issues: string[] = [];

// Check that there are no trailing spaces (or tabs) in the given contents of the given file, and that they end with a
// newline (unless they are empty).

const checkWhitespace = (file: string, contents: string): void => {
  const lines = contents.split('\n');

  lines.forEach((line: string, index: number) => {
    if (/[ \t]+$/.test(line)) {
      issues.push(`${file}:${index + 1}: trailing spaces.`);
    }
  });

  if (contents !== '' && !contents.endsWith('\n')) {
    issues.push(`${file}:${lines.length}: no newline at the end of the file.`);
  }
};

// Check that there is no comma after "e.g." or "i.e." in the given contents of the given file.

const checkPunctuation = (file: string, contents: string): void => {
  contents.split('\n').forEach((line: string, index: number) => {
    for (const match of line.matchAll(COMMA_AFTER_ABBREVIATION)) {
      issues.push(`${file}:${index + 1}: comma after "${match[1]}.".`);
    }
  });
};

// The ranges (i.e. start and end positions) of the comments of the given TypeScript code.
// Note: we get them from the AST rather than by matching lines, so that we do not take for a comment a line of a string
//       or of a template literal that starts with // or *.

const tsCommentRanges = (code: string): [start: number, end: number][] => {
  const sourceFile = ts.createSourceFile('code.ts', code, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  const res = new Map<number, number>();

  const visit = (node: ts.Node): void => {
    for (const range of [
      ...(ts.getLeadingCommentRanges(code, node.pos) ?? []),
      ...(ts.getTrailingCommentRanges(code, node.end) ?? [])
    ]) {
      res.set(range.pos, range.end);
    }

    for (const child of node.getChildren(sourceFile)) {
      visit(child);
    }
  };

  visit(sourceFile);

  return [...res];
};

// The ranges (i.e. start and end positions) of the comments (i.e. /* ... */) of the given CSS code.

const cssCommentRanges = (code: string): [start: number, end: number][] =>
  [...code.matchAll(/\/\*[\s\S]*?\*\//g)].map((match: RegExpExecArray) => [match.index, match.index + match[0].length]);

// The ranges (i.e. start and end positions) of the given contents of the given file where there may be comments whose
// lines start with a comment marker (i.e. `//`, `*`, or `#`), and of those where there may be HTML comments.
// Note: undefined means that there may be comments anywhere.

const fileCommentRanges = (
  file: string,
  contents: string
): { codeRanges: [start: number, end: number][] | undefined; htmlRanges: [start: number, end: number][] } => {
  if (/\.(gitignore|toml|yml)$/.test(file)) {
    return { codeRanges: undefined, htmlRanges: [] };
  }

  if (/\.(mjs|ts)$/.test(file)) {
    return { codeRanges: tsCommentRanges(contents), htmlRanges: [] };
  }

  if (file.endsWith('.css')) {
    return { codeRanges: cssCommentRanges(contents), htmlRanges: [] };
  }

  if (file.endsWith('.vue')) {
    // Note: in a Vue file, there may be TypeScript comments in a script block, CSS comments in a style block, and HTML
    //       comments elsewhere.

    const { descriptor } = parseVue(contents, { filename: file });
    const codeRanges: [start: number, end: number][] = [];
    const htmlRanges: [start: number, end: number][] = [];
    let htmlStart = 0;

    for (const block of [descriptor.script, descriptor.scriptSetup, ...descriptor.styles]
      .filter((block) => !!block)
      .sort((block1, block2) => block1.loc.start.offset - block2.loc.start.offset)) {
      const offset = block.loc.start.offset;
      const ranges = block.type === 'style' ? cssCommentRanges(block.content) : tsCommentRanges(block.content);

      codeRanges.push(...ranges.map(([start, end]): [number, number] => [start + offset, end + offset]));
      htmlRanges.push([htmlStart, offset]);

      htmlStart = block.loc.end.offset;
    }

    htmlRanges.push([htmlStart, contents.length]);

    return { codeRanges, htmlRanges };
  }

  // Note: in an HTML file, there may be HTML comments anywhere, and CSS-like comments (i.e. /* ... */) in a style or a
  //       script element.

  return { codeRanges: cssCommentRanges(contents), htmlRanges: [[0, contents.length]] };
};

// The comments of the given contents of the given file, as lists of lines without their comment marker (i.e. `//`, `*`,
// or `#`), along with the number of the first line of each comment.
// Note: the lines of an HTML comment (in a Vue or HTML file) have no comment marker, so we only drop the line that
//       starts the comment and, from the one that ends it, what follows the text (i.e. `-->`).

const fileComments = (file: string, contents: string): { firstLine: number; lines: string[] }[] => {
  const res: { firstLine: number; lines: string[] }[] = [];
  const commentLine = /\.(gitignore|toml|yml)$/.test(file) ? /^(\s*)(#) ?(.*)$/ : /^(\s*)(\/\/|\*) ?(.*)$/;
  const { codeRanges, htmlRanges } = fileCommentRanges(file, contents);
  const lines = contents.split('\n');
  let comment: { firstLine: number; lines: string[]; marker: string } | undefined;
  let inHtmlComment = false;
  let lineStart = 0;

  const isIn = (ranges: [start: number, end: number][], position: number): boolean =>
    ranges.some(([start, end]) => start <= position && position < end);

  const endComment = (): void => {
    if (comment) {
      res.push({ firstLine: comment.firstLine, lines: comment.lines });
    }

    comment = undefined;
  };

  lines.forEach((line: string, index: number) => {
    const position = lineStart + line.search(/\S|$/);

    lineStart += line.length + 1;

    if (inHtmlComment) {
      const htmlCommentEnd = line.indexOf('-->');

      if (htmlCommentEnd !== -1) {
        const text = line.slice(0, htmlCommentEnd);

        if (text.trim() !== '') {
          comment?.lines.push(text.trimEnd());
        }

        inHtmlComment = false;

        endComment();
      } else {
        comment?.lines.push(line);
      }

      return;
    }

    if (isIn(htmlRanges, position) && /^\s*<!--\s*$/.test(line)) {
      endComment();

      inHtmlComment = true;
      comment = { firstLine: index + 2, lines: [], marker: '<!--' };

      return;
    }

    const match = codeRanges === undefined || isIn(codeRanges, position) ? commentLine.exec(line) : null;

    if (!match || /^\s*(\/\*|\*\/)/.test(line)) {
      endComment();

      return;
    }

    const marker = `${match[1]}${match[2]}`;

    if (comment?.marker !== marker) {
      endComment();

      comment = { firstLine: index + 1, lines: [], marker };
    }

    comment.lines.push(match[3] ?? '');
  });

  endComment();

  return res;
};

// Check that the notes of the comments of the given contents of the given file are labelled and aligned as they should
// be.

const checkNotes = (file: string, contents: string): void => {
  for (const comment of fileComments(file, contents)) {
    const labels = comment.lines
      .map((line: string, index: number) => ({ index, match: NOTE_LABEL.exec(line) }))
      .filter(({ match }) => match !== null);

    labels.forEach(({ index, match }, labelIndex: number) => {
      const [, indentation = '', label = ''] = match as RegExpExecArray;
      const lineNumber = comment.firstLine + index;
      const expectedLabel = labels.length === 1 ? 'Note: ' : `Note #${labelIndex + 1}: `;

      if (label !== expectedLabel) {
        issues.push(`${file}:${lineNumber}: "${label.trim()}" rather than "${expectedLabel.trim()}".`);
      }

      // Our continuation lines go until the next note, an empty line, or the end of our comment.

      const continuationIndentation = ' '.repeat(indentation.length + label.length);

      for (let i = index + 1; i < comment.lines.length; ++i) {
        const line = comment.lines[i] ?? '';

        if (line.trim() === '' || NOTE_LABEL.test(line)) {
          break;
        }

        if (!line.startsWith(continuationIndentation)) {
          issues.push(`${file}:${comment.firstLine + i}: continuation line not aligned under the text of its note.`);
        }
      }
    });
  }
};

// Check that, in the given contents of the given file, there is an empty line between a comment and the code to which
// it applies.
// Note #1: this is only about comments that are on lines of their own, i.e. not about a comment at the end of a line of
//          code or within it.
// Note #2: a comment that is followed by the end of a block (e.g. `}` or `</div>`) doesn't apply to it (e.g. it
//          explains why a block is empty), so there doesn't need to be an empty line between them.

const checkCommentSpacing = (file: string, contents: string): void => {
  const { codeRanges, htmlRanges } = fileCommentRanges(file, contents);

  const lineEnd = (position: number): number => {
    const res = contents.indexOf('\n', position);

    return res === -1 ? contents.length : res;
  };

  // The end of our comments that are on lines of their own, per start.

  const comments = new Map(
    [
      ...(codeRanges ??
        [...contents.matchAll(/#.*/g)].map((match): [number, number] => [match.index, match.index + match[0].length])),
      ...[...contents.matchAll(/<!--[\s\S]*?-->/g)]
        .map((match): [number, number] => [match.index, match.index + match[0].length])
        .filter(([start]) => htmlRanges.some(([rangeStart, rangeEnd]) => rangeStart <= start && start < rangeEnd))
    ].filter(
      ([start, end]) =>
        contents.slice(contents.lastIndexOf('\n', start) + 1, start).trim() === '' &&
        contents.slice(end, lineEnd(end)).trim() === ''
    )
  );

  for (const end of comments.values()) {
    const nextLineStart = lineEnd(end) + 1;
    const nextLine = contents.slice(nextLineStart, lineEnd(nextLineStart));

    if (
      nextLine.trim() !== '' &&
      !/^\s*([})\]]|<\/)/.test(nextLine) &&
      !comments.has(nextLineStart + nextLine.search(/\S/))
    ) {
      issues.push(
        `${file}:${contents.slice(0, end).split('\n').length}: no empty line between a comment and the code to which it applies.`
      );
    }
  }
};

// The identifiers that the given binding name declares, i.e. the binding name itself if it is an identifier, or the
// identifiers of its elements if it is a destructuring pattern (e.g. a and b in { a, b: [b] }).

const bindingNames = (bindingName: ts.BindingName): ts.Identifier[] =>
  ts.isIdentifier(bindingName)
    ? [bindingName]
    : (bindingName.elements as readonly ts.ArrayBindingElement[]).flatMap((element: ts.ArrayBindingElement) =>
        ts.isOmittedExpression(element) ? [] : bindingNames(element.name)
      );

// The identifiers that the given node declares for its own scope, i.e. the parameters (and the name, if it is a named
// function or class expression) of a function, the variable of a catch clause, or the variables of a for loop.

const scopeNames = (node: ts.Node): ts.Identifier[] => {
  if (ts.isFunctionLike(node) || ts.isClassExpression(node)) {
    return [
      ...((ts.isFunctionExpression(node) || ts.isClassExpression(node)) && node.name ? [node.name] : []),
      ...(ts.isFunctionLike(node)
        ? node.parameters.flatMap((parameter: ts.ParameterDeclaration) => bindingNames(parameter.name))
        : [])
    ];
  }

  if (ts.isCatchClause(node)) {
    return node.variableDeclaration ? bindingNames(node.variableDeclaration.name) : [];
  }

  if (
    (ts.isForStatement(node) || ts.isForOfStatement(node) || ts.isForInStatement(node)) &&
    node.initializer &&
    ts.isVariableDeclarationList(node.initializer)
  ) {
    return node.initializer.declarations.flatMap((declaration: ts.VariableDeclaration) =>
      bindingNames(declaration.name)
    );
  }

  return [];
};

// The identifiers that the given statements declare, i.e. their variables, functions, classes, and enums.

const statementsNames = (statements: readonly ts.Statement[]): ts.Identifier[] =>
  statements.flatMap((statement: ts.Statement) => {
    if (ts.isVariableStatement(statement)) {
      return statement.declarationList.declarations.flatMap((declaration: ts.VariableDeclaration) =>
        bindingNames(declaration.name)
      );
    }

    if (
      (ts.isFunctionDeclaration(statement) || ts.isClassDeclaration(statement) || ts.isEnumDeclaration(statement)) &&
      statement.name
    ) {
      return [statement.name];
    }

    return [];
  });

// Check that the given code of the given file, which is preceded by the given number of lines (i.e. 0 unless it is the
// script of a Vue file), follows our constants and variables conventions, given the other codes to which it can refer,
// i.e. that of the other script of its Vue file, if any.

const checkConstantsAndVariables = (file: string, code: string, lineOffset: number, otherCodes: string[]): void => {
  const sourceFile = ts.createSourceFile(file, code, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  const otherSourceFiles = otherCodes.map((otherCode: string) =>
    ts.createSourceFile(file, otherCode, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS)
  );
  const lines = code.split('\n');
  const lineOf = (position: number): number => sourceFile.getLineAndCharacterOfPosition(position).line;
  const report = (node: ts.Node, message: string): void => {
    issues.push(`${file}:${lineOf(node.getStart()) + 1 + lineOffset}: ${message}`);
  };

  // The identifiers that the given node declares, be it for its own scope (e.g. as a parameter) or in its statements
  // (e.g. as a variable or a function), if it is a source file, a block, or the block of a switch statement.

  const declaredNames = (node: ts.Node): ts.Identifier[] => [
    ...scopeNames(node),
    ...(ts.isSourceFile(node) || ts.isBlock(node) || ts.isModuleBlock(node) ? statementsNames(node.statements) : []),
    ...(ts.isCaseBlock(node)
      ? node.clauses.flatMap((clause: ts.CaseOrDefaultClause) => statementsNames(clause.statements))
      : [])
  ];

  // The identifier that declares the given identifier, if any.

  const findDeclaration = (identifier: ts.Identifier): ts.Identifier | undefined => {
    for (let ancestor = identifier.parent; ancestor; ancestor = ancestor.parent) {
      const nameIdentifier = declaredNames(ancestor).find(
        (declaredName: ts.Identifier) => declaredName.text === identifier.text
      );

      if (nameIdentifier) {
        return nameIdentifier;
      }
    }

    return undefined;
  };

  // The identifier that declares, at the top level of our script or, in a Vue file, of the other one, the given name,
  // if any.

  const findTopLevelDeclaration = (name: string): ts.Identifier | undefined =>
    [sourceFile, ...otherSourceFiles]
      .flatMap(({ statements }) => statementsNames(statements))
      .find(({ text }: ts.Identifier) => text === name);

  // Whether the given identifier refers to a value, rather than names a property (e.g. x in { x: 1 } or in FOO.x) or is
  // part of a type.

  const isValueReference = (identifier: ts.Identifier): boolean => {
    const parent = identifier.parent;

    return !(
      (ts.isPropertyAccessExpression(parent) && parent.name === identifier) ||
      ((ts.isPropertyAssignment(parent) ||
        ts.isPropertyDeclaration(parent) ||
        ts.isPropertySignature(parent) ||
        ts.isEnumMember(parent) ||
        ts.isMethodDeclaration(parent) ||
        ts.isGetAccessorDeclaration(parent) ||
        ts.isSetAccessorDeclaration(parent)) &&
        parent.name === identifier) ||
      ts.isQualifiedName(parent)
    );
  };

  // The given expression without its parentheses and casts.

  const withoutCasts = (expression: ts.Expression): ts.Expression => {
    let res = expression;

    while (
      ts.isParenthesizedExpression(res) ||
      ts.isAsExpression(res) ||
      ts.isSatisfiesExpression(res) ||
      ts.isTypeAssertionExpression(res) ||
      ts.isNonNullExpression(res)
    ) {
      res = res.expression;
    }

    return res;
  };

  // The import (be it in our script or, in a Vue file, in the other one) of the given name, i.e. the module from which
  // it is imported and whether it is imported as a whole (i.e. as a default or a namespace import), if any.

  const importOf = (name: string): { module: string; isWhole: boolean } | undefined => {
    for (const statement of [sourceFile, ...otherSourceFiles].flatMap(({ statements }) => [...statements])) {
      if (
        ts.isImportDeclaration(statement) &&
        ts.isStringLiteral(statement.moduleSpecifier) &&
        statement.importClause
      ) {
        const module = statement.moduleSpecifier.text;
        const { name: defaultName, namedBindings } = statement.importClause;

        if (
          defaultName?.text === name ||
          (namedBindings && ts.isNamespaceImport(namedBindings) && namedBindings.name.text === name)
        ) {
          return { module, isWhole: true };
        }

        if (
          namedBindings &&
          ts.isNamedImports(namedBindings) &&
          namedBindings.elements.some((element: ts.ImportSpecifier) => element.name.text === name)
        ) {
          return { module, isWhole: false };
        }
      }
    }

    return undefined;
  };

  // The identifier at the root of the given property accesses (e.g. Intl in Intl.DateTimeFormat), if any.

  const rootIdentifier = (expression: ts.Expression): ts.Identifier | undefined => {
    let res = expression;

    while (ts.isPropertyAccessExpression(res)) {
      res = res.expression;
    }

    return ts.isIdentifier(res) ? res : undefined;
  };

  // Whether the given identifier refers to one of the objects of PURE_CONSTRUCTORS, PURE_FUNCTIONS, PURE_CONVERSIONS,
  // and PURE_PROPERTIES, i.e. to the node:path module if it is path or to a global object otherwise, rather than to
  // something that our code declares (e.g. a local variable named path) or imports.

  const isKnownObject = (identifier: ts.Identifier | undefined): boolean => {
    if (!identifier || findDeclaration(identifier)) {
      return false;
    }

    const imported = importOf(identifier.text);

    return identifier.text === 'path'
      ? !!imported?.isWhole && ['node:path', 'path'].includes(imported.module)
      : !imported;
  };

  // Whether the given identifier refers to something that is imported or declared using const (be it in our script or,
  // in a Vue file, in the other one), rather than to a global object (e.g. URL or JSON).

  const isImportedOrDeclaredAsConst = (identifier: ts.Identifier): boolean => {
    const nameIdentifier = findDeclaration(identifier) ?? findTopLevelDeclaration(identifier.text);

    return nameIdentifier
      ? ts.isVariableDeclaration(nameIdentifier.parent) &&
          (ts.getCombinedNodeFlags(nameIdentifier.parent) & ts.NodeFlags.Const) !== 0
      : !!importOf(identifier.text);
  };

  // Whether the given identifier refers to an enum that is declared in our code.

  const isEnum = (identifier: ts.Identifier): boolean => {
    const nameIdentifier = findDeclaration(identifier);

    return !!nameIdentifier && ts.isEnumDeclaration(nameIdentifier.parent);
  };

  // Whether the given expression is made only of literals, enum values, constants, and pure operations on them.

  const isConstantExpression = (
    expression: ts.Expression,
    isConstantName: (identifier: ts.Identifier) => boolean
  ): boolean => {
    if (
      ts.isParenthesizedExpression(expression) ||
      ts.isAsExpression(expression) ||
      ts.isSatisfiesExpression(expression) ||
      ts.isTypeAssertionExpression(expression) ||
      ts.isNonNullExpression(expression) ||
      ts.isSpreadElement(expression)
    ) {
      return isConstantExpression(expression.expression, isConstantName);
    }

    if (
      ts.isNumericLiteral(expression) ||
      ts.isBigIntLiteral(expression) ||
      ts.isStringLiteral(expression) ||
      ts.isNoSubstitutionTemplateLiteral(expression) ||
      ts.isRegularExpressionLiteral(expression) ||
      expression.kind === ts.SyntaxKind.TrueKeyword ||
      expression.kind === ts.SyntaxKind.FalseKeyword ||
      expression.kind === ts.SyntaxKind.NullKeyword
    ) {
      return true;
    }

    if (ts.isIdentifier(expression)) {
      return ['undefined', 'Infinity', 'NaN'].includes(expression.text) || isConstantName(expression);
    }

    if (ts.isPrefixUnaryExpression(expression)) {
      return isConstantExpression(expression.operand, isConstantName);
    }

    if (ts.isTypeOfExpression(expression) || ts.isVoidExpression(expression)) {
      return isConstantExpression(expression.expression, isConstantName);
    }

    if (ts.isBinaryExpression(expression)) {
      return (
        isConstantExpression(expression.left, isConstantName) && isConstantExpression(expression.right, isConstantName)
      );
    }

    if (ts.isConditionalExpression(expression)) {
      return (
        isConstantExpression(expression.condition, isConstantName) &&
        isConstantExpression(expression.whenTrue, isConstantName) &&
        isConstantExpression(expression.whenFalse, isConstantName)
      );
    }

    if (ts.isTemplateExpression(expression)) {
      return expression.templateSpans.every((span: ts.TemplateSpan) =>
        isConstantExpression(span.expression, isConstantName)
      );
    }

    if (ts.isArrayLiteralExpression(expression)) {
      return expression.elements.every(
        (element: ts.Expression) => !ts.isOmittedExpression(element) && isConstantExpression(element, isConstantName)
      );
    }

    if (ts.isObjectLiteralExpression(expression)) {
      return expression.properties.every(
        (property: ts.ObjectLiteralElementLike) =>
          (ts.isShorthandPropertyAssignment(property) &&
            !property.objectAssignmentInitializer &&
            isConstantName(property.name)) ||
          (ts.isSpreadAssignment(property) && isConstantExpression(property.expression, isConstantName)) ||
          (ts.isPropertyAssignment(property) &&
            (!ts.isComputedPropertyName(property.name) ||
              isConstantExpression(property.name.expression, isConstantName)) &&
            isConstantExpression(property.initializer, isConstantName))
      );
    }

    if (ts.isNewExpression(expression)) {
      // Note #1: we only consider the constructors of some built-in objects to be pure, since others may have side
      //          effects (e.g. new Worker()) or create objects whose state changes (e.g. new AbortController()).
      // Note #2: new Date() (i.e. without any argument) gives the current date and time, so it is not pure.

      const constructorName = expression.expression.getText(sourceFile);

      return (
        PURE_CONSTRUCTORS.test(constructorName) &&
        isKnownObject(rootIdentifier(expression.expression)) &&
        !(constructorName === 'Date' && !expression.arguments?.length) &&
        (expression.arguments ?? []).every((argument: ts.Expression) => isConstantExpression(argument, isConstantName))
      );
    }

    if (
      ts.isCallExpression(expression) &&
      (([PURE_FUNCTIONS, PURE_CONVERSIONS].some((pattern: RegExp) =>
        pattern.test(expression.expression.getText(sourceFile))
      ) &&
        isKnownObject(rootIdentifier(expression.expression))) ||
        (ts.isPropertyAccessExpression(expression.expression) &&
          (PRIMITIVE_METHODS.has(expression.expression.name.text) ||
            OTHER_PURE_METHODS.has(expression.expression.name.text)) &&
          isConstantExpression(expression.expression.expression, isConstantName)))
    ) {
      return expression.arguments.every((argument: ts.Expression) => isConstantExpression(argument, isConstantName));
    }

    if (ts.isPropertyAccessExpression(expression) || ts.isElementAccessExpression(expression)) {
      // Note: this includes accessing an element or a property of a constant (e.g. X[0] or X.length).

      return (
        (PURE_PROPERTIES.test(expression.getText(sourceFile)) && isKnownObject(rootIdentifier(expression))) ||
        (((ts.isIdentifier(expression.expression) && isEnum(expression.expression)) ||
          isConstantExpression(expression.expression, isConstantName)) &&
          (ts.isPropertyAccessExpression(expression) ||
            isConstantExpression(expression.argumentExpression, isConstantName)))
      );
    }

    return false;
  };

  // The values that the given expression may have, i.e. the expression itself without its parentheses, casts, etc. or,
  // if it is a conditional or a logical expression, the values that its branches may have, looking through any call to
  // Object.freeze().

  const possibleValues = (expression: ts.Expression): ts.Expression[] => {
    const value = withoutCasts(expression);

    if (ts.isCallExpression(value) && value.expression.getText() === 'Object.freeze' && value.arguments[0]) {
      return possibleValues(value.arguments[0]);
    }

    if (ts.isConditionalExpression(value)) {
      return [...possibleValues(value.whenTrue), ...possibleValues(value.whenFalse)];
    }

    if (
      ts.isBinaryExpression(value) &&
      [ts.SyntaxKind.AmpersandAmpersandToken, ts.SyntaxKind.BarBarToken, ts.SyntaxKind.QuestionQuestionToken].includes(
        value.operatorToken.kind
      )
    ) {
      return [...possibleValues(value.left), ...possibleValues(value.right)];
    }

    return [value];
  };

  // Whether the given value (see possibleValues()) may change (see Note #2), i.e. whether it is known to be an array or
  // an object, is what a pure function or method that may return one returns, or is a regular expression literal with a
  // state (i.e. with the g or y flag).

  const mayChange = (value: ts.Expression): boolean => {
    if (ts.isCallExpression(value)) {
      return ts.isPropertyAccessExpression(value.expression) && OTHER_PURE_METHODS.has(value.expression.name.text)
        ? !ts.isStringLiteralLike(value.expression.expression) || value.expression.name.text === 'split'
        : /^(Array\.(from|of)|JSON\.parse|Object\.\w+)$/.test(value.expression.getText());
    }

    if (ts.isRegularExpressionLiteral(value)) {
      return /[gy][a-z]*$/.test(value.text);
    }

    return ts.isArrayLiteralExpression(value) || ts.isObjectLiteralExpression(value) || ts.isNewExpression(value);
  };

  // Whether the given expression defines props or emits, i.e. is a call to defineProps(), withDefaults(defineProps(),
  // ...), or defineEmits().

  const isPropsOrEmits = (value: ts.Expression): boolean => {
    const expression = withoutCasts(value);

    if (!ts.isCallExpression(expression) || !ts.isIdentifier(expression.expression)) {
      return false;
    }

    const name = expression.expression.text;
    const firstArgument = expression.arguments[0];

    return (
      name === 'defineProps' ||
      name === 'defineEmits' ||
      (name === 'withDefaults' &&
        !!firstArgument &&
        ts.isCallExpression(firstArgument) &&
        ts.isIdentifier(firstArgument.expression) &&
        firstArgument.expression.text === 'defineProps')
    );
  };

  // Whether the given statement is a variable statement (i.e. not a function, and not props or emits, see Note #3).

  const isVariableStatement = (statement: ts.Statement | undefined): statement is ts.VariableStatement =>
    !!statement &&
    ts.isVariableStatement(statement) &&
    !statement.declarationList.declarations.some(({ initializer }: ts.VariableDeclaration) => {
      const value = initializer && withoutCasts(initializer);

      return !!value && (ts.isArrowFunction(value) || ts.isFunctionExpression(value) || isPropsOrEmits(value));
    });

  // Whether the given statement defines props or emits, be they assigned to a variable or not.

  const definesPropsOrEmits = (statement: ts.Statement): boolean =>
    ts.isVariableStatement(statement)
      ? statement.declarationList.declarations.some(
          ({ initializer }: ts.VariableDeclaration) => !!initializer && isPropsOrEmits(initializer)
        )
      : ts.isExpressionStatement(statement) && isPropsOrEmits(statement.expression);

  // Whether there is an empty line between the given lines (excluded).

  const hasEmptyLineBetween = (startLine: number, endLine: number): boolean =>
    lines.slice(startLine + 1, endLine).some((line: string) => line.trim() === '');

  // Whether there is a comment that is not attached to a declaration (i.e. that is followed by an empty line) between
  // the given lines (excluded).

  const hasDetachedCommentBetween = (startLine: number, endLine: number): boolean => {
    const between = lines.slice(startLine + 1, endLine);

    return between.some(
      (line: string, index: number) =>
        line.trim() !== '' && between.slice(index + 1).some((nextLine: string) => nextLine.trim() === '')
    );
  };

  // Check the given statements, given the constants and the (other) variables of the outer scopes.
  // Note: we keep track of variables so that one that is named in UPPER_SNAKE_CASE (e.g. `let COUNT = 0`) is not taken
  //       for a constant.

  const checkStatements = (
    statements: readonly ts.Statement[],
    outerConstants: Set<string>,
    outerVariables: Set<string>
  ): void => {
    const constants = new Set(outerConstants);
    const scopeVariables = new Set(outerVariables);
    let i = 0;

    const isConstantName = (identifier: ts.Identifier): boolean =>
      !scopeVariables.has(identifier.text) &&
      (constants.has(identifier.text) ||
        (UPPER_SNAKE_CASE.test(identifier.text) && isImportedOrDeclaredAsConst(identifier)));

    while (i < statements.length) {
      if (!isVariableStatement(statements[i])) {
        ++i;

        continue;
      }

      // Determine our group, i.e. our consecutive variable statements, and which of them are constants.

      // Note: a statement is neutral if we cannot tell that what it declares using const is constant (e.g. because it
      //       is initialised from an imported enum), but its name says that it is. We then check neither its position
      //       nor that of what is next to it relative to it.

      const group: {
        statement: ts.VariableStatement;
        isConstant: boolean;
        isNeutral: boolean;
        dependsOnVariable: boolean;
      }[] = [];
      const variables = new Set<string>();

      while (i < statements.length) {
        const statement = statements[i];

        if (!isVariableStatement(statement)) {
          break;
        }

        const previousStatement = group.at(-1)?.statement;

        if (
          previousStatement &&
          hasDetachedCommentBetween(lineOf(previousStatement.getEnd()), lineOf(statement.getStart()))
        ) {
          break;
        }

        const isConst = (statement.declarationList.flags & ts.NodeFlags.Const) !== 0;
        let isConstant = isConst;
        let isNeutral = isConst;
        let dependsOnVariable = false;

        for (const declaration of statement.declarationList.declarations) {
          const name = ts.isIdentifier(declaration.name) ? declaration.name.text : undefined;
          const initializer = declaration.initializer;
          const isDeclarationConstant =
            isConst &&
            !!name &&
            !!initializer &&
            isConstantExpression(initializer, isConstantName) &&
            (UPPER_SNAKE_CASE.test(name) || !possibleValues(initializer).some(mayChange));

          isNeutral &&=
            isDeclarationConstant ||
            bindingNames(declaration.name).every(({ text }: ts.Identifier) => UPPER_SNAKE_CASE.test(text));

          if (initializer) {
            const visit = (node: ts.Node): void => {
              if (ts.isTypeNode(node)) {
                return;
              }

              if (ts.isIdentifier(node) && variables.has(node.text) && isValueReference(node)) {
                dependsOnVariable = true;
              }

              node.forEachChild(visit);
            };

            visit(initializer);
          }

          if (isDeclarationConstant && name) {
            constants.add(name);
            scopeVariables.delete(name);

            if (!UPPER_SNAKE_CASE.test(name)) {
              report(declaration, `constant ${name} is not in UPPER_SNAKE_CASE.`);
            }
          } else {
            isConstant = false;

            for (const identifier of bindingNames(declaration.name)) {
              constants.delete(identifier.text);
              scopeVariables.add(identifier.text);
            }
          }
        }

        if (!isConstant) {
          for (const declaration of statement.declarationList.declarations) {
            for (const identifier of bindingNames(declaration.name)) {
              variables.add(identifier.text);
            }
          }
        }

        group.push({ statement, isConstant, isNeutral: isNeutral && !isConstant, dependsOnVariable });

        ++i;
      }

      // Check that our constants come first, followed by an empty line.

      let hasVariable = false;

      group.forEach(({ statement, isConstant, isNeutral, dependsOnVariable }, index: number) => {
        if (isConstant) {
          if (hasVariable && !dependsOnVariable) {
            report(statement, 'constant declared after a variable of its group.');
          }
        } else if (!isNeutral) {
          const previous = group[index - 1];

          if (
            !hasVariable &&
            previous?.isConstant &&
            !hasEmptyLineBetween(lineOf(previous.statement.getEnd()), lineOf(statement.getStart()))
          ) {
            report(statement, 'no empty line between the constants and the variables of its group.');
          }

          hasVariable = true;
        }
      });
    }

    // Check that an empty line separates our declarations from the code that follows them, if any.
    // Note: a function is a declaration, be it assigned to a variable or not (see Note #3).

    const isDeclaration = (statement: ts.Statement): boolean =>
      ts.isVariableStatement(statement) || ts.isFunctionDeclaration(statement);

    statements.forEach((statement: ts.Statement, index: number) => {
      const nextStatement = statements[index + 1];

      if (
        nextStatement &&
        isDeclaration(statement) &&
        !isDeclaration(nextStatement) &&
        !hasEmptyLineBetween(lineOf(statement.getEnd()), lineOf(nextStatement.getStart()))
      ) {
        report(nextStatement, 'no empty line between some declarations and the code that follows them.');
      }
    });

    // Check the blocks within our statements, given the constants and the variables that are in scope, including the
    // variables that a node declares for its own scope (e.g. the parameters of a function).

    const visit = (node: ts.Node, innerConstants: Set<string>, innerVariables: Set<string>): void => {
      if (ts.isBlock(node) || ts.isModuleBlock(node) || ts.isCaseClause(node) || ts.isDefaultClause(node)) {
        checkStatements(node.statements, innerConstants, innerVariables);

        return;
      }

      const names = scopeNames(node).map((identifier: ts.Identifier) => identifier.text);
      const nodeConstants = names.length
        ? new Set([...innerConstants].filter((constant: string) => !names.includes(constant)))
        : innerConstants;
      const nodeVariables = names.length ? new Set([...innerVariables, ...names]) : innerVariables;

      node.forEachChild((child: ts.Node) => visit(child, nodeConstants, nodeVariables));
    };

    for (const statement of statements) {
      visit(statement, constants, scopeVariables);
    }
  };

  checkStatements(sourceFile.statements, new Set(), new Set());

  // Check that our props and emits, if any, are defined before our constants and variables.

  const firstVariableIndex = sourceFile.statements.findIndex(isVariableStatement);

  sourceFile.statements.forEach((statement: ts.Statement, index: number) => {
    if (firstVariableIndex !== -1 && index > firstVariableIndex && definesPropsOrEmits(statement)) {
      report(statement, 'props or emits defined after a constant or a variable.');
    }
  });
};

// Check our files, i.e. those that Git tracks and those that it does not ignore (e.g. a new file that has yet to be
// added to Git), skipping those that have been deleted (but not yet from Git), those that are not regular files (e.g. a
// symbolic link or a submodule), and those that are not text files (i.e. that contain a NUL character).
// Note #1: we use -z so that Git neither quotes nor escapes paths (e.g. those with non-ASCII characters).
// Note #2: we check our files with LF line endings, since they may have CRLF ones on Windows (see .gitattributes).

const gitLsFiles = spawnSync({
  cmd: ['git', 'ls-files', '-z', '--cached', '--others', '--exclude-standard'],
  stdout: 'pipe',
  stderr: 'inherit'
});

if (!gitLsFiles.success) {
  throw new Error('Failed to list our files (git ls-files failed).');
}

for (const file of gitLsFiles.stdout.toString().split('\0').filter(Boolean)) {
  if (!fs.lstatSync(file, { throwIfNoEntry: false })?.isFile()) {
    continue;
  }

  const contents = fs.readFileSync(file, 'utf8').replaceAll('\r\n', '\n');

  if (contents.includes('\0')) {
    continue;
  }

  checkWhitespace(file, contents);
  checkPunctuation(file, contents);

  if (/\.(css|gitignore|html|mjs|toml|ts|vue|yml)$/.test(file)) {
    checkNotes(file, contents);
    checkCommentSpacing(file, contents);
  }

  if (/\.(mjs|ts|vue)$/.test(file)) {
    if (file.endsWith('.vue')) {
      const { descriptor } = parseVue(contents, { filename: file });
      const scripts = [descriptor.script, descriptor.scriptSetup].filter((script) => !!script);

      for (const script of scripts) {
        checkConstantsAndVariables(
          file,
          script.content,
          script.loc.start.line - 1,
          scripts.filter((otherScript) => otherScript !== script).map(({ content }) => content)
        );
      }
    } else {
      checkConstantsAndVariables(file, contents, 0, []);
    }
  }
}

if (issues.length) {
  for (const issue of issues) {
    console.error(issue);
  }

  process.exit(1);
}

console.log('Our codebase follows our conventions.');
