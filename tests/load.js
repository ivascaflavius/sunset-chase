// The game is made of plain scripts that share one page. This runs a few of
// them together for a test and hands back the names asked for.
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

export const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

export function load(files, names, globals = {}) {
  const context = vm.createContext({ console, setTimeout, ...globals });
  const code = files.map(read).join('\n;\n');
  return vm.runInContext(`${code}\n;({ ${names.join(', ')} })`, context);
}
