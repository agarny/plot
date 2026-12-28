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
//          same file), other constants, and pure operations on them, including an array or object that is created from
//          them and never changed. Our check of whether such an array or object is never changed is an approximation:
//          we consider it changed if something is assigned to one of its elements or properties (including through a
//          destructuring assignment, e.g. `[x[0]] = [1]`), if a method that may change it is called on it (including a
//          borrowed one, e.g. `Array.prototype.push.call(x, 1)`, and exec() and test() on a regular expression with the
//          g or y flag), if it is the target of a built-in function that changes its target (e.g. Object.assign()), or
//          if one of its aliases gets changed, unless it is a primitive (e.g. an element of an array of numbers). Its
//          aliases are the variables and parameters that it initialises or to which it is assigned, be it as a whole
//          (e.g. alias in `const alias = x`, `alias = x`, or `(alias = x) => ...`) or not (e.g. first in
//          `const [first] = x` or element in `for (const element of x)`), the parameters of the callback of an
//          iteration method (e.g. element and array in `x.forEach((element, index, array) => ...)`), what some methods
//          return (e.g. x.at() and x.find(), or x.map() if its callback returns an element), the views of its buffer
//          (e.g. `new Uint8Array(x.buffer)`), and, albeit only through its elements or properties, its copies (e.g.
//          `x.slice()`, `x.flat()`, `Object.values(x)`, or `[...x]`), as well as what holds it (e.g. `[x]` or
//          `{ a: x, b: [] }`), in which case only through what leads to it (e.g. not through b). If none of this is the
//          case, but it is exposed, i.e. used in such a way that something that we do not follow may change it (it, or
//          one of its elements or properties that is not a primitive, is passed to a function that is not known not to
//          change it, assigned to a property, returned, or exported), then we cannot tell whether it gets changed, so
//          we rely on its name, i.e. we consider it a constant only if its name is in UPPER_SNAKE_CASE. All of this
//          also holds when it is used through a conditional or a logical expression (e.g. `(c ? x : y).push(1)` or
//          `return x ?? y`) and, in a Vue file, when it is used in its other script or in its template. Finally, if
//          something that is declared using const has its name in UPPER_SNAKE_CASE, but we do not know its initialiser
//          to be constant (e.g. `Kind.A` if Kind is imported), then we do not check its position.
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

// The methods that change what they are called on, be it an array or an object that is created using new (see
// PURE_CONSTRUCTORS), besides those whose name starts with set (e.g. set() and setTime()).

const CHANGING_METHODS = new Set([
  'add',
  'clear',
  'compile',
  'copyWithin',
  'delete',
  'fill',
  'getOrInsert',
  'getOrInsertComputed',
  'pop',
  'push',
  'reverse',
  'shift',
  'sort',
  'splice',
  'unshift'
]);
const CHANGING_FUNCTIONS = new Set([
  'Object.assign',
  'Object.defineProperties',
  'Object.defineProperty',
  'Object.setPrototypeOf',
  'Reflect.defineProperty',
  'Reflect.deleteProperty',
  'Reflect.set',
  'Reflect.setPrototypeOf'
]);

// The methods that return one of the elements (or values) of what they are called on.

const ELEMENT_METHODS = new Set(['at', 'find', 'findLast', 'get']);

// The methods that return a (shallow) copy of what they are called on, or an iterator over it, i.e. something that
// holds its elements (or values), be it in pairs (see entries()), without some of their levels (see flat()), or as the
// value property of an object (see next()).

const COPY_METHODS = new Set([
  'concat',
  'difference',
  'drop',
  'entries',
  'filter',
  'flat',
  'intersection',
  'keys',
  'next',
  'slice',
  'symmetricDifference',
  'take',
  'toArray',
  'toReversed',
  'toSorted',
  'toSpliced',
  'union',
  'values',
  'with'
]);

// The functions and constructors that return something that holds the elements (or values) of their argument, along
// with how much deeper than in what they return those elements are in their argument (e.g. 1 for Object.fromEntries(),
// since it gets them from pairs, and -1 for Object.entries(), since it puts them in pairs).

const COPY_FUNCTIONS = new Map([
  ['Array.from', 0],
  ['Object.assign', 0],
  ['Object.entries', -1],
  ['Object.fromEntries', 1],
  ['Object.values', 0],
  ['new Map', 1],
  ['new Set', 0]
]);

// The iteration methods, along with the index of the parameter of their callback that is an element. The parameter
// after the next one is what they are called on.

const ITERATION_METHODS = new Map([
  ['every', 0],
  ['filter', 0],
  ['find', 0],
  ['findIndex', 0],
  ['findLast', 0],
  ['findLastIndex', 0],
  ['flatMap', 0],
  ['forEach', 0],
  ['map', 0],
  ['reduce', 1],
  ['reduceRight', 1],
  ['some', 0]
]);

// How deep within its holders (e.g. 2 for x in [[x]]) we follow what we are after, so that we do not endlessly follow
// something that holds itself (e.g. `x = [x]`).

const MAX_HOLDER_DEPTH = 5;

// The key that leads from the buffer of a typed array (i.e. x.buffer) to that typed array, since we consider the former
// to hold the latter, and the functions and constructors that return a view of the buffer that they are given.

const BUFFER_KEY = '<buffer>';
const VIEW_FUNCTIONS = /^(Buffer\.from|new (DataView|\w+(\d|Clamped)Array))$/;

// The functions and constructors that neither change what they are given nor make it available to something else.

const READ_ONLY_FUNCTIONS =
  /^(Array\.isArray|Boolean|JSON\.stringify|Math\.\w+|Number|Object\.(hasOwn|is|isFrozen|keys)|String|console\.\w+)$/;
const READ_ONLY_CONSTRUCTORS = /^new (Date|Error|Intl\.\w+|\w+(\d|Clamped)Array)$/;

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

// Check that the notes of the comments of the given contents of the given file are labelled and aligned as they should.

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

// Check that, in the given contents of the given file, there is an empty line between a comment and the code to which it
// applies.
// Note #1: this is only about comments that are on lines of their own, i.e. not about a comment at the end of a line of
//          code or within it.
// Note #2: a comment that is followed by the end of a block (e.g. `}` or `</div>`) doesn't apply to it (e.g. it explains
//          why a block is empty), so there doesn't need to be an empty line between them.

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

// The parts of a node of the AST of a Vue template that we use (see @vue/compiler-core), i.e. the props (i.e.
// attributes and directives) and children of an element, the name, argument, and expression of a directive, and the
// content of an interpolation (i.e. {{ ... }}) or of an expression.

type VueTemplateNode = {
  props?: VueTemplateNode[];
  children?: VueTemplateNode[];
  name?: string;
  arg?: VueTemplateNode;
  exp?: VueTemplateNode;
  content?: string | VueTemplateNode;
  isStatic?: boolean;
};

// What we know about an array or object (see Note #2), i.e. whether it is a primitive (e.g. a number in an array of
// numbers), whether it contains an array or an object (or something that may be one), and whether it is a regular
// expression with a state (i.e. with the g or y flag, so that exec() and test() change its lastIndex property).

type ValueKind = {
  isPrimitive: boolean;
  hasNestedObjects: boolean;
  isStatefulRegExp: boolean;
};

// The kind of what is at the given depth (e.g. 1 for an element) within an array or object of the given kind whose
// changes we look for from the given depth.
// Note: what is at a depth that is lower than or equal to the one from which we look for changes holds what we look
//       for, so it has the same kind.

const kindAt = (kind: ValueKind, depth: number, minDepth: number): ValueKind =>
  depth > minDepth
    ? {
        isPrimitive: !kind.hasNestedObjects,
        hasNestedObjects: kind.hasNestedObjects,
        isStatefulRegExp: false
      }
    : kind;

// Whether calling the given method on something of the given kind may change it.

const isChangingMethod = (method: string, kind: ValueKind): boolean =>
  (kind.isStatefulRegExp && (method === 'exec' || method === 'test')) ||
  CHANGING_METHODS.has(method) ||
  method.startsWith('set');

// The code of the for...of loop that is equivalent to the given v-for directive (e.g. item in items or (item, index) in
// items) when its element and the descendants of its element have the given code.
// Note: we parse its aliases as the elements of a destructuring pattern, so that we can tell them apart even if the
//       first one is itself destructured (e.g. ({ a, b }, index) in items).

const vueForCode = (content: string, code: string): string => {
  const [, rawAliases = '', source = ''] = /^\s*([\s\S]*?)\s+(?:in|of)\s+([\s\S]*?)\s*$/.exec(content) ?? [];
  const aliases = /^\(([\s\S]*)\)$/.exec(rawAliases)?.[1] ?? rawAliases;
  const statement = ts.createSourceFile('for.ts', `let [${aliases}] = [];`, ts.ScriptTarget.Latest, true).statements[0];
  const pattern =
    statement && ts.isVariableStatement(statement) ? statement.declarationList.declarations[0]?.name : undefined;
  const [firstAlias = '_', ...otherAliases] =
    pattern && ts.isArrayBindingPattern(pattern)
      ? pattern.elements.map((element: ts.ArrayBindingElement) => element.getText() || '_')
      : [];
  const otherDeclarations = otherAliases.map((alias: string) => `let ${alias};\n`).join('');

  return `for (const ${firstAlias} of (${source}\n)) {\n${otherDeclarations}${code}}\n`;
};

// The code that is equivalent to the given event handler of a Vue template, i.e. a call if it is a method handler (e.g.
// x.clear), an expression if it is a function, or a block of statements otherwise.

const vueHandlerCode = (content: string): string => {
  const { statements } = ts.createSourceFile('handler.ts', content, ts.ScriptTarget.Latest, true);
  const [statement] = statements;

  if (
    statement &&
    statements.length === 1 &&
    ts.isExpressionStatement(statement) &&
    !content.trimEnd().endsWith(';') &&
    (ts.isPropertyAccessExpression(statement.expression) ||
      ts.isElementAccessExpression(statement.expression) ||
      ts.isNonNullExpression(statement.expression))
  ) {
    return `${content}\n();\n`;
  }

  return /^\s*(async\s+)?function\b/.test(content) ? `(${content}\n);\n` : `{\n${content}\n}\n`;
};

// The code that is equivalent to the given node of the AST of a Vue template and to its descendants, as far as what
// gets changed (see Note #2) is concerned, i.e. their expressions, with a loop for v-for, an assignment for v-model,
// and a function for v-slot.
// Note: we end an expression with a new line in case it ends with a comment.

const vueTemplateCode = (node: VueTemplateNode): string => {
  let childrenCode = (node.children ?? []).map(vueTemplateCode).join('');
  let code = '';
  let forContent: string | undefined;

  if (typeof node.content === 'object' && typeof node.content.content === 'string') {
    code += `(${node.content.content}\n);\n`;
  }

  for (const { name, arg, exp } of node.props ?? []) {
    if (arg && !arg.isStatic && typeof arg.content === 'string') {
      code += `(${arg.content}\n);\n`;
    }

    if (typeof exp?.content !== 'string' || !exp.content.trim()) {
      continue;
    }

    if (name === 'for') {
      forContent = exp.content;
    } else if (name === 'slot') {
      childrenCode = `((${exp.content}\n) => {\n${childrenCode}});\n`;
    } else if (name === 'model') {
      code += `(${exp.content}\n) = $event;\n`;
    } else if (name === 'on' && arg) {
      code += vueHandlerCode(exp.content);
    } else {
      code += `(${exp.content}\n);\n`;
    }
  }

  code += childrenCode;

  return forContent === undefined ? code : vueForCode(forContent, code);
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
// script of a Vue file), follows our constants and variables conventions, given the other codes that can refer to what
// it declares, i.e. that of the other script and that of the template (see vueTemplateCode()) of its Vue file, if any.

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

  // Go up the element and property accesses (e.g. x[0].y), casts, and parentheses of the given node, so that we can
  // tell what is done with it.

  const outermostAccess = (node: ts.Node): ts.Node => {
    let res = node;

    while (
      res.parent &&
      (((ts.isElementAccessExpression(res.parent) || ts.isPropertyAccessExpression(res.parent)) &&
        res.parent.expression === res) ||
        ts.isParenthesizedExpression(res.parent) ||
        ts.isAsExpression(res.parent) ||
        ts.isSatisfiesExpression(res.parent) ||
        ts.isTypeAssertionExpression(res.parent) ||
        ts.isNonNullExpression(res.parent))
    ) {
      res = res.parent;
    }

    return res;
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

  // Whether the given node declares (i.e. shadows) the given name.

  const declaresName = (node: ts.Node, name: string, declarationName: ts.Node): boolean =>
    declaredNames(node).some((identifier: ts.Identifier) => identifier.text === name && identifier !== declarationName);

  // The declaration of the given identifier, i.e. the identifier that declares it and the scope in which it does, if
  // any.

  const findDeclaration = (
    identifier: ts.Identifier
  ): { nameIdentifier: ts.Identifier; scope: ts.Node } | undefined => {
    for (let ancestor = identifier.parent; ancestor; ancestor = ancestor.parent) {
      const nameIdentifier = declaredNames(ancestor).find(
        (declaredName: ts.Identifier) => declaredName.text === identifier.text
      );

      if (nameIdentifier) {
        return { nameIdentifier, scope: ancestor };
      }
    }

    return undefined;
  };

  // The declaration, at the top level of our script or, in a Vue file, of the other one, of the given name, if any.

  const findTopLevelDeclaration = (name: string): { nameIdentifier: ts.Identifier; scope: ts.Node } | undefined => {
    for (const scope of [sourceFile, ...otherSourceFiles]) {
      const nameIdentifier = statementsNames(scope.statements).find(({ text }: ts.Identifier) => text === name);

      if (nameIdentifier) {
        return { nameIdentifier, scope };
      }
    }

    return undefined;
  };

  // The targets of the given assignment target, i.e. the target itself or, if it is a destructuring pattern (e.g.
  // [a, { b }]), the targets of its elements.

  const assignmentTargets = (target: ts.Expression): ts.Expression[] => {
    if (ts.isParenthesizedExpression(target)) {
      return assignmentTargets(target.expression);
    }

    if (ts.isArrayLiteralExpression(target)) {
      return target.elements.flatMap((element: ts.Expression) =>
        ts.isOmittedExpression(element)
          ? []
          : assignmentTargets(ts.isSpreadElement(element) ? element.expression : element)
      );
    }

    if (ts.isObjectLiteralExpression(target)) {
      return target.properties.flatMap((property: ts.ObjectLiteralElementLike) => {
        if (ts.isShorthandPropertyAssignment(property)) {
          return [property.name];
        }

        if (ts.isPropertyAssignment(property)) {
          return assignmentTargets(property.initializer);
        }

        return ts.isSpreadAssignment(property) ? assignmentTargets(property.expression) : [];
      });
    }

    if (ts.isBinaryExpression(target) && target.operatorToken.kind === ts.SyntaxKind.EqualsToken) {
      return assignmentTargets(target.left); // A target with a default value (e.g. a in [a = 1]).
    }

    return [target];
  };

  // Whether the given node is an assignment that may make its target refer to its right-hand side, i.e. a plain or a
  // logical assignment (e.g. x = y or x ??= y, but not x += y).

  const isReferenceAssignment = (node: ts.Node): node is ts.BinaryExpression =>
    ts.isBinaryExpression(node) &&
    [
      ts.SyntaxKind.EqualsToken,
      ts.SyntaxKind.AmpersandAmpersandEqualsToken,
      ts.SyntaxKind.BarBarEqualsToken,
      ts.SyntaxKind.QuestionQuestionEqualsToken
    ].includes(node.operatorToken.kind);

  // Whether the given node is what a for...of or a for...in loop assigns to (e.g. x[0] in for (x[0] of [1])).

  const isForTarget = (node: ts.Node): boolean =>
    (ts.isForOfStatement(node.parent) || ts.isForInStatement(node.parent)) && node.parent.initializer === node;

  // Whether the given node is the target of an element or a property of a destructuring assignment (e.g. x[0] in
  // [x[0]] = [1]).

  const isDestructuringAssignmentTarget = (node: ts.Node): boolean => {
    let pattern = node;

    while (
      pattern.parent &&
      (ts.isArrayLiteralExpression(pattern.parent) ||
        ts.isObjectLiteralExpression(pattern.parent) ||
        ts.isSpreadElement(pattern.parent) ||
        ts.isSpreadAssignment(pattern.parent) ||
        ts.isParenthesizedExpression(pattern.parent) ||
        (ts.isPropertyAssignment(pattern.parent) && pattern.parent.initializer === pattern))
    ) {
      pattern = pattern.parent;
    }

    return (
      pattern !== node &&
      (ts.isArrayLiteralExpression(pattern) || ts.isObjectLiteralExpression(pattern)) &&
      ((ts.isBinaryExpression(pattern.parent) &&
        pattern.parent.operatorToken.kind === ts.SyntaxKind.EqualsToken &&
        pattern.parent.left === pattern) ||
        isForTarget(pattern))
    );
  };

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

  // Go up the element and property accesses, casts, and parentheses of the given node (see outermostAccess()), as well
  // as the conditional and logical expressions of which it is a possible value (e.g. x in c ? x : y or in x ?? y), so
  // that we can tell what is done with it.

  const outermostValue = (node: ts.Node): ts.Node => {
    let res = outermostAccess(node);

    while (
      res.parent &&
      ((ts.isConditionalExpression(res.parent) && res.parent.condition !== res) ||
        (ts.isBinaryExpression(res.parent) &&
          (res.parent.operatorToken.kind === ts.SyntaxKind.BarBarToken ||
            res.parent.operatorToken.kind === ts.SyntaxKind.QuestionQuestionToken ||
            (res.parent.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken && res.parent.right === res))))
    ) {
      res = outermostAccess(res.parent);
    }

    return res;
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

  // The scope of the given variable declaration, i.e. its closest enclosing block, switch block, for loop, or source
  // file.

  const declarationScope = (declaration: ts.VariableDeclaration): ts.Node => {
    let res: ts.Node = declaration.parent;

    while (
      !(
        ts.isBlock(res) ||
        ts.isModuleBlock(res) ||
        ts.isCaseBlock(res) ||
        ts.isSourceFile(res) ||
        ts.isForStatement(res) ||
        ts.isForOfStatement(res) ||
        ts.isForInStatement(res)
      )
    ) {
      res = res.parent;
    }

    return res;
  };

  // The scope of the given parameter or variable declaration, or of the one to which the given element of a
  // destructuring pattern belongs.

  const bindingScope = (binding: ts.ParameterDeclaration | ts.VariableDeclaration | ts.BindingElement): ts.Node => {
    let res = binding;

    while (ts.isBindingElement(res)) {
      res = res.parent.parent;
    }

    return ts.isParameter(res) ? res.parent : declarationScope(res);
  };

  // The array or object literal that directly holds the given node, if any, along with the key that leads to it (e.g. 0
  // for x in [x] or a for x in { a: x }), if we can tell it, and whether it is spread in it (e.g. [...x] or { ...x },
  // in which case the literal only holds its elements or properties).

  const literalHolder = (
    node: ts.Node
  ): { literal: ts.Node; key: string | undefined; isSpread: boolean } | undefined => {
    const parent = node.parent;

    if (ts.isArrayLiteralExpression(parent)) {
      const index = parent.elements.indexOf(node as ts.Expression);
      const key = parent.elements.slice(0, index).some(ts.isSpreadElement) ? undefined : String(index);

      return { literal: parent, key, isSpread: false };
    }

    if (
      (ts.isPropertyAssignment(parent) && parent.initializer === node) ||
      (ts.isShorthandPropertyAssignment(parent) && parent.name === node)
    ) {
      return { literal: parent.parent, key: propertyNameKey(parent.name), isSpread: false };
    }

    if ((ts.isSpreadElement(parent) && ts.isArrayLiteralExpression(parent.parent)) || ts.isSpreadAssignment(parent)) {
      return { literal: parent.parent, key: undefined, isSpread: true };
    }

    return undefined;
  };

  // The key of the given property name (e.g. a for a or 'a', and 0 for 0), if we can tell it.

  const propertyNameKey = (name: ts.Node | undefined): string | undefined =>
    name && (ts.isIdentifier(name) || ts.isStringLiteralLike(name) || ts.isNumericLiteral(name))
      ? name.text
      : undefined;

  // The key of the given property or element access (e.g. a for x.a or x['a'], and 0 for x[0]), if we can tell it (e.g.
  // not for x[i]).

  const accessKey = (access: ts.PropertyAccessExpression | ts.ElementAccessExpression): string | undefined =>
    ts.isPropertyAccessExpression(access) || !ts.isIdentifier(access.argumentExpression)
      ? propertyNameKey(ts.isPropertyAccessExpression(access) ? access.name : access.argumentExpression)
      : undefined;

  // The built-in method that the given call borrows to call it on its first argument (e.g. push for
  // Array.prototype.push.call(x, 1) or [].push.apply(x, [1])), if any, along with whether it is applied, i.e. given its
  // arguments as an array.

  const borrowedMethod = (call: ts.CallExpression): { name: string; isApplied: boolean } | undefined => {
    const callee = withoutCasts(call.expression);

    if (!ts.isPropertyAccessExpression(callee) || !['apply', 'call'].includes(callee.name.text)) {
      return undefined;
    }

    const method = withoutCasts(callee.expression);

    if (!ts.isPropertyAccessExpression(method) && !ts.isElementAccessExpression(method)) {
      return undefined;
    }

    const owner = withoutCasts(method.expression);
    const name = accessKey(method);

    return name !== undefined &&
      ((ts.isPropertyAccessExpression(owner) && owner.name.text === 'prototype') ||
        ts.isArrayLiteralExpression(owner) ||
        ts.isObjectLiteralExpression(owner))
      ? { name, isApplied: callee.name.text === 'apply' }
      : undefined;
  };

  // Whether what we look for changes to (see isChanged()) is exposed, i.e. whether it is used in such a way that
  // something that we do not follow may change it (e.g. a function to which it is passed), so that we cannot tell
  // whether it gets changed.

  let isExposed = false;

  // Whether the variable with the given name in the given scope gets changed (see Note #2), given its kind, the depth
  // from which we look for changes (e.g. 1 if we only look for changes to its elements, as when we follow an array that
  // holds what we are after), and the keys that lead to what we are after (e.g. ['a'] for x in { a: x }, with undefined
  // for a key that we cannot tell), following its aliases (but not those that we have already followed in the same way,
  // i.e. for the same kind, depth, and keys).

  const isChanged = (
    nameIdentifier: ts.Identifier,
    scope: ts.Node,
    kind: ValueKind,
    minDepth = 0,
    path: (string | undefined)[] = [],
    followedNameIdentifiers: Map<ts.Identifier, Set<string>> = new Map()
  ): boolean => {
    const name = nameIdentifier.text;
    const followedWays = followedNameIdentifiers.get(nameIdentifier) ?? new Set();
    const way = JSON.stringify([kind, minDepth, path]);
    let res = false;

    // Note: a primitive (e.g. a number in an array of numbers) cannot be changed.

    if (kind.isPrimitive || minDepth > MAX_HOLDER_DEPTH || followedWays.has(way)) {
      return false;
    }

    followedNameIdentifiers.set(nameIdentifier, followedWays.add(way));

    // Whether the given alias, which is at the given depth within us (e.g. 1 for one of our elements or -1 for an array
    // that holds us) and in which the given keys lead to what we are after, gets changed from the given depth within us
    // (e.g. 1 for a copy of us, which holds our elements, but whose own changes do not change us).
    // Note: an alias looks for changes from the depth at which, within it, what we look for changes from is, and that
    //       is also where what has the kind that it gets is.

    const isAliasChanged = (
      alias: ts.Identifier,
      aliasScope: ts.Node,
      depth: number,
      changeMinDepth: number,
      keys: (string | undefined)[]
    ): boolean =>
      isChanged(
        alias,
        aliasScope,
        kindAt(kind, Math.max(depth, changeMinDepth), minDepth),
        Math.max(0, changeMinDepth - depth),
        keys,
        followedNameIdentifiers
      );

    // Same as isAliasChanged(), but for the variables of the given binding name (e.g. a and b in [a, { b }]).
    // Note: the rest of an array or object (e.g. rest in [a, ...rest]) is a copy of it.

    const isBindingChanged = (
      bindingName: ts.BindingName,
      bindingNameScope: ts.Node,
      depth: number,
      changeMinDepth: number,
      keys: (string | undefined)[]
    ): boolean =>
      ts.isIdentifier(bindingName)
        ? isAliasChanged(bindingName, bindingNameScope, depth, changeMinDepth, keys)
        : (bindingName.elements as readonly ts.ArrayBindingElement[]).some(
            (element: ts.ArrayBindingElement, index: number) => {
              if (ts.isOmittedExpression(element)) {
                return false;
              }

              if (element.dotDotDotToken) {
                return isBindingChanged(element.name, bindingNameScope, depth, Math.max(changeMinDepth, depth + 1), [
                  undefined,
                  ...keys.slice(1)
                ]);
              }

              const key = ts.isArrayBindingPattern(bindingName)
                ? String(index)
                : propertyNameKey(element.propertyName ?? element.name);

              return (
                ((key === undefined || keys[0] === undefined || key === keys[0]) &&
                  isBindingChanged(element.name, bindingNameScope, depth + 1, changeMinDepth, keys.slice(1))) ||
                (key === 'buffer' &&
                  isBindingChanged(element.name, bindingNameScope, depth - 1, Math.max(changeMinDepth, depth), [
                    BUFFER_KEY,
                    ...keys
                  ]))
              );
            }
          );

    // Same as isAliasChanged(), but for the variables of the given assignment target (e.g. a and b in [a, b] = x).

    const isTargetChanged = (
      target: ts.Expression,
      depth: number,
      changeMinDepth: number,
      keys: (string | undefined)[]
    ): boolean =>
      assignmentTargets(target)
        .filter(ts.isIdentifier)
        .some((identifier: ts.Identifier) => {
          const declaration = findDeclaration(identifier) ?? findTopLevelDeclaration(identifier.text);

          if (!declaration) {
            isExposed = true;

            return false;
          }

          return isAliasChanged(
            declaration.nameIdentifier,
            declaration.scope,
            depth + (ts.isIdentifier(target) ? 0 : 1),
            changeMinDepth,
            ts.isIdentifier(target) ? keys : []
          );
        });

    // Whether the given value, which is at the given depth within us and in which the given keys lead to what we are
    // after, gets changed from the given depth within us through an alias, i.e. through the variables or the parameter
    // that it initialises (including as a default value), the variables to which it gets assigned, or the variables of
    // a for...of loop over it, or undefined if it is used in none of these ways.

    const isChangedThroughAlias = (
      value: ts.Node,
      depth: number,
      changeMinDepth: number,
      keys: (string | undefined)[]
    ): boolean | undefined => {
      const parent = value.parent;

      if (
        (ts.isVariableDeclaration(parent) || ts.isParameter(parent) || ts.isBindingElement(parent)) &&
        parent.initializer === value
      ) {
        return isBindingChanged(parent.name, bindingScope(parent), depth, changeMinDepth, keys);
      }

      if (ts.isShorthandPropertyAssignment(parent) && parent.objectAssignmentInitializer === value) {
        return isTargetChanged(parent.name, depth, changeMinDepth, keys); // E.g. ({ a = x } = y).
      }

      if (
        isReferenceAssignment(parent) &&
        parent.right === value &&
        assignmentTargets(parent.left).every(ts.isIdentifier)
      ) {
        return isTargetChanged(parent.left, depth, changeMinDepth, keys);
      }

      if (ts.isForOfStatement(parent) && parent.expression === value) {
        if (ts.isVariableDeclarationList(parent.initializer)) {
          return parent.initializer.declarations.some((declaration: ts.VariableDeclaration) =>
            isBindingChanged(declaration.name, parent, depth + 1, changeMinDepth, keys.slice(1))
          );
        }

        if (assignmentTargets(parent.initializer).every(ts.isIdentifier)) {
          return isTargetChanged(parent.initializer, depth + 1, changeMinDepth, keys.slice(1));
        }
      }

      return undefined;
    };

    // Whether the given copy of something that is at the given depth within us, and in which the given keys lead to
    // what we are after, gets changed from the given depth within us, given how much deeper than in the copy its
    // elements are in what got copied (see COPY_FUNCTIONS).
    // Note: a copy only holds the elements of what got copied, so its own changes do not change us, and its elements
    //       may have other keys.

    const isCopyChanged = (
      copy: ts.Node,
      depth: number,
      changeMinDepth: number,
      keys: (string | undefined)[],
      extraDepth: number
    ): boolean =>
      isValueChanged(
        copy,
        depth + extraDepth,
        Math.max(changeMinDepth, depth + 1 + Math.max(0, extraDepth)),
        extraDepth > 0 ? [] : [...new Array<undefined>(1 - extraDepth).fill(undefined), ...keys.slice(1)]
      );

    // Whether something that is at the given depth within us, and in which the given keys lead to what we are after,
    // gets changed from the given depth within us through what a call returns, given that the given function returns it
    // and may be the callback of that call (e.g. (element) => element in x.map((element) => element)), or undefined if
    // it is not such a callback.
    // Note: the other iteration methods (e.g. filter()) only test what their callback returns.

    const isChangedThroughCallback = (
      returningFunction: ts.Node,
      depth: number,
      changeMinDepth: number,
      keys: (string | undefined)[]
    ): boolean | undefined => {
      const callback = outermostAccess(returningFunction);
      const call = callback.parent;

      if (!ts.isCallExpression(call)) {
        return undefined;
      }

      const callee = withoutCasts(call.expression);
      const isArrayFrom = callee.getText() === 'Array.from' && call.arguments[1] === callback;
      const method =
        call.arguments[0] === callback &&
        (ts.isPropertyAccessExpression(callee) || ts.isElementAccessExpression(callee))
          ? accessKey(callee)
          : undefined;

      if (!isArrayFrom && (method === undefined || !ITERATION_METHODS.has(method))) {
        return undefined;
      }

      if (method === 'reduce' || method === 'reduceRight') {
        const accumulator = (returningFunction as ts.FunctionLikeDeclaration).parameters[0];

        return (
          (!!accumulator && isBindingChanged(accumulator.name, returningFunction, depth, changeMinDepth, keys)) ||
          isValueChanged(call, depth, changeMinDepth, keys)
        );
      }

      return (
        ((isArrayFrom || method === 'map' || method === 'flatMap') &&
          isValueChanged(call, depth - 1, Math.max(changeMinDepth, depth), [undefined, ...keys])) ||
        (method === 'flatMap' && isCopyChanged(call, depth, changeMinDepth, keys, 0))
      );
    };

    // Whether the given value, which is at the given depth within us (e.g. 0 for us or 1 for the element that x.find()
    // returns) and in which the given keys lead to what we are after, gets changed from the given depth within us (e.g.
    // 1 for x.slice(), which holds our elements, but whose own changes do not change us) through what is done with it.

    const isValueChanged = (
      value: ts.Node,
      valueDepth: number,
      changeMinDepth: number,
      keys: (string | undefined)[]
    ): boolean => {
      const access = outermostValue(value);
      const parent = access.parent;

      if (!parent) {
        return false;
      }

      // Determine the number of accesses that are made on our value (e.g. 2 for x[0].y).
      // Note: an access with a key other than the one that leads to what we are after (e.g. x.b when we are after x.a)
      //       does not lead to it, unless it is that of a method that gets called (e.g. x.at(0)).

      let nbOfAccesses = 0;

      for (let ancestor = value.parent; ancestor && ancestor !== access.parent; ancestor = ancestor.parent) {
        if (ts.isPropertyAccessExpression(ancestor) || ts.isElementAccessExpression(ancestor)) {
          const key = accessKey(ancestor);
          const expectedKey = keys[nbOfAccesses];

          if (
            key !== undefined &&
            expectedKey !== undefined &&
            key !== expectedKey &&
            !(ts.isCallExpression(ancestor.parent) && ancestor.parent.expression === ancestor)
          ) {
            return false;
          }

          ++nbOfAccesses;
        }
      }

      // Determine the depth of our access (e.g. 2 for x[0].y) and that of what it is made on (e.g. 1 for x[0] in
      // x[0].y = 1 or in x[0].push(1)), which is what an assignment or a method call may change.

      const accessDepth = valueDepth + nbOfAccesses;
      const accessKeys = keys.slice(nbOfAccesses);
      const receiverDepth = accessDepth - 1;

      if (
        receiverDepth >= changeMinDepth &&
        ((ts.isBinaryExpression(parent) &&
          parent.left === access &&
          parent.operatorToken.kind >= ts.SyntaxKind.FirstAssignment &&
          parent.operatorToken.kind <= ts.SyntaxKind.LastAssignment) ||
          ((ts.isPrefixUnaryExpression(parent) || ts.isPostfixUnaryExpression(parent)) &&
            (parent.operator === ts.SyntaxKind.PlusPlusToken || parent.operator === ts.SyntaxKind.MinusMinusToken)) ||
          ts.isDeleteExpression(parent) ||
          isForTarget(access) ||
          isDestructuringAssignmentTarget(access))
      ) {
        return true;
      }

      // Look for changes through our buffer.
      // Note: we may not be a typed array, in which case buffer is a property like any other, hence we carry on if we
      //       do not find any change.

      const accessor = withoutCasts(access as ts.Expression);

      if (
        nbOfAccesses > 0 &&
        (ts.isPropertyAccessExpression(accessor) || ts.isElementAccessExpression(accessor)) &&
        accessKey(accessor) === 'buffer' &&
        isValueChanged(access, receiverDepth - 1, Math.max(changeMinDepth, receiverDepth), [
          BUFFER_KEY,
          ...keys.slice(nbOfAccesses - 1)
        ])
      ) {
        return true;
      }

      // Consider that what is at the given depth within us is exposed, unless it is a primitive (e.g. x.length).

      const isSize =
        nbOfAccesses > 0 && ts.isPropertyAccessExpression(accessor) && ['length', 'size'].includes(accessor.name.text);
      const expose = (depth: number): void => {
        isExposed ||= !isSize && !kindAt(kind, Math.max(depth, changeMinDepth), minDepth).isPrimitive;
      };

      // Whether the parameter with the given index of the given callback is an alias that gets changed, given its depth
      // within us and the keys that, in it, lead to what we are after.

      const isParameterChanged = (
        callback: ts.Expression | undefined,
        index: number,
        depth: number,
        parameterKeys: (string | undefined)[]
      ): boolean => {
        if (callback && !ts.isArrowFunction(callback) && !ts.isFunctionExpression(callback)) {
          expose(depth); // The callback is not inline (e.g. x.forEach(f)), so we do not know what it does.

          return false;
        }

        const parameter = callback?.parameters[index];

        return (
          !!parameter &&
          !parameter.dotDotDotToken &&
          isBindingChanged(parameter.name, parameter.parent, depth, changeMinDepth, parameterKeys)
        );
      };

      // Whether the given call of the given method, with the given first argument, on something that is at the given
      // depth within us, and in which the given keys lead to what we are after, changes us, be it directly or through
      // what the method returns or gives to its callback.

      const isChangedByMethod = (
        call: ts.CallExpression,
        method: string,
        argument: ts.Expression | undefined,
        receiverDepth: number,
        receiverKeys: (string | undefined)[]
      ): boolean => {
        // Note #1: the element parameter of the callback of an iteration method (e.g. element in
        //          x.forEach((element, index, array) => ...)) is an alias of one of the elements of what the method is
        //          called on, while the parameter after the next one (e.g. array) is an alias of the latter.
        // Note #2: what an element method returns (e.g. x.find(...)) is one of the elements of what it is called on.
        // Note #3: the pairs that x.entries() returns hold our elements, while x.flat() returns the elements of our
        //          elements, or deeper ones if it is given a depth.
        // Note #4: the accumulator of x.reduce() and x.reduceRight() is first one of our elements if it has no initial
        //          value.
        // Note #5: what x.subarray() returns shares the elements of x, so changing it changes x.

        const elementIndex = ITERATION_METHODS.get(method);
        let extraDepth = method === 'entries' ? -1 : 0;

        if (method === 'flat') {
          extraDepth = !argument ? 1 : ts.isNumericLiteral(argument) ? Number(argument.text) : MAX_HOLDER_DEPTH;
        }

        if (
          elementIndex === undefined &&
          method !== 'subarray' &&
          !isChangingMethod(method, kind) &&
          !PRIMITIVE_METHODS.has(method) &&
          !ELEMENT_METHODS.has(method) &&
          !COPY_METHODS.has(method)
        ) {
          expose(receiverDepth + 1); // We do not know what the method does with our elements.
        }

        return (
          (receiverDepth >= changeMinDepth && isChangingMethod(method, kindAt(kind, receiverDepth, minDepth))) ||
          (elementIndex !== undefined &&
            (isParameterChanged(argument, elementIndex, receiverDepth + 1, receiverKeys.slice(1)) ||
              (!!argument &&
                (ts.isArrowFunction(argument) || ts.isFunctionExpression(argument)) &&
                isParameterChanged(argument, elementIndex + 2, receiverDepth, receiverKeys)))) ||
          (elementIndex === 1 &&
            call.arguments.length < 2 &&
            isParameterChanged(argument, 0, receiverDepth + 1, receiverKeys.slice(1))) ||
          (method === 'subarray' &&
            isValueChanged(call, receiverDepth, changeMinDepth, [undefined, ...receiverKeys.slice(1)])) ||
          (ELEMENT_METHODS.has(method) &&
            isValueChanged(call, receiverDepth + 1, changeMinDepth, receiverKeys.slice(1))) ||
          (COPY_METHODS.has(method) && isCopyChanged(call, receiverDepth, changeMinDepth, receiverKeys, extraDepth))
        );
      };

      if (ts.isCallExpression(parent) && parent.expression === access) {
        const callee = withoutCasts(parent.expression);
        let method =
          ts.isPropertyAccessExpression(callee) || ts.isElementAccessExpression(callee) ? accessKey(callee) : undefined;

        if (ts.isElementAccessExpression(callee) && callee.argumentExpression.getText() === 'Symbol.iterator') {
          method = 'values';
        }

        if (method === undefined) {
          expose(receiverDepth); // We do not know which method is called (e.g. x[method]()).

          return false;
        }

        return isChangedByMethod(parent, method, parent.arguments[0], receiverDepth, keys.slice(nbOfAccesses - 1));
      }

      if (ts.isCallExpression(parent) && parent.arguments[0] === access) {
        const method = borrowedMethod(parent);

        if (method) {
          return isChangedByMethod(
            parent,
            method.name,
            method.isApplied ? undefined : parent.arguments[1],
            accessDepth,
            accessKeys
          );
        }
      }

      // Check whether it is passed to a built-in function that changes it, returns it, or returns a copy of it.
      // Note: Array.from() returns the results of its callback, if it has one, rather than a copy.

      if (ts.isCallExpression(parent) || ts.isNewExpression(parent)) {
        const functionName = `${ts.isNewExpression(parent) ? 'new ' : ''}${parent.expression.getText()}`;
        const extraDepth = COPY_FUNCTIONS.get(functionName);
        const [argument, callback] = parent.arguments ?? [];

        if (argument === access && accessDepth >= changeMinDepth && CHANGING_FUNCTIONS.has(functionName)) {
          return true;
        }

        if (argument === access && (functionName === 'Object.freeze' || CHANGING_FUNCTIONS.has(functionName))) {
          return isValueChanged(parent, accessDepth, changeMinDepth, accessKeys);
        }

        if (argument === access && callback && functionName === 'Array.from') {
          return isParameterChanged(callback, 0, accessDepth + 1, accessKeys.slice(1));
        }

        if (argument === access && accessKeys[0] === BUFFER_KEY && VIEW_FUNCTIONS.test(functionName)) {
          return isValueChanged(parent, accessDepth + 1, changeMinDepth, [undefined, ...accessKeys.slice(2)]);
        }

        if (READ_ONLY_FUNCTIONS.test(functionName) || READ_ONLY_CONSTRUCTORS.test(functionName)) {
          return false;
        }

        if (extraDepth !== undefined) {
          return isCopyChanged(parent, accessDepth, changeMinDepth, accessKeys, extraDepth);
        }
      }

      // Look for changes through an alias of our access or, if it is held by an array or object literal (e.g. [x]),
      // through that literal.
      // Note: only the changes of what a literal holds (e.g. x[0] in [x[0]]) may change us.

      const aliasChange = isChangedThroughAlias(access, accessDepth, changeMinDepth, accessKeys);

      if (aliasChange !== undefined) {
        return aliasChange;
      }

      const holder = literalHolder(access);

      if (holder) {
        return holder.isSpread
          ? isCopyChanged(holder.literal, accessDepth, changeMinDepth, accessKeys, 0)
          : isValueChanged(holder.literal, accessDepth - 1, Math.max(changeMinDepth, accessDepth), [
              holder.key,
              ...accessKeys
            ]);
      }

      // Look for changes through what a call returns if it is returned by the callback of that call.

      const returningFunction = ts.isReturnStatement(parent)
        ? ts.findAncestor(parent, ts.isFunctionLike)
        : ts.isArrowFunction(parent) && parent.body === access
          ? parent
          : undefined;

      if (returningFunction) {
        const callbackChange = isChangedThroughCallback(returningFunction, accessDepth, changeMinDepth, accessKeys);

        if (callbackChange !== undefined) {
          return callbackChange;
        }
      }

      // Check whether it is exposed, i.e. passed to a function (be it as a whole or, using ..., through its elements),
      // assigned to something that we do not follow (e.g. a property), returned, or exported.

      if (ts.isSpreadElement(parent)) {
        expose(accessDepth + 1);
      } else if (
        returningFunction ||
        ((ts.isCallExpression(parent) || ts.isNewExpression(parent)) &&
          parent.arguments?.includes(access as ts.Expression)) ||
        (isReferenceAssignment(parent) && parent.right === access) ||
        (ts.isPropertyDeclaration(parent) && parent.initializer === access) ||
        ts.isYieldExpression(parent) ||
        ts.isExportSpecifier(parent) ||
        ts.isExportAssignment(parent)
      ) {
        expose(accessDepth);
      }

      return false;
    };

    const visit = (node: ts.Node): void => {
      // Note: a source file is only ever the root of our search (e.g. the other script of a Vue file), so it does not
      //       shadow us.

      if (res || (node !== scope && !ts.isSourceFile(node) && declaresName(node, name, nameIdentifier))) {
        return;
      }

      if (ts.isIdentifier(node) && node.text === name && node !== nameIdentifier && isValueReference(node)) {
        res = isValueChanged(node, 0, minDepth, path);
      }

      node.forEachChild(visit);
    };

    visit(scope);

    // Note: the template and the other script of a Vue file can only refer to what a script declares at its top level.

    if (ts.isSourceFile(scope)) {
      for (const otherScope of [sourceFile, ...otherSourceFiles]) {
        if (otherScope !== scope) {
          visit(otherScope);
        }
      }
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
    const nameIdentifier = (findDeclaration(identifier) ?? findTopLevelDeclaration(identifier.text))?.nameIdentifier;

    return nameIdentifier
      ? ts.isVariableDeclaration(nameIdentifier.parent) &&
          (ts.getCombinedNodeFlags(nameIdentifier.parent) & ts.NodeFlags.Const) !== 0
      : !!importOf(identifier.text);
  };

  // Whether the given identifier refers to an enum that is declared in our code.

  const isEnum = (identifier: ts.Identifier): boolean => {
    const declaration = findDeclaration(identifier);

    return !!declaration && ts.isEnumDeclaration(declaration.nameIdentifier.parent);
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

  // Whether the given value (see possibleValues()) is known to be an array or an object, or is what a pure function or
  // method that may return one returns.
  // Note: a regular expression literal is an object, but only its state, if it has one, is worth changing.

  const isArrayOrObject = (value: ts.Expression): boolean => {
    if (ts.isCallExpression(value)) {
      return ts.isPropertyAccessExpression(value.expression) && OTHER_PURE_METHODS.has(value.expression.name.text)
        ? !ts.isStringLiteralLike(value.expression.expression) || value.expression.name.text === 'split'
        : /^(Array\.(from|of)|JSON\.parse|Object\.\w+)$/.test(value.expression.getText());
    }

    return ts.isArrayLiteralExpression(value) || ts.isObjectLiteralExpression(value) || ts.isNewExpression(value);
  };

  // Whether the given value (see possibleValues()) is an array or object literal that is frozen, in which case only
  // what it contains can be changed.
  // Note: an object that is created using new (e.g. a map) can still be changed through its methods.

  const isFrozenLiteral = (value: ts.Expression): boolean => {
    const { parent } = outermostValue(value);

    return (
      (ts.isArrayLiteralExpression(value) || ts.isObjectLiteralExpression(value)) &&
      ts.isCallExpression(parent) &&
      parent.expression.getText() === 'Object.freeze'
    );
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

  // Whether the given variable statement is exported.

  const isExported = (statement: ts.VariableStatement): boolean =>
    !!statement.modifiers?.some((modifier: ts.ModifierLike) => modifier.kind === ts.SyntaxKind.ExportKeyword);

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

  // Whether the given expression is a primitive literal (e.g. 1, -1, 'a', or true).

  const isPrimitiveLiteral = (expression: ts.Expression): boolean =>
    ts.isNumericLiteral(expression) ||
    ts.isBigIntLiteral(expression) ||
    ts.isStringLiteralLike(expression) ||
    expression.kind === ts.SyntaxKind.TrueKeyword ||
    expression.kind === ts.SyntaxKind.FalseKeyword ||
    expression.kind === ts.SyntaxKind.NullKeyword ||
    (ts.isPrefixUnaryExpression(expression) && isPrimitiveLiteral(expression.operand)) ||
    (ts.isParenthesizedExpression(expression) && isPrimitiveLiteral(expression.expression));

  // Whether the given value of an array or object may contain an array or an object, i.e. whether one of the elements
  // or properties of an array or object literal is not a primitive literal or whether an object that is created using
  // new is not a typed array and is given something other than primitive literals, be it directly (e.g. new Array(1,
  // 2)), in an array (e.g. new Set([1, 2])), or in the entries of a map (e.g. new Map([['a', 1]])).

  const hasNestedObjects = (value: ts.Expression): boolean => {
    if (ts.isArrayLiteralExpression(value)) {
      return value.elements.some((element: ts.Expression) => !isPrimitiveLiteral(element));
    }

    if (ts.isObjectLiteralExpression(value)) {
      return value.properties.some(
        (property: ts.ObjectLiteralElementLike) =>
          !ts.isPropertyAssignment(property) || !isPrimitiveLiteral(property.initializer)
      );
    }

    if (ts.isNewExpression(value)) {
      const constructorName = value.expression.getText();
      const holdsPrimitives = (argument: ts.Expression): boolean =>
        ts.isArrayLiteralExpression(argument) && argument.elements.every(isPrimitiveLiteral);

      return (
        !/(\d|Clamped)Array$/.test(constructorName) &&
        !!value.arguments?.some(
          (argument: ts.Expression) =>
            !isPrimitiveLiteral(argument) &&
            !(constructorName.endsWith('Set') && holdsPrimitives(argument)) &&
            !(
              constructorName.endsWith('Map') &&
              ts.isArrayLiteralExpression(argument) &&
              argument.elements.every(holdsPrimitives)
            )
        )
      );
    }

    return !ts.isRegularExpressionLiteral(value);
  };

  // Check the given statements of the given scope, given the constants and the (other) variables of the outer scopes.
  // Note: we keep track of variables so that one that is named in UPPER_SNAKE_CASE (e.g. `let COUNT = 0`) is not taken
  //       for a constant.

  const checkStatements = (
    statements: readonly ts.Statement[],
    scope: ts.Node,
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
          let isDeclarationConstant =
            isConst && !!name && !!initializer && isConstantExpression(initializer, isConstantName);

          isNeutral &&=
            isDeclarationConstant ||
            bindingNames(declaration.name).every(({ text }: ts.Identifier) => UPPER_SNAKE_CASE.test(text));

          if (isDeclarationConstant && initializer) {
            const values = possibleValues(initializer);
            const kind: ValueKind = {
              isPrimitive: false,
              hasNestedObjects: values.some(hasNestedObjects),
              isStatefulRegExp: values.some((value: ts.Expression) => {
                // Note: the flags of a regular expression that is created using new are given by its second argument
                //       or, if there is none, by its first argument if it is a regular expression. So, we consider it
                //       to have a state if they are not given as a literal, since we cannot tell what they are.

                const hasStatefulFlags = (regExp: ts.RegularExpressionLiteral): boolean =>
                  /[gy]/.test(regExp.text.slice(regExp.text.lastIndexOf('/') + 1));

                if (ts.isRegularExpressionLiteral(value)) {
                  return hasStatefulFlags(value);
                }

                if (!ts.isNewExpression(value) || value.expression.getText() !== 'RegExp') {
                  return false;
                }

                const [pattern, flags] = value.arguments ?? [];

                if (flags) {
                  return !ts.isStringLiteralLike(flags) || /[gy]/.test(flags.text);
                }

                return (
                  !!pattern &&
                  !ts.isStringLiteralLike(pattern) &&
                  (!ts.isRegularExpressionLiteral(pattern) || hasStatefulFlags(pattern))
                );
              })
            };
            // Note #1: only what a frozen array or object contains can be changed, so we look for changes from there.
            // Note #2: if we cannot tell whether an array or object gets changed, then we rely on its name.

            const minDepth = values.every(isFrozenLiteral) ? 1 : 0;

            isExposed = isExported(statement);

            if (
              isChanged(declaration.name as ts.Identifier, scope, kindAt(kind, minDepth, 0), minDepth) ||
              (isExposed &&
                (kind.isStatefulRegExp || values.some(isArrayOrObject)) &&
                !UPPER_SNAKE_CASE.test(name ?? ''))
            ) {
              isDeclarationConstant = false;
              isNeutral = false;
            }
          }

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
        // Note: the scope of a declaration in a case or default clause is the block of its switch statement.

        checkStatements(
          node.statements,
          ts.isCaseClause(node) || ts.isDefaultClause(node) ? node.parent : node,
          innerConstants,
          innerVariables
        );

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

  checkStatements(sourceFile.statements, sourceFile, new Set(), new Set());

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
      const templateCode = descriptor.template?.ast
        ? vueTemplateCode(descriptor.template.ast as unknown as VueTemplateNode)
        : '';
      const scripts = [descriptor.script, descriptor.scriptSetup].filter((script) => !!script);

      for (const script of scripts) {
        checkConstantsAndVariables(file, script.content, script.loc.start.line - 1, [
          ...scripts.filter((otherScript) => otherScript !== script).map(({ content }) => content),
          templateCode
        ]);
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
