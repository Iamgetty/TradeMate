import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const config = JSON.parse(await readFile(new URL('../wrangler.jsonc', import.meta.url), 'utf8'));

test('Cloudflare manifest binds the SQLite Durable Object class used by the Worker', () => {
  assert.equal(config.name, 'metadusk-abuse-control');
  assert.equal(config.main, 'src/cloudflare-abuse-control-worker.ts');
  assert.equal(config.workers_dev, true);
  assert.equal(config.preview_urls, false);
  assert.equal(config.observability?.enabled, false);

  const bindings = config.durable_objects?.bindings ?? [];
  assert.deepEqual(bindings, [{
    name: 'ABUSE_CONTROL',
    class_name: 'MetaduskAbuseControlDurableObject',
  }]);
  assert.deepEqual(config.migrations, [{
    tag: 'v1',
    new_sqlite_classes: ['MetaduskAbuseControlDurableObject'],
  }]);
  assert.equal(config.exports, undefined);
  assert.equal(config.vars, undefined);
  assert.equal(config.routes, undefined);
  assert.equal(config.account_id, undefined);
});
