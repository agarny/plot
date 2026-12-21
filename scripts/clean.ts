#!/usr/bin/env bun

import fs from 'node:fs';

for (const path of ['benchmark-results', 'coverage', 'demo/dist', 'dist', 'node_modules', 'screenshots']) {
  if (fs.existsSync(path)) {
    fs.rmSync(path, { recursive: true, force: true });
  }
}
