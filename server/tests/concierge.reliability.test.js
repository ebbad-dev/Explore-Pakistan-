import { EventEmitter } from 'node:events';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { chat } from '../src/modules/concierge/concierge.controller.js';
import { generateConciergeReply } from '../src/modules/concierge/concierge.service.js';
import { ConciergeProviderError } from '../src/services/ai/aiProvider.js';
import { _resetAiProviderForTests, _setAiProviderForTests } from '../src/services/ai/index.js';
import { _resetProviderBudgetForTests } from '../src/services/ai/providerBudget.js';

// Phase 10G: real cancellation and the global provider-throughput guard.
// These exercise concierge.service.js and concierge.controller.js
// directly (no HTTP layer) — the behavior under test (AbortSignal
// propagation, budget-refusal mapping) doesn't depend on Express routing,
// and a real client-disconnect is awkward to simulate reliably through
// supertest.

function fakeReq(body) {
  const req = new EventEmitter();
  req.id = 'test-request-id';
  req.body = body;
  return req;
}

function fakeRes() {
  const res = {
    writableEnded: false,
    statusCode: null,
    body: null,
    status(code) { this.statusCode = code; return this; },
    json(payload) { this.body = payload; this.writableEnded = true; return this; },
  };
  return res;
}

function toolCallAssistantMessage(toolCalls) {
  return { role: 'assistant', content: null, tool_calls: toolCalls.map((tc) => ({ id: tc.id, type: 'function', function: { name: tc.name, arguments: tc.argumentsJson } })) };
}

describe('Concierge reliability — cancellation and provider budget (Phase 10G)', () => {
  beforeEach(() => {
    _resetAiProviderForTests();
    _resetProviderBudgetForTests();
  });
  afterEach(() => {
    _resetAiProviderForTests();
    _resetProviderBudgetForTests();
  });

  describe('AbortSignal propagation', () => {
    it('passes the given signal straight through to every provider.generateReply() call', async () => {
      const calls = [];
      const provider = {
        name: 'fake',
        generateReply: async (args) => {
          calls.push(args.signal);
          return { text: 'Hello.', toolCalls: null, assistantMessage: { role: 'assistant', content: 'Hello.' }, usage: null };
        },
      };
      _setAiProviderForTests(provider);
      const controller = new AbortController();

      await generateConciergeReply({ message: 'Hi', history: [], signal: controller.signal });

      expect(calls).toHaveLength(1);
      expect(calls[0]).toBe(controller.signal);
    });

    it('stops looping and never calls the provider again once the signal is already aborted', async () => {
      let callCount = 0;
      const provider = {
        name: 'fake',
        generateReply: async () => {
          callCount += 1;
          const toolCalls = [{ id: 'c1', name: 'search_destinations', argumentsJson: '{}' }];
          return { text: null, toolCalls, assistantMessage: toolCallAssistantMessage(toolCalls), usage: null };
        },
      };
      _setAiProviderForTests(provider);
      const controller = new AbortController();
      controller.abort();

      const result = await generateConciergeReply({ message: 'Hi', history: [], signal: controller.signal });

      // The first call always happens (there's no tool-calling turn to
      // check the signal against yet) — but the loop must not continue
      // into a second call once it sees the signal is already aborted.
      expect(callCount).toBe(1);
      expect(result.providerCalls).toBe(1);
    });

    it('the controller never sends a response once the client has disconnected, even if the provider later resolves', async () => {
      let resolveProvider;
      const provider = {
        name: 'fake',
        generateReply: () => new Promise((resolve) => { resolveProvider = resolve; }),
      };
      _setAiProviderForTests(provider);

      const req = fakeReq({ message: 'Hi', history: [] });
      const res = fakeRes();
      const handlerPromise = chat(req, res, () => {});

      // Simulate the client disconnecting before the provider call settles.
      req.emit('close');
      resolveProvider({ text: 'Too late.', toolCalls: null, assistantMessage: { role: 'assistant', content: 'Too late.' }, usage: null });
      await handlerPromise;

      expect(res.body).toBeNull();
      expect(res.statusCode).toBeNull();
    });

    it('a normal request (no disconnect) still gets its response as usual', async () => {
      const provider = {
        name: 'fake',
        generateReply: async () => ({ text: 'All good.', toolCalls: null, assistantMessage: { role: 'assistant', content: 'All good.' }, usage: { inputTokens: 5, outputTokens: 5 } }),
      };
      _setAiProviderForTests(provider);

      const req = fakeReq({ message: 'Hi', history: [] });
      const res = fakeRes();
      await chat(req, res, () => {});

      expect(res.statusCode).toBe(200);
      expect(res.body.data.reply).toBe('All good.');
    });
  });

  describe('global provider-throughput guard', () => {
    it('maps a refused slot to a safe ConciergeProviderError instead of ever calling the provider', async () => {
      vi.stubEnv('GROQ_MAX_CALLS_PER_MINUTE', '-1');
      const provider = { name: 'fake', generateReply: vi.fn() };
      _setAiProviderForTests(provider);

      await expect(generateConciergeReply({ message: 'Hi', history: [] })).rejects.toBeInstanceOf(ConciergeProviderError);
      expect(provider.generateReply).not.toHaveBeenCalled();
      vi.unstubAllEnvs();
    });

    it('the controller maps a budget refusal the same safe way as any other provider failure', async () => {
      vi.stubEnv('GROQ_MAX_CALLS_PER_MINUTE', '-1');
      const provider = { name: 'fake', generateReply: vi.fn() };
      _setAiProviderForTests(provider);

      const req = fakeReq({ message: 'Hi', history: [] });
      const res = fakeRes();
      await expect(chat(req, res, (err) => { throw err; })).rejects.toBeTruthy();
      vi.unstubAllEnvs();
    });

    it('reserves a slot for every provider call in a multi-call turn, not just once per turn', async () => {
      let callCount = 0;
      const provider = {
        name: 'fake',
        generateReply: async () => {
          callCount += 1;
          if (callCount < 2) {
            const toolCalls = [{ id: `c${callCount}`, name: 'search_destinations', argumentsJson: '{}' }];
            return { text: null, toolCalls, assistantMessage: toolCallAssistantMessage(toolCalls), usage: null };
          }
          return { text: 'Done.', toolCalls: null, assistantMessage: { role: 'assistant', content: 'Done.' }, usage: null };
        },
      };
      _setAiProviderForTests(provider);
      vi.stubEnv('GROQ_MAX_CALLS_PER_MINUTE', '1');

      // Only the first of two needed provider calls fits in the budget —
      // the second must be refused rather than silently allowed through.
      await expect(generateConciergeReply({ message: 'Hi', history: [] })).rejects.toBeInstanceOf(ConciergeProviderError);
      expect(callCount).toBe(1);
      vi.unstubAllEnvs();
    });
  });
});
