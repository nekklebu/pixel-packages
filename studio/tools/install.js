/* =============================================================
   install.js — drop the shared studio into a host project.

     node packages/studio/tools/install.js --into ../typing-buddy/studio

   Copies the shell, the editor, the creature document model and creature mode
   into <host>/vendor/, and leaves everything else alone. The host keeps its
   own art modules and adds its own modes; this only supplies the parts both
   projects share.

   A copy rather than a symlink or a relative <script src="../../..">: the two
   projects are sibling directories today and may not always be, and a studio
   that breaks when a folder moves is worse than one you re-run a command for.
   Re-run it after changing the package.
   ============================================================= */
const fs = require('fs');
const path = require('path');

const SHARED = ['editor.js', 'doc-creature.js', 'studio.js', 'mode-creature.js', 'shell.html'];

const i = process.argv.indexOf('--into');
if (i < 0) {
  console.error('usage: node install.js --into <host studio dir>');
  process.exit(1);
}
const SRC = path.resolve(__dirname, '../src');
const DEST = path.resolve(process.cwd(), process.argv[i + 1], 'vendor');

fs.mkdirSync(DEST, { recursive: true });

const stamp = '/* Copied from @pixelfriend/studio by tools/install.js — do not edit here.\n'
  + '   Edit the package and re-run the install. */\n';

for (const f of SHARED) {
  const body = fs.readFileSync(path.join(SRC, f), 'utf8');
  const out = f.endsWith('.js') ? stamp + body : body;
  fs.writeFileSync(path.join(DEST, f), out);
  console.log('  ' + f + '  ' + (out.length / 1024).toFixed(1) + 'KB');
}
console.log('installed ' + SHARED.length + ' files into ' + DEST);
console.log('\nLoad them after your art modules:');
console.log(SHARED.filter((f) => f.endsWith('.js'))
  .map((f) => `  <script src="vendor/${f}"></script>`).join('\n'));
console.log('  <script>TB.Studio.boot(\'creature\');</script>');
