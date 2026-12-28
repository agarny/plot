# Rules

- Never assume anything: if not sure, check (e.g. in the code, CI workflows, or Git history) before stating or relying on it.
- Never make one huge change: start with a list of steps, each small enough for someone to review and commit, then do one step at a time, stopping after each one so that they can do so.
- Never commit or push anything. Instead, at the end of each step, provide a short commit message in a code block, based on what is actually uncommitted (check `git status` and `git diff`). It is one sentence, prefixed with the area (e.g. `Plot: ...`, `Demo: ...`, `Benchmark: ...`, `Tests: ...`, `README: ...`, `CI: ...`). If what is uncommitted covers several steps, say which files go with which message.
- Never edit generated files (`dist`, `demo/dist`, `coverage`, `benchmark-results`, and `node_modules`), nor `bun.lock` by hand (use `bun install` or `bun dependencies:update`).
- Only change the version (`package.json`, i.e. `X.YYYYMMDD.Z`) with `bun version:new`, never by hand.

# Building and testing

[Bun](https://bun.sh/) is required. To install the dependencies, and then to build and test the library and the demo app:

```sh
bun install && bun run build && bun build:demo && bun test --coverage
```

Note: use `bun run build`, not `bun build`, since the latter would run Bun's own build runner.

To run only some tests:

```sh
# A test file, optionally filtered (-t matches part of a test name, as a regular expression).
bun test src/common/rangeUtils.test.ts
bun test src/common/rangeUtils.test.ts -t "scaledRange"
```

To try a change in a browser, run the demo app (`bun dev`, see `demo/`), which uses our component from its sources. It may already be running, so check first. Never stop a server that you did not start, never run `bun clean` while one is running (it removes `node_modules`), and stop yours once done with it.

# Screenshots

Whenever a change affects how a plot is rendered, take screenshots of it before and after the change, without waiting to be asked. Likewise, whenever asked for screenshots (e.g. of before and after a change):

- Take them by driving the installed Google Chrome (`/Applications/Google Chrome.app/Contents/MacOS/Google Chrome`) headless using `puppeteer-core` (a dev dependency), against the demo app or a small page made for the purpose.
- Save them in `screenshots/<name>/` (e.g. `screenshots/finding1/before.png` and `screenshots/finding1/after.png`), together with whatever was used to take them. `screenshots/` is only there to check things: it is ignored by Git (see `.gitignore`), so it is never committed, and `bun clean` removes it, so never keep anything in it that must last.
- Give them as links using plain absolute paths (e.g. `/Users/.../screenshots/finding1/before.png`), and never open them.

# Before calling something done

1. Review the changes: the code must be rock solid, the comments must be accurate, and there must be no regressions.
2. Format and lint the code:

   ```sh
   bun format && bun lint
   ```

3. Run the same checks as CI (see `.github/workflows/ci.yml`), all of which must pass without any warning:

   ```sh
   bun format:check && bun conventions:check && bun lint:check && bun typecheck && bun test --coverage && bun run build && bun build:demo
   ```

   The code coverage must be 100% (for both lines and functions, see `bunfig.toml`).

4. If something could not be checked (e.g. in Safari or on a touch device), say so.

# Code reviews

These rules apply to any code review, including `/code-review`. Only report a finding if it meets both of these criteria:

1. It has a good chance of happening to real users, i.e. through normal use of our component. Being able to reproduce it is not enough, so leave out anything that needs contrived or unusual input, or the API to be misused (e.g. passing a prop of the wrong type).
2. It is critical (i.e. a crash, a hang, a security issue, or data that is plotted wrongly without any error) and/or a regression (i.e. something that works in `main`, but not anymore). To call something a regression, check how `main` behaves.

Number the findings, so that they can be referred to (e.g. "address finding 1"). For each of them, say how likely it is and whether it is critical and/or a regression. If nothing meets both criteria, say so rather than report lesser findings.

# API changes

When adding to or changing the API of our component (i.e. the props, events, methods, and types of `src/widgets/PlotWidget.vue`):

- Export any new public type from `index.ts`.
- Document the change in `README.md` (e.g. in its **Props**, **Events**, **Methods**, or **Types** section).
- Update the demo app (`demo/`) if it helps to try the change.
- Add or update the tests (see below).

# Tests

- Our logic lives, as much as possible, in `src/common/`, where each `foo.ts` file that has some logic (i.e. not only data, like `icons.ts`) has its tests in `foo.test.ts`, next to it. Helpers shared by several test files go in `test.utils.ts`.
- Tests use `bun:test` and run against the DOM as implemented by happy-dom (see `test.setup.ts`).

# Code conventions

`bun conventions:check` checks some of these conventions (see `scripts/conventions.check.ts`): trailing spaces and final newlines, no comma after "e.g." or "i.e.", the labelling and alignment of notes, the empty line between a comment and the code to which it applies, and the rules for constants and variables (but it relies on the name of an array or object, i.e. it doesn't report one that is never changed and yet isn't in UPPER_SNAKE_CASE). The others (e.g. British English and filling comments to 120 columns) need checking by hand.

## General

- Use British English (spelling and punctuation, e.g. no comma after "i.e." or "e.g.") in identifiers and text. Names imposed by, or made to match, external tools and libraries (e.g. `backgroundColor` in the DOM or `organizeImports` in Biome) keep their American spelling. So do `color` and the names built on it (e.g. `lineColor` and `cssColor`), which are made to match CSS.
- Use the Oxford comma (e.g. "Windows, Linux, and macOS").
- Text-based files (anywhere in the codebase) have no trailing spaces and end with a newline.
- Always use curly brackets with control statements (e.g. `if` and `for`), with the body on its own line.
- Use `++i` and `--i` rather than `i++` and `i--`, unless the previous value is needed.
- Biome formats the code with a line width of 120 (see `biome.json`), and Stylelint lints the CSS (see `stylelint.config.mjs`).

## Constants and variables

- A constant is a variable initialised only from literals, enum values, other constants, and pure operations on them, including an array or object that is created from them and never changed (e.g. `[1, 2]`, `{ x: 1 }`, or `new Set([1, 2])`). Its name is in UPPER_SNAKE_CASE.
- A group is a run of consecutive declarations in the same block, separated only by empty lines or comments attached to a declaration. Any other code ends a group.
- Within a group, declare constants first, then leave an empty line, then declare the other variables. Never move a declaration out of its group, and leave a constant where it is if it depends on a variable of its group.
- Leave an empty line between declarations and the code that follows them. A function (e.g. `const f = () => {}`) ends a group, but it is still a declaration, so it does not need an empty line before it.
- In a Vue component, props and emits (i.e. `defineProps()` and `defineEmits()`) are defined first, before any constant, and are not part of a group.

## Comments

- Fill comments to as close to 120 columns as possible.
- Leave an empty line between a comment and the code to which it applies. This does not apply to a comment at the end of a line of code.
- Use `Note:` for a single note, and `Note #1:`, `Note #2:`, etc. when there is more than one. Align continuation lines under the text that follows the label.
- Do not reflow preformatted comments, such as tables or equation layouts.
