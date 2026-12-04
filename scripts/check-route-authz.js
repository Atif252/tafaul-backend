#!/usr/bin/env node
/**
 * Every route either declares who may call it or says why nobody needs to be
 * signed in:
 *
 *   @UseGuards(JwtAuthGuard, RolesGuard) + @Roles(...)   (on the route or its class)
 *   // authz: public - <reason>                          (directly above the route)
 *
 * Both guards fail open when their decorator is missing (no @Roles lets any
 * signed-in user through), so a forgotten decorator is a hole, not a compile
 * error. This check makes it one. Run by `yarn lint`.
 */
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', 'src');
const ROUTE = /^\s*@(Get|Post|Put|Patch|Delete)\(/;

function controllers(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return controllers(full);
    return entry.name.endsWith('.controller.ts') ? [full] : [];
  });
}

/** The decorators and comments directly above line `i` (a route or a class). */
function blockAbove(lines, i) {
  const block = [];
  for (let j = i; j >= 0; j--) {
    const t = lines[j].trim();
    if (j < i) {
      if (t === '}' || /^(export\s+class|constructor)\b/.test(t)) break;
      if (/\)\s*\{$/.test(t) && !t.startsWith('@')) break;
      if (/^import\b/.test(t)) break;
    }
    block.unshift(lines[j]);
  }
  return block.join('\n');
}

const guarded = (text) =>
  /@UseGuards\([^)]*JwtAuthGuard[^)]*RolesGuard[^)]*\)/s.test(text) ||
  /@UseGuards\([^)]*RolesGuard[^)]*JwtAuthGuard[^)]*\)/s.test(text);
const hasRoles = (text) => /@Roles\(/.test(text);
const isPublic = (text) => /\/\/\s*authz:\s*public\s*-\s*\S/.test(text);

const problems = [];
for (const file of controllers(ROOT)) {
  const lines = fs.readFileSync(file, 'utf8').split('\n');
  let classBlock = '';
  lines.forEach((line, i) => {
    if (/^\s*export\s+class\b/.test(line)) classBlock = blockAbove(lines, i);
    if (!ROUTE.test(line)) return;
    const routeBlock = blockAbove(lines, i);
    // Also look below the route decorator, up to the method signature.
    let k = i + 1;
    let below = '';
    while (k < lines.length && !/\)\s*\{$/.test(lines[k].trim())) {
      below += lines[k] + '\n';
      k++;
    }
    const text = routeBlock + '\n' + below;
    if (isPublic(text)) return;
    const ok =
      (guarded(text) || guarded(classBlock)) &&
      (hasRoles(text) || hasRoles(classBlock));
    if (!ok) {
      problems.push(
        `${path.relative(process.cwd(), file)}:${i + 1} ${line.trim()} has neither @UseGuards(JwtAuthGuard, RolesGuard) + @Roles nor "// authz: public - <reason>"`,
      );
    }
  });
}

if (problems.length) {
  console.error(`Route authorization check failed:\n  ${problems.join('\n  ')}`);
  process.exit(1);
}
console.log('Route authorization check passed.');
