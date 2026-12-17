// Offline checks on the exported workflows. No network, no n8n, no dependencies: node --test
// Runs the real Code-node source from the JSON files against fake leads, with small stand-ins for n8n's $() helpers.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const dir = new URL('../workflows/', import.meta.url);
const files = readdirSync(dir, { recursive: true }).map(String).filter(f => f.endsWith('.json'));
const load = f => JSON.parse(readFileSync(new URL(f, dir), 'utf8'));
const qualifier = load('lead-qualifier.json');
const code = name => qualifier.nodes.find(n => n.name === name).parameters.jsCode;

// data: { nodeName: json } for every node that has "run" so far.
function run(name, data, { input = {}, runIndex = 0 } = {}) {
  const $ = n => ({
    isExecuted: n in data,
    first: () => ({ json: data[n] }),
    last: () => ({ json: data[n] }),
    all: () => [{ json: data[n] }],
  });
  return new Function('$', '$input', '$execution', '$runIndex', code(name))($, { first: () => ({ json: input }) }, { id: 'test-run' }, runIndex)[0].json;
}

const GOOD = {
  fit_score: 90, tier: 'A', trade: 'plumbing', tech_count_estimate: '25-49', reasons: ['Strong fit'], risks: [],
  confidence: 'high', injection_suspected: false, summary: 'One. Two.', draft_reply: 'Thanks for reaching out.',
};
const form = extra => ({ first_name: 'Dale', last_name: 'Test', email: 'dale@acme.example.com', company: 'Acme', website: 'https://www.acme.example.com/contact', tech_count: '25-49', consent: 'granted', ...extra });

// Form in, routing decision out. ai: the model's reply, or null for a reply that isn't JSON.
function route(body, ai, contact = {}) {
  const data = { 'Lead form': { body } };
  data['Normalize lead'] = run('Normalize lead', data, { input: { body } });
  data['Build AI request'] = run('Build AI request', data, { input: { data: '' } });
  data['AI score'] = { choices: [{ message: { content: ai ? JSON.stringify({ ...GOOD, ...ai }) : 'not json' } }], usage: { total_tokens: 10, cost: 0.0001 } };
  data['Check AI output'] = run('Check AI output', data, { input: data['AI score'], runIndex: ai ? 0 : 1 });
  data['Read contact'] = { id: '1', properties: {}, ...contact };
  return run('Route lead', data);
}

test('website domain wins over email domain; free email with no website has no company', () => {
  assert.equal(run('Normalize lead', {}, { input: { body: form() } }).company_domain, 'acme.example.com');
  assert.equal(run('Normalize lead', {}, { input: { body: form({ email: 'test@' + 'gmail.com', website: '' }) } }).company_domain, '');
});

test('honeypot and missing company are flagged', () => {
  assert.equal(run('Normalize lead', {}, { input: { body: form({ hp: 'bot' }) } }).honeypot, true);
  assert.equal(run('Normalize lead', {}, { input: { body: form({ company: '' }) } }).missing_required, true);
});

test('a new Google click replaces the whole set; no click leaves stored values alone', () => {
  const p = run('Normalize lead', {}, { input: { body: form({ wbraid: 'W1' }) } }).contact_properties;
  assert.deepEqual([p.ad_gclid, p.ad_gbraid, p.ad_wbraid], ['', '', 'W1']);
  assert.equal('ad_gclid' in run('Normalize lead', {}, { input: { body: form() } }).contact_properties, false);
});

test('bad AI output: first failure retries, second falls back to a rules-only Review score', () => {
  const data = { 'Lead form': { body: form() } };
  data['Normalize lead'] = run('Normalize lead', data, { input: { body: form() } });
  data['Build AI request'] = run('Build AI request', data);
  const reply = o => ({ choices: [{ message: { content: JSON.stringify(o) } }] });
  data['AI score'] = reply({ ...GOOD, tier: 'Z' });
  assert.equal(run('Check AI output', data, { input: data['AI score'] }).status, 'retry');
  const second = run('Check AI output', data, { input: data['AI score'], runIndex: 1 });
  assert.equal(second.status, 'fallback');
  assert.equal(second.hubspot_ai.ai_tier, 'Review');
  assert.equal(run('Check AI output', data, { input: reply(GOOD) }).status, 'valid');
});

const cases = [
  ['Tier A, 25+ technicians', form(), {}, {}, { route: 'mid_market', create_deal: true, create_task: true, send_alert: true, send_qualified: true }],
  ['Tier B, under 25 technicians', form({ tech_count: '5-9' }), { tier: 'B' }, {}, { route: 'smb', create_deal: true, create_task: false, send_alert: true, send_qualified: true }],
  ['Tier C', form({ tech_count: '2-4' }), { tier: 'C' }, {}, { route: 'nurture', create_deal: false, send_alert: false, send_qualified: false }],
  ['Tier X', form(), { tier: 'X' }, {}, { route: 'disqualified', create_deal: false, send_alert: false, send_qualified: false }],
  ['injection suspected', form(), { injection_suspected: true }, {}, { route: 'review', create_deal: false, send_alert: true, send_qualified: false }],
  ['low confidence', form(), { confidence: 'low' }, {}, { route: 'review', create_deal: true, send_alert: true, send_qualified: false }],
  ['AI failed', form(), null, {}, { route: 'review', create_deal: true, send_alert: true, send_qualified: false }],
  ['existing owner and deal kept', form(), {}, { properties: { hubspot_owner_id: '42', ql_sent_at: 'x' }, associations: { deals: { results: [{ id: '9' }] } } }, { owner_id: '42', create_deal: false, send_qualified: false }],
];
for (const [name, body, ai, contact, want] of cases) {
  test(`routing: ${name}`, () => {
    const got = route(body, ai, contact);
    for (const [k, v] of Object.entries(want)) assert.equal(got[k], v, k);
  });
}

test('AI and form text is HTML-escaped in the HubSpot note', () => {
  const html = route(form(), { summary: '<script>x</script>' }).note_properties.hs_note_body;
  assert.ok(html.includes('&lt;script&gt;') && !html.includes('<script>'));
});

test('every Google send forces validateOnly, and no workflow carries instance data', () => {
  for (const f of files) {
    const w = load(f);
    assert.deepEqual(Object.keys(w), ['name', 'nodes', 'connections', 'settings'], f);
    for (const n of w.nodes) {
      assert.equal(n.webhookId, undefined);
      for (const c of Object.values(n.credentials ?? {})) assert.match(c.id, /^YOUR-/);
      if (String(n.parameters.url).includes('datamanager.googleapis.com')) assert.match(n.parameters.jsonBody, /validateOnly: true/);
    }
  }
});

test('every Code node and expression is valid JavaScript', () => {
  const walk = (o, f) => {
    if (typeof o === 'string' && o.startsWith('={{') && o.endsWith('}}')) new Function(`return (${o.slice(3, -2)})`);
    else if (o && typeof o === 'object') for (const [k, v] of Object.entries(o)) k === 'jsCode' ? new Function(v) : walk(v, f);
  };
  for (const f of files) walk(load(f).nodes, f);
});
