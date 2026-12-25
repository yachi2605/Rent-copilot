const assert = require('node:assert/strict');
const { test } = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const ts = require('typescript');
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');

const root = path.join(__dirname, '..');
function loadComponent(relativePath) {
  const filename = path.join(root, relativePath);
  const source = fs.readFileSync(filename, 'utf8');
  const javascript = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2020 },
  }).outputText;
  const loaded = new Module(filename, module);
  loaded.filename = filename;
  loaded.paths = Module._nodeModulePaths(path.dirname(filename));
  loaded.require = (name) => {
    if (name === '@/lib/api') return { negotiateClause: () => { throw Error('No external calls in render tests'); } };
    if (name.startsWith('@/')) {
      const stem = name.slice(2);
      return loadComponent(fs.existsSync(path.join(root, `${stem}.tsx`)) ? `${stem}.tsx` : `${stem}.ts`);
    }
    return module.require(name);
  };
  loaded._compile(javascript, filename);
  return loaded.exports;
}

const StatusPanel = loadComponent('components/ui/status-panel.tsx').StatusPanel;
const LeaseResultCard = loadComponent('components/LeaseResultCard.tsx').default;
const ScamScoreCard = loadComponent('components/ScamScoreCard.tsx').default;

test('loading and error feedback expose readable status semantics', () => {
  const loading = renderToStaticMarkup(React.createElement(StatusPanel, { title: 'Reviewing your lease' }, 'Checking pages…'));
  const error = renderToStaticMarkup(React.createElement(StatusPanel, { title: 'Review could not finish', tone: 'error' }, 'Try again'));
  assert.match(loading, /role="status"/);
  assert.match(loading, /Checking pages/);
  assert.match(error, /role="alert"/);
  assert.match(error, /Try again/);
});

test('empty assessment and fictional listing distinguish signals from verification', () => {
  const empty = renderToStaticMarkup(React.createElement(StatusPanel, { title: 'No listing checks yet' }, 'Check your first listing.'));
  const result = renderToStaticMarkup(React.createElement(ScamScoreCard, { result: {
    scam_score: 42, verdict: 'suspicious', red_flags: [], hidden_fees: [], tips: ['Ask for an in-person viewing.'],
  } }));
  assert.match(empty, /No listing checks yet/);
  assert.match(result, /AI assessment/);
  assert.match(result, /has not verified the listing/);
  assert.match(result, /No red flags were identified/);
});

test('fictional lease result makes partial document coverage prominent', () => {
  const result = renderToStaticMarkup(React.createElement(LeaseResultCard, { result: {
    summary: 'A fictional sample lease with review needed.',
    tenant_friendly_score: 5,
    total_pages: 8,
    processed_pages: [1, 2, 3, 8],
    red_flags: [{ clause: 'Sample fee', text: 'A made-up fee of $10.', risk_level: 'medium', explanation: 'Ask what triggers the fee.' }],
    negotiation_tips: ['Ask for a written fee schedule.'],
  } }));
  assert.match(result, /Document coverage/);
  assert.match(result, /Reviewed pages 1, 2, 3, 8 of 8/);
  assert.match(result, /partial assessment/);
  assert.match(result, /AI assessment/);
  assert.match(result, /Partial review/);
  assert.match(result, /data-tone="amber"/);
});

test('fictional low-signal listing is not shown as verified or approved', () => {
  const result = renderToStaticMarkup(React.createElement(ScamScoreCard, { result: {
    scam_score: 8, verdict: 'likely_legit', red_flags: [], hidden_fees: [], tips: [],
  } }));
  assert.match(result, /data-tone="neutral"/);
  assert.match(result, /has not verified the listing/);
});

test('saved lease result without coverage does not show a favorable risk badge', () => {
  const result = renderToStaticMarkup(React.createElement(LeaseResultCard, { result: {
    summary: 'Fictional older review.', tenant_friendly_score: 9, red_flags: [], negotiation_tips: [],
  } }));
  assert.match(result, /Coverage unknown/);
  assert.match(result, /data-tone="neutral"/);
});
