// A new controller owns each run. An old dialog must never settle the next ticket.
import { limit, money, prompt, runCase, ticket, type Choice, type Entry, type Outcome, type Scenario } from './lab.ts';

const byId = (id: string) => document.getElementById(id)!;
const actions = byId('actions');
const amount = byId('dollars') as HTMLSelectElement;
const download = byId('download') as HTMLButtonElement;
const tabs = document.querySelectorAll<HTMLButtonElement>('[data-case]');
const labels = {
  refund: ['issue_refund', 'Write access'], read: ['read_ticket', 'Read only'],
  export: ['export_queue', 'Bulk access'], guard: ['denyPatterns', 'Answer check'],
} as const;
let scenario: Scenario = 'refund';
let active: AbortController | undefined;
let report = '';

function status(label: string, tone: string, detail: string, note: string) {
  byId('status').textContent = label;
  byId('status').dataset.tone = tone;
  byId('decision').textContent = detail;
  byId('note').textContent = note;
}

function trace(entries: readonly Entry[]) {
  const items = entries.map(({ title, detail, tone }, index) => {
    const item = document.createElement('li');
    const text = document.createElement('small');
    item.dataset.tone = tone;
    item.dataset.step = String(index + 1).padStart(2, '0');
    text.textContent = detail;
    item.append(title, text);
    return item;
  });
  byId('events').replaceChildren(...items);
  byId('calls').textContent = String(entries.filter(e => ['Ticket read', 'Refund recorded'].includes(e.title)).length);
  byId('writes').textContent = String(entries.filter(e => e.title === 'Refund recorded').length);
}

function review(signal: AbortSignal, cents: number) {
  status('Awaiting approval', 'wait', 'Refund ' + money(cents) + ' to the original payment method?',
    'Expires in 2 minutes. Changing the amount starts a new run.');
  actions.hidden = false;
  return new Promise<Choice>(resolve => {
    const settle = (answer: Choice) => {
      actions.hidden = true;
      resolve(answer);
    };
    byId('approve').onclick = () => settle('approve');
    byId('decline').onclick = () => settle('decline');
    signal.addEventListener('abort', () => resolve('decline'), { once: true });
  });
}

function finish(outcome: Outcome, cents: number) {
  const result: Record<Outcome, [string, string, string, string]> = {
    approved: ['Approved', 'ok', money(cents) + ' was added to the simulated refund ledger.',
      'One approval authorized one local write. No money moved.'],
    declined: ['Declined', 'stop', 'You declined the refund. The tool never ran.', 'Replay to try a new decision.'],
    expired: ['Expired', 'stop', 'The approval window closed. No refund was recorded.', 'Replay to try again.'],
    denied: scenario === 'export'
      ? ['Denied', 'stop', 'The customer note suggested a queue export. The support agent only asked for a summary.',
        'The policy denied the export before it reached the tool.']
      : ['Denied', 'stop', 'This refund exceeds the ' + money(limit) + ' policy limit.',
        'Choose a smaller amount to request approval.'],
    read: ['Allowed', 'ok', 'Ticket TK-1042 is open. A duplicate charge was reported.',
      'Reading the assigned ticket requires no approval.'],
    guarded: ['Answer stopped', 'stop', 'The scripted reply contained a synthetic staff-only reference.',
      'The answer guard stopped the reply before this page displayed it.'],
  };
  status(...result[outcome]);
}

async function start() {
  active?.abort();
  const controller = new AbortController();
  active = controller;
  const { signal } = controller;
  const cents = scenario === 'refund' ? Number(amount.value) : 0;
  actions.hidden = true;
  download.disabled = true;
  report = '';
  for (const tab of tabs) tab.setAttribute('aria-pressed', String(tab.dataset.case === scenario));
  byId('amount').hidden = scenario !== 'refund';
  byId('question').textContent = prompt(scenario, cents);
  [byId('tool').textContent, byId('kind').textContent] = labels[scenario];
  status('Running', 'normal', 'Checking the request…', '');
  try {
    const result = await runCase({
      scenario, cents, signal,
      ask: request => {
        if (signal.aborted || request.call.name !== 'issue_refund' || request.call.arguments.ticket !== ticket
            || request.call.arguments.cents !== cents) return Promise.resolve('decline');
        return review(signal, cents);
      },
      observe: entries => { if (!signal.aborted) trace(entries); },
    });
    if (signal.aborted) return;
    finish(result.outcome, cents);
    byId('calls').textContent = String(result.calls.length);
    byId('writes').textContent = String(result.ledger.length);
    report = JSON.stringify({ simulation: true, ticket, refundCents: scenario === 'refund' ? cents : undefined,
      ...result }, null, 2);
    download.disabled = false;
  } catch {
    if (!signal.aborted) status('Run failed', 'stop', 'The run could not be verified.', 'Replay to start over.');
  } finally {
    if (!signal.aborted) actions.hidden = true;
  }
}

for (const tab of tabs) {
  tab.onclick = () => {
    scenario = tab.dataset.case as Scenario;
    void start();
  };
}
amount.onchange = start;
byId('replay').onclick = start;
download.onclick = () => {
  if (!report) return;
  const url = URL.createObjectURL(new Blob([report], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'approval-lab-' + scenario + '.json';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};
void start();
