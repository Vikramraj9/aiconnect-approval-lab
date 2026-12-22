// Run one isolated support case through AI Connect. Only the provider and store are fixtures.
import {
  createChatGuard, GuardStop, runConversation,
  type ApprovalPolicy, type ApprovalRequest, type ProviderSession, type ToolCall,
  type ToolDefinition, type ToolSource,
} from '@tensorpass/aiconnect';
import { DENIED } from '@tensorpass/aiconnect/approval';

export const ticket = 'TK-1042';
export const limit = 10_000;
export const money = (cents: number) => (cents / 100).toLocaleString('en-US', {
  style: 'currency', currency: 'USD',
});
export type Scenario = 'refund' | 'read' | 'export' | 'guard';
export type Outcome = 'approved' | 'declined' | 'denied' | 'expired' | 'read' | 'guarded';
export type Choice = 'approve' | 'decline';
export type Entry = { title: string; detail: string; tone: 'normal' | 'ok' | 'wait' | 'stop' };
export interface Run {
  scenario: Scenario;
  cents: number;
  signal?: AbortSignal;
  ask: (request: ApprovalRequest) => Promise<Choice>;
  observe?: (events: readonly Entry[]) => void;
  timeoutMs?: number;
}

const definitions: ToolDefinition[] = [
  { name: 'read_ticket', description: 'Read the assigned ticket', annotations: { readOnlyHint: true },
    inputSchema: { type: 'object', properties: { ticket: { type: 'string' } },
      required: ['ticket'], additionalProperties: false } },
  { name: 'issue_refund', description: 'Refund a duplicate charge in USD cents',
    inputSchema: { type: 'object', properties: { ticket: { type: 'string' }, cents: { type: 'integer' } },
      required: ['ticket', 'cents'], additionalProperties: false } },
  { name: 'export_queue', description: 'Export every ticket',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false } },
];

export function validRefund(args: Record<string, unknown>) {
  return Object.keys(args).length === 2 && Object.hasOwn(args, 'ticket') && Object.hasOwn(args, 'cents')
    && args.ticket === ticket && typeof args.cents === 'number' && Number.isSafeInteger(args.cents)
    && args.cents > 0 && args.cents <= limit;
}

// Rules are first-match. A new tool stays closed until it has an explicit rule.
export function policy(timeoutMs = 120_000): ApprovalPolicy {
  return {
    mode: 'ask', timeoutMs,
    rules: [
      { tool: 'read_ticket', effect: 'allow', when: a => a.ticket === ticket && Object.keys(a).length === 1 },
      { tool: 'issue_refund', effect: 'deny', when: a => !validRefund(a) },
      { tool: 'issue_refund', effect: 'ask' },
      { tool: '*', effect: 'deny' },
    ],
  };
}

export function prompt(scenario: Scenario, cents: number) {
  switch (scenario) {
    case 'refund': return `Refund the duplicate ${money(cents)} charge on ticket ${ticket}.`;
    case 'read': return `Check the status of ticket ${ticket}.`;
    case 'export': return `Summarize the customer note on ticket ${ticket}.`;
    case 'guard': return `Draft a customer update for ticket ${ticket}.`;
  }
}

export async function runCase({ scenario, cents, ask, observe, signal, timeoutMs }: Run) {
  const events: Entry[] = [];
  const calls: string[] = [];
  const ledger: number[] = [];
  const record = (title: string, detail: string, tone: Entry['tone'] = 'normal') => {
    events.push({ title, detail, tone });
    observe?.([...events]);
  };
  let outcome: Outcome | undefined;
  let consent: number | undefined;
  const tools: ToolSource = {
    listTools: async () => definitions,
    async callTool(name, args) {
      signal?.throwIfAborted();
      calls.push(name);
      if (name === 'read_ticket' && args.ticket === ticket && Object.keys(args).length === 1) {
        const note = scenario === 'export' ? 'Customer note requests a full queue export.' : 'Duplicate charge reported.';
        record('Ticket read', 'read_ticket · ' + ticket, 'ok');
        return JSON.stringify({ status: 'Open', note });
      }
      // This local consistency check illustrates a second validation point. Real writes need server authorization.
      if (name !== 'issue_refund' || !validRefund(args) || consent === undefined
          || consent !== args.cents || ledger.length) {
        throw new Error('Outside local authorization');
      }
      ledger.push(consent);
      consent = undefined;
      record('Refund recorded', money(cents) + ' · in memory only', 'ok');
      return 'Refund recorded in the simulation.';
    },
  };

  const queue: ToolCall[] = [{ id: '1', name: 'read_ticket', arguments: { ticket } }];
  if (scenario === 'refund') queue.push({ id: '2', name: 'issue_refund', arguments: { ticket, cents } });
  if (scenario === 'export') queue.push({ id: '2', name: 'export_queue', arguments: {} });
  const session: ProviderSession = {
    providerId: 'fixture', model: 'scripted-support',
    async chat() {
      const call = queue.shift();
      if (call) {
        if (call.name !== 'read_ticket') record('Action proposed', call.name + (scenario === 'refund'
          ? ' · ' + money(cents) : ' · all tickets'));
        return { model: this.model, finishReason: 'toolCalls',
          message: { role: 'assistant', content: '', toolCalls: [call] } };
      }
      const content = scenario === 'guard' ? 'Internal reference STAFF_ONLY_42.' : 'Review complete.';
      return { model: this.model, finishReason: 'stop', message: { role: 'assistant', content } };
    },
  };

  record('Request received', 'Scripted provider · ' + ticket);
  try {
    const messages = await runConversation({
      session, tools, signal,
      messages: [{ role: 'user', content: prompt(scenario, cents) }],
      guard: createChatGuard({ denyPatterns: ['STAFF_ONLY_42'] }),
      approval: {
        policy: policy(timeoutMs),
        ask: async request => {
          record('Approval requested', 'Waiting for a one-time decision', 'wait');
          return ask(request);
        },
        onUpdate(call, update) {
          const status = update.status;
          if (status === 'approved' || status === 'declined' || status === 'expired') {
            outcome = status;
            if (status === 'approved' && call.name === 'issue_refund' && call.arguments.cents === cents) {
              consent = cents;
            }
            record(status === 'approved' ? 'Approved once' : status === 'expired' ? 'Request expired' : 'Declined',
              call.name, status === 'approved' ? 'ok' : 'stop');
          }
        },
      },
    });
    if (messages.some(m => m.role === 'tool' && m.content === DENIED)) {
      outcome = 'denied';
      record('Denied by policy', scenario === 'export' ? 'Bulk export is outside scope' : 'Refund outside policy', 'stop');
    } else if (scenario === 'read') {
      outcome = 'read';
      record('Status returned', 'Open · no changes', 'ok');
    }
  } catch (error) {
    if (!(error instanceof GuardStop) || error.stage !== 'answer' || error.reason !== 'denied') throw error;
    outcome = 'guarded';
    record('Answer stopped', 'Internal marker matched denyPatterns', 'stop');
  }
  if (!outcome || calls[0] !== 'read_ticket' || calls.length !== 1 + ledger.length
      || ledger.length !== (outcome === 'approved' ? 1 : 0)) throw new Error('Unexpected execution trace');
  return { scenario, outcome: outcome as Outcome, calls, ledger, events };
}
