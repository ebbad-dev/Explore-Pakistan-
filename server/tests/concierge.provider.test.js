import { describe, it, expect, vi, beforeEach } from 'vitest';

// groq-sdk is mocked entirely — these tests never make a real network call and never require a real GROQ_API_KEY.
const {
  mockCreate, MockGroq, AuthenticationError, PermissionDeniedError, RateLimitError,
  APIConnectionError, APIConnectionTimeoutError, InternalServerError, APIUserAbortError,
} = vi.hoisted(() => {
  class GroqTestError extends Error {
    constructor(message, status) { super(message); this.status = status; }
  }
  class AuthenticationError extends GroqTestError {}
  class PermissionDeniedError extends GroqTestError {}
  class RateLimitError extends GroqTestError {}
  class APIConnectionError extends GroqTestError {}
  class APIConnectionTimeoutError extends APIConnectionError {}
  class InternalServerError extends GroqTestError {}
  class APIUserAbortError extends GroqTestError {}
  const mockCreate = vi.fn();
  // A regular function, not an arrow — `new MockGroq` requires something callable as a constructor
  const MockGroq = vi.fn().mockImplementation(function MockGroqClient() {
    return { chat: { completions: { create: mockCreate } } };
  });
  return {
    mockCreate, MockGroq, AuthenticationError, PermissionDeniedError, RateLimitError,
    APIConnectionError, APIConnectionTimeoutError, InternalServerError, APIUserAbortError,
  };
});

vi.mock('groq-sdk', () => ({
  default: MockGroq,
  AuthenticationError, PermissionDeniedError, RateLimitError, APIConnectionError, APIConnectionTimeoutError, InternalServerError, APIUserAbortError,
}));

const { createGroqProvider } = await import('../src/services/ai/groqProvider.js');
const { ConciergeProviderError } = await import('../src/services/ai/aiProvider.js');

function makeProvider(overrides = {}) {
  return createGroqProvider({ apiKey: 'test-key', model: 'openai/gpt-oss-120b', timeoutMs: 5000, maxOutputTokens: 600, ...overrides });
}

function successResponse(content = 'Here is a travel suggestion.') {
  return { choices: [{ message: { role: 'assistant', content } }], usage: { prompt_tokens: 42, completion_tokens: 13 } };
}

function toolCallResponse(toolCalls) {
  return {
    choices: [{ message: { role: 'assistant', content: null, tool_calls: toolCalls }, finish_reason: 'tool_calls' }],
    usage: { prompt_tokens: 20, completion_tokens: 8 },
  };
}

describe('Groq provider adapter', () => {
  beforeEach(() => {
    mockCreate.mockReset();
    MockGroq.mockClear();
  });

  it('uses low reasoning for GPT-OSS and offers no tools on the final bounded call', async () => {
    mockCreate.mockResolvedValue(successResponse());
    const tools = [{ type: 'function', function: { name: 'lookup' } }];
    await makeProvider().generateReply({ messages: [{ role: 'user', content: 'Hi' }], instructions: 'sys', tools, finalCall: true });
    const call = mockCreate.mock.calls[0][0];
    expect(call).toMatchObject({ reasoning_effort: 'low', include_reasoning: false });
    expect(call).not.toHaveProperty('tools');
    expect(call).not.toHaveProperty('tool_choice');
  });

  it('sends one call to the fallback model when the main model is rate limited', async () => {
    mockCreate.mockRejectedValueOnce(Object.assign(new RateLimitError('slow down'), { status: 429 })).mockResolvedValueOnce(successResponse());
    const reply = await makeProvider({ model: 'openai/gpt-oss-120b', fallbackModel: 'openai/gpt-oss-20b' }).generateReply({ messages: [{ role: 'user', content: 'Hi' }], instructions: 'sys' });
    expect(mockCreate).toHaveBeenCalledTimes(2);
    expect(mockCreate.mock.calls[1][0].model).toBe('openai/gpt-oss-20b');
    expect(reply.text).toBe('Here is a travel suggestion.');
  });

  it('names a rejected tool call so the orchestrator can retry it once', async () => {
    mockCreate.mockRejectedValue(Object.assign(new Error('bad tool call'), { status: 400, error: { error: { code: 'tool_use_failed' } } }));
    await expect(makeProvider().generateReply({ messages: [{ role: 'user', content: 'Hi' }], instructions: 'sys' })).rejects.toMatchObject({ category: 'tool_use_failed', providerStatus: 400, providerCode: 'tool_use_failed' });
  });

  it('sends a request through chat.completions.create using the configured model', async () => {
    mockCreate.mockResolvedValue(successResponse());
    const provider = makeProvider({ model: 'openai/gpt-oss-120b' });
    await provider.generateReply({ messages: [{ role: 'user', content: 'Hello' }], instructions: 'You are helpful.' });

    expect(mockCreate).toHaveBeenCalledTimes(1);
    const call = mockCreate.mock.calls[0][0];
    expect(call.model).toBe('openai/gpt-oss-120b');
    expect(call.messages[0]).toEqual({ role: 'system', content: 'You are helpful.' });
    expect(call.messages.at(-1)).toEqual({ role: 'user', content: 'Hello' });
    expect(call.max_completion_tokens).toBe(600);
  });

  it('includes bounded history as prior conversational turns', async () => {
    mockCreate.mockResolvedValue(successResponse());
    const provider = makeProvider();
    await provider.generateReply({
      messages: [
        { role: 'user', content: 'Plan 5 days.' },
        { role: 'assistant', content: 'Sure, where from?' },
        { role: 'user', content: 'And now?' },
      ],
      instructions: 'sys',
    });
    const call = mockCreate.mock.calls[0][0];
    expect(call.messages).toEqual([
      { role: 'system', content: 'sys' },
      { role: 'user', content: 'Plan 5 days.' },
      { role: 'assistant', content: 'Sure, where from?' },
      { role: 'user', content: 'And now?' },
    ]);
  });

  it('constructs the client with maxRetries: 0 (no automatic retry loop)', async () => {
    mockCreate.mockResolvedValue(successResponse());
    const provider = makeProvider();
    await provider.generateReply({ messages: [{ role: 'user', content: 'Hi' }], instructions: 'sys' });
    expect(MockGroq).toHaveBeenCalledWith(expect.objectContaining({ apiKey: 'test-key', timeout: 5000, maxRetries: 0 }));
  });

  it('normalizes the returned assistant text, trimming whitespace', async () => {
    mockCreate.mockResolvedValue(successResponse('  A trimmed reply.  '));
    const provider = makeProvider();
    const result = await provider.generateReply({ messages: [{ role: 'user', content: 'Hi' }], instructions: 'sys' });
    expect(result.text).toBe('A trimmed reply.');
    expect(result.toolCalls).toBeNull();
    expect(result.usage).toEqual({ inputTokens: 42, outputTokens: 13 });
  });

  it('does not send a `tools` field when no tools are supplied', async () => {
    mockCreate.mockResolvedValue(successResponse());
    const provider = makeProvider();
    await provider.generateReply({ messages: [{ role: 'user', content: 'Hi' }], instructions: 'sys' });
    expect(mockCreate.mock.calls[0][0]).not.toHaveProperty('tools');
  });

  it('forwards the supplied tool definitions to the provider request', async () => {
    mockCreate.mockResolvedValue(successResponse());
    const provider = makeProvider();
    const tools = [{ type: 'function', function: { name: 'search_destinations', parameters: {} } }];
    await provider.generateReply({ messages: [{ role: 'user', content: 'Hi' }], instructions: 'sys', tools });
    expect(mockCreate.mock.calls[0][0].tools).toBe(tools);
  });

  it('returns normalized tool calls, null text, and the raw assistant message to echo back', async () => {
    const rawToolCalls = [{ id: 'call_1', type: 'function', function: { name: 'search_destinations', arguments: '{"query":"mountains"}' } }];
    mockCreate.mockResolvedValue(toolCallResponse(rawToolCalls));
    const provider = makeProvider();
    const result = await provider.generateReply({ messages: [{ role: 'user', content: 'Suggest mountains' }], instructions: 'sys', tools: [] });

    expect(result.text).toBeNull();
    expect(result.toolCalls).toEqual([{ id: 'call_1', name: 'search_destinations', argumentsJson: '{"query":"mountains"}' }]);
    expect(result.assistantMessage).toEqual({ role: 'assistant', content: null, tool_calls: rawToolCalls });
    expect(result.usage).toEqual({ inputTokens: 20, outputTokens: 8 });
  });

  it('handles an empty response (no content at all, no tool calls)', async () => {
    mockCreate.mockResolvedValue({ choices: [{ message: { role: 'assistant' } }] });
    const provider = makeProvider();
    await expect(provider.generateReply({ messages: [{ role: 'user', content: 'Hi' }], instructions: 'sys' }))
      .rejects.toMatchObject({ category: 'empty_response', status: 503 });
  });

  it('handles a malformed response (whitespace-only content)', async () => {
    mockCreate.mockResolvedValue(successResponse('   '));
    const provider = makeProvider();
    await expect(provider.generateReply({ messages: [{ role: 'user', content: 'Hi' }], instructions: 'sys' }))
      .rejects.toMatchObject({ category: 'invalid_response', status: 503 });
  });

  it('handles a response missing the choices array entirely', async () => {
    mockCreate.mockResolvedValue({});
    const provider = makeProvider();
    await expect(provider.generateReply({ messages: [{ role: 'user', content: 'Hi' }], instructions: 'sys' }))
      .rejects.toMatchObject({ category: 'empty_response' });
  });

  it('maps a rate-limit error', async () => {
    mockCreate.mockRejectedValue(new RateLimitError('slow down', 429));
    const provider = makeProvider();
    await expect(provider.generateReply({ messages: [{ role: 'user', content: 'Hi' }], instructions: 'sys' }))
      .rejects.toMatchObject({ category: 'rate_limited', status: 503 });
  });

  it('maps an authentication failure', async () => {
    mockCreate.mockRejectedValue(new AuthenticationError('bad key', 401));
    const provider = makeProvider();
    await expect(provider.generateReply({ messages: [{ role: 'user', content: 'Hi' }], instructions: 'sys' }))
      .rejects.toMatchObject({ category: 'auth', status: 503 });
  });

  it('maps a quota failure by status code', async () => {
    const err = new Error('payment required');
    err.status = 402;
    mockCreate.mockRejectedValue(err);
    const provider = makeProvider();
    await expect(provider.generateReply({ messages: [{ role: 'user', content: 'Hi' }], instructions: 'sys' }))
      .rejects.toMatchObject({ category: 'quota', status: 503 });
  });

  it('maps a timeout', async () => {
    mockCreate.mockRejectedValue(new APIConnectionTimeoutError('timed out'));
    const provider = makeProvider();
    await expect(provider.generateReply({ messages: [{ role: 'user', content: 'Hi' }], instructions: 'sys' }))
      .rejects.toMatchObject({ category: 'timeout', status: 503 });
  });

  it('maps a provider outage (5xx)', async () => {
    mockCreate.mockRejectedValue(new InternalServerError('oops', 503));
    const provider = makeProvider();
    await expect(provider.generateReply({ messages: [{ role: 'user', content: 'Hi' }], instructions: 'sys' }))
      .rejects.toMatchObject({ category: 'unavailable', status: 503 });
  });

  it('maps a network failure', async () => {
    mockCreate.mockRejectedValue(new APIConnectionError('connection reset'));
    const provider = makeProvider();
    await expect(provider.generateReply({ messages: [{ role: 'user', content: 'Hi' }], instructions: 'sys' }))
      .rejects.toMatchObject({ category: 'network', status: 503 });
  });

  it('maps an unexpected error to the unknown category', async () => {
    mockCreate.mockRejectedValue(new Error('something else entirely'));
    const provider = makeProvider();
    await expect(provider.generateReply({ messages: [{ role: 'user', content: 'Hi' }], instructions: 'sys' }))
      .rejects.toMatchObject({ category: 'unknown', status: 503 });
  });

  it('never exposes the raw provider error message on the thrown error', async () => {
    mockCreate.mockRejectedValue(new AuthenticationError('sk-realkeyvalue-leaked-detail', 401));
    const provider = makeProvider();
    try {
      await provider.generateReply({ messages: [{ role: 'user', content: 'Hi' }], instructions: 'sys' });
      throw new Error('expected a rejection');
    } catch (err) {
      expect(err).toBeInstanceOf(ConciergeProviderError);
      expect(err.message).not.toContain('sk-realkeyvalue-leaked-detail');
    }
  });
});
