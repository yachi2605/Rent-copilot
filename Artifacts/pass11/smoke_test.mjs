// Dependency-free Chrome DevTools smoke check for this local static demo.
import { spawn } from 'node:child_process';
import assert from 'node:assert/strict';

const chrome = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const port = 9227;
const processChrome = spawn(chrome, [
  '--headless', '--disable-gpu', '--no-first-run',
  '--user-data-dir=/tmp/rentpilot-pass11-cdp',
  `--remote-debugging-port=${port}`, 'about:blank',
], { stdio: 'ignore' });
const base = `http://127.0.0.1:${port}`;
const waitForChrome = async () => {
  for (let i = 0; i < 40; i += 1) {
    try { return await (await fetch(`${base}/json/version`)).json(); } catch { await new Promise(resolve => setTimeout(resolve, 150)); }
  }
  throw new Error('Chrome debugging endpoint did not start');
};

try {
  await waitForChrome();
  const page = await (await fetch(`${base}/json/new?http://localhost:8765/`, { method: 'PUT' })).json();
  const socket = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { socket.addEventListener('open', resolve, { once: true }); socket.addEventListener('error', reject, { once: true }); });
  let id = 0;
  const pending = new Map();
  socket.addEventListener('message', event => {
    const message = JSON.parse(event.data);
    if (!message.id || !pending.has(message.id)) return;
    const { resolve, reject } = pending.get(message.id);
    pending.delete(message.id);
    message.error ? reject(new Error(message.error.message)) : resolve(message.result);
  });
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const requestId = ++id;
    pending.set(requestId, { resolve, reject });
    socket.send(JSON.stringify({ id: requestId, method, params }));
  });
  const evaluate = async expression => {
    const result = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.text);
    return result.result.value;
  };
  await send('Page.enable');
  await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await new Promise(resolve => setTimeout(resolve, 400));
  assert.equal(await evaluate('document.querySelectorAll(".source-card").length'), 3);
  assert.equal(await evaluate('document.querySelectorAll(".status-confirmed_agreement").length'), 4);
  assert.equal(await evaluate('document.querySelector(".total-line strong").textContent'), '$2,435.00');
  assert.equal(await evaluate('document.querySelectorAll(".quote-card").length'), 3);
  await evaluate('document.querySelectorAll(".scenario-button")[1].click()');
  assert.equal(await evaluate('document.querySelectorAll(".status-discrepancy").length'), 2);
  assert.equal(await evaluate('document.querySelectorAll(".status-unknown").length'), 2);
  assert.equal(await evaluate('document.querySelector(".total-line strong").textContent'), 'Not available');
  assert.equal(await evaluate('document.body.innerText.includes("$200")'), false);
  assert.equal(await evaluate('document.body.innerText.includes("likely_scam")'), false);
  await evaluate('document.querySelectorAll(".comparison-row")[3].click()');
  assert.equal(await evaluate('document.querySelectorAll(".evidence-mark").length'), 2);
  assert.equal(await evaluate('document.activeElement.classList.contains("comparison-row")'), true);
  assert.equal(await evaluate('document.querySelectorAll(".quote-card").length'), 2);
  for (const [name, width, height, mobile] of [['desktop', 1440, 900, false], ['mobile', 390, 844, true]]) {
    await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile });
    await new Promise(resolve => setTimeout(resolve, 200));
    const metrics = await evaluate('({innerWidth, scrollWidth:document.documentElement.scrollWidth, contentHeight:document.documentElement.scrollHeight})');
    assert.ok(metrics.scrollWidth <= metrics.innerWidth, `${name} has horizontal overflow: ${JSON.stringify(metrics)}`);
    console.log(`${name}: ${width}px, ${metrics.contentHeight}px tall, no horizontal overflow`);
  }
  socket.close();
  console.log('Pass 11 smoke checks passed');
} finally {
  processChrome.kill();
}
