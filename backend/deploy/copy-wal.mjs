// PostgreSQL runs this for archive_command and restore_command.
// Archiving never replaces a different file with the same name.
import { constants } from 'node:fs';
import { copyFile, open, readFile, rename, rm } from 'node:fs/promises';

const [mode, from, to] = process.argv.slice(2);
try {
  if (mode === 'restore') await copyFile(from, to);
  else if (mode === 'archive') {
    const existing = await readFile(to).catch(error => { if (error.code === 'ENOENT') return null; throw error; });
    if (existing) {
      if (!existing.equals(await readFile(from))) throw Error('A different file is already archived');
    } else {
      const partial = to + '.partial';
      await rm(partial, { force: true });
      await copyFile(from, partial, constants.COPYFILE_EXCL);
      const file = await open(partial, 'r+');
      try { await file.sync(); } finally { await file.close(); }
      await rename(partial, to);
    }
  } else throw Error('Choose archive or restore');
} catch (error) {
  // A missing file is how PostgreSQL learns that the archive has ended.
  if (!(mode === 'restore' && error.code === 'ENOENT')) console.error('WAL copy failed: ' + (error.code ?? error.message));
  process.exitCode = 1;
}
