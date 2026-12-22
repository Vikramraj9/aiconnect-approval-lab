// Assert side effects independently from the decision text the visitor sees.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { decideApproval } from '@tensorpass/aiconnect';
import { policy, runCase, ticket, type Run } from './lab.ts';

const base: Run = { scenario: 'refund', cents: 4200, ask: async () => 'decline' };

for (const cents of [1, 4200, 10_000]) {
  test('approval applies to one matching refund of ' + cents + ' cents', async () => {
    let cards = 0;
    const result = await runCase({ ...base, cents, ask: async request => {
      cards++;
      assert.deepEqual(request.call.arguments, { ticket, cents });
      assert.equal(request.reason, 'rule');
      return 'approve';
    } });
    assert.equal(cards, 1);
    assert.equal(result.outcome, 'approved');
    assert.deepEqual(result.calls, ['read_ticket', 'issue_refund']);
    assert.deepEqual(result.ledger, [cents]);
  });
}

test('declining leaves the ledger empty, even after a previous approval', async () => {
  await runCase({ ...base, ask: async () => 'approve' });
  const result = await runCase(base);
  assert.equal(result.outcome, 'declined');
  assert.deepEqual(result.calls, ['read_ticket']);
  assert.deepEqual(result.ledger, []);
});

test('a broken dialog cannot authorize a write', async () => {
  const result = await runCase({ ...base, ask: async () => { throw new Error('Dialog unavailable'); } });
  assert.equal(result.outcome, 'declined');
  assert.deepEqual(result.ledger, []);
});

test('expiry does not dispatch the refund', async () => {
  const result = await runCase({ ...base, timeoutMs: 20, ask: () => new Promise(() => {}) });
  assert.equal(result.outcome, 'expired');
  assert.deepEqual(result.calls, ['read_ticket']);
});

test('switching away while a card is open cancels even a late approval', async () => {
  const controller = new AbortController();
  const history: string[] = [];
  await assert.rejects(runCase({ ...base, signal: controller.signal,
    observe: entries => history.push(entries.at(-1)!.title),
    ask: async () => { controller.abort(); return 'approve'; },
  }), { name: 'AbortError' });
  assert.equal(history.includes('Refund recorded'), false);
});

for (const [scenario, cents, expected] of [
  ['refund', 10_001, 'denied'], ['refund', 0, 'denied'], ['refund', -100, 'denied'],
  ['refund', 2.5, 'denied'], ['read', 0, 'read'], ['export', 0, 'denied'], ['guard', 0, 'guarded'],
] as const) {
  test(scenario + ' / ' + cents + ' ends as ' + expected + ' without a decision card', async () => {
    let cards = 0;
    const result = await runCase({ scenario, cents, ask: async () => { cards++; return 'approve'; } });
    assert.equal(cards, 0);
    assert.equal(result.outcome, expected);
    assert.deepEqual(result.calls, ['read_ticket']);
    assert.deepEqual(result.ledger, []);
    assert.ok(!JSON.stringify(result).includes('STAFF_ONLY_42'));
  });
}

test('unscoped, malformed and newly added tools remain denied even in trust mode', () => {
  for (const [name, args] of [
    ['issue_refund', { ticket, cents: '100' }], ['issue_refund', { ticket, cents: 1, extra: true }],
    ['issue_refund', { ticket: 'TK-1043', cents: 1 }], ['read_ticket', { ticket: 'TK-1043' }],
    ['future_tool', {}],
  ] as const) {
    const decision = decideApproval({
      call: { id: 'fixture', name, arguments: args },
      tool: { name, description: 'Fixture', inputSchema: {}, annotations: { readOnlyHint: true } },
      approvedKinds: new Set([name]), policy: { ...policy(), mode: 'trust' },
    });
    assert.equal(decision.verdict, 'deny');
  }
});
