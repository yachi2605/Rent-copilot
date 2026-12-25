const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

function loadRecentResults(initial = {}) {
  const entries = new Map(Object.entries(initial));
  const localStorage = {
    getItem: (key) => entries.get(key) ?? null,
    setItem: (key, value) => entries.set(key, value),
    removeItem: (key) => entries.delete(key),
  };
  const source = fs.readFileSync(path.join(__dirname, '../lib/recent-results.ts'), 'utf8');
  const javascript = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText;
  const module = { exports: {} };
  vm.runInNewContext(javascript, { module, exports: module.exports, localStorage, window: {}, Date, Math });
  return { api: module.exports, entries };
}

test('new browser lease history stores metadata without extracted text or clause excerpts', () => {
  const { api, entries } = loadRecentResults();
  const privateText = 'FICTIONAL PRIVATE LEASE BODY 4739';
  api.saveRecentLease('fiction.pdf', {
    summary: 'Brief summary',
    tenant_friendly_score: 5,
    red_flags: [{ text: privateText }],
    extracted_text: privateText,
  });
  const stored = entries.get('rp_recent_leases_v2');
  assert.ok(stored);
  assert.equal(stored.includes(privateText), false);
  assert.equal(stored.includes('extracted_text'), false);
  assert.equal(stored.includes('red_flags'), false);
  assert.equal(entries.has('rp_recent_leases'), false);
});

test('legacy browser entries remain untouched but raw text is not returned to the UI', () => {
  const privateText = 'FICTIONAL LEGACY PRIVATE TEXT 6281';
  const legacy = JSON.stringify([{
    id: 'old', file_name: 'old.pdf', score: 5, score_label: 'Mixed',
    flag_count: 1, summary: 'Old summary', saved_at: Date.now(),
    result: { extracted_text: privateText },
  }]);
  const { api, entries } = loadRecentResults({ rp_recent_leases: legacy });
  const results = api.getRecentLeases();
  assert.equal(results.length, 1);
  assert.equal(JSON.stringify(results).includes(privateText), false);
  assert.equal(entries.get('rp_recent_leases'), legacy);
});
