#!/usr/bin/env bun

import fs from 'node:fs';

// Remove what we generate (i.e. our build outputs, dependencies, benchmark results, and screenshots), as well as any
// .DS_Store file.
// Note: we name what we remove rather than remove everything that Git ignores (using git clean -X), since the latter
//       would also remove personal files (e.g. .vscode/settings.json or anything ignored through the user's global
//       core.excludesFile), and would require a Git working tree.

for (const path of ['benchmark-results', 'coverage', 'demo/dist', 'dist', 'node_modules', 'screenshots']) {
  fs.rmSync(path, { recursive: true, force: true });
}

for (const path of new Bun.Glob('**/.DS_Store').scanSync({ dot: true, onlyFiles: true })) {
  fs.rmSync(path, { force: true });
}
