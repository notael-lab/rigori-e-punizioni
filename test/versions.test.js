import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { stamped } from '../tools/stamp.mjs';

test('versioni: index.html è aggiornato (npm run stamp)', () => {
  assert.equal(readFileSync(new URL('../index.html', import.meta.url), 'utf8'), stamped());
});
