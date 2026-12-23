// What every request to Claude carries, and what happens when a model may not be used. Made-up replies only.
import { describe, expect, it } from 'vitest';
import Anthropic from '@anthropic-ai/sdk';
import { askClaude, brokenReply, chooseModel, keepOf, plainApiError, requestFor, type Ask, type Reply, type Speaker } from './claude';
import { scripted } from './scripted';

const ask: Ask = { system: 'You are the coach.', messages: [{ role: 'user', content: 'Hi' }], maxTokens: 1000, effort: 'low' };
const refused = (status: number, type: string, message = 'no') =>
  Anthropic.APIError.generate(status, { type: 'error', error: { type, message } }, undefined, new Headers());

describe('what a request carries', () => {
  it('always says how much to think, never switches thinking off and never forces a tool', () => {
    const tool = { name: 'x', description: 'x', input_schema: { type: 'object' as const } };
    for (const model of ['claude-sonnet-5-6', 'claude-opus-5-6', 'claude-haiku-5-5', 'claude-sonnet-5-5']) {
      const p = requestFor(model, { ...ask, tools: [tool], oneTool: true });
      expect(p.output_config).toEqual({ effort: 'low' });
      expect(p.thinking).toMatchObject({ type: 'adaptive' });
      expect(p.tool_choice).toEqual({ type: 'auto', disable_parallel_tool_use: true });
      expect(p).not.toHaveProperty('temperature');
      expect(p.stream).toBe(true);
    }
    expect(requestFor('claude-sonnet-5-6', ask)).not.toHaveProperty('tools');
    expect(requestFor('claude-sonnet-5-6', ask)).not.toHaveProperty('tool_choice');
  });

  it('lets another model answer when Sonnet or Opus declines; Haiku has none', () => {
    expect(requestFor('claude-sonnet-5-6', ask)).toMatchObject({ fallbacks: 'default', betas: expect.arrayContaining(['server-side-fallback-2026-07-01']) });
    expect(requestFor('claude-opus-5-6', ask)).toMatchObject({ fallbacks: 'default' });
    const haiku = requestFor('claude-haiku-5-5', ask);
    expect(haiku).not.toHaveProperty('fallbacks');
    expect(haiku.betas).not.toContain('server-side-fallback-2026-07-01');
  });

  it('lets Haiku go on with a talk in which another model once took over', () => {
    const over = { type: 'fallback', from: { model: 'a' }, to: { model: 'b' } } as never;
    const p = requestFor('claude-haiku-5-5', { ...ask, messages: [...ask.messages, { role: 'assistant', content: [over, { type: 'text', text: 'Hi.' }] }, { role: 'user', content: 'And?' }] });
    expect(p.betas).toContain('server-side-fallback-2026-07-01');
    expect(p).not.toHaveProperty('fallbacks');
  });

  it('lets an old talk go on when the handbook has changed since', () => {
    const p = requestFor('claude-sonnet-5-6', ask);
    expect(p.thinking).toMatchObject({ block_binding: { prefix_mismatch_behavior: 'drop_block' } });
    expect(p.betas).toContain('thinking-binding-controls-2026-08-01');
  });

  it('keeps a growing talk in the cache, and nothing that is only sent once', () => {
    expect(requestFor('claude-sonnet-5-6', { ...ask, grows: true }).cache_control).toEqual({ type: 'ephemeral' });
    expect(requestFor('claude-sonnet-5-6', ask)).not.toHaveProperty('cache_control');
  });
});

describe('a model his account may not use', () => {
  it('is replaced by its older one, once, and the talk goes on with that', async () => {
    for (const e of [refused(404, 'not_found_error'), refused(403, 'permission_error'), refused(400, 'invalid_request_error')]) {
      const who: Speaker = { model: 'claude-opus-5-6' };
      const stream = scripted([{ fail: e }, { text: ['Hello.'] }]);
      await askClaude(stream, who, ask);
      expect(stream.seen.map((p) => p.model)).toEqual(['claude-opus-5-6', 'claude-opus-5-5']);
      expect(who).toEqual({ model: 'claude-opus-5-5', modelInstead: { asked: 'claude-opus-5-6', used: 'claude-opus-5-5' } });
      // the next message of this talk asks the older one at once
      chooseModel(who, 'claude-opus-5-6');
      expect(who.model).toBe('claude-opus-5-5');
      // another choice in Settings is tried again
      chooseModel(who, 'claude-sonnet-5-6');
      expect(who.model).toBe('claude-sonnet-5-6');
    }
  });

  it('tells the first error when the older one is refused too, and remembers nothing', async () => {
    const who: Speaker = { model: 'claude-sonnet-5-6' };
    const first = refused(400, 'invalid_request_error', 'the request is wrong');
    const stream = scripted([{ fail: first }, { fail: refused(400, 'invalid_request_error', 'wrong too') }]);
    await expect(askClaude(stream, who, ask)).rejects.toBe(first);
    expect(stream.calls).toBe(2);
    expect(who).toEqual({ model: 'claude-sonnet-5-6' });
  });

  it('is not suspected when the key is wrong, the service is busy or the line is down', async () => {
    for (const e of [refused(401, 'authentication_error'), refused(429, 'rate_limit_error'), refused(529, 'overloaded_error'), new Anthropic.APIConnectionError({ message: 'offline' })]) {
      const stream = scripted([{ fail: e }]);
      await expect(askClaude(stream, { model: 'claude-sonnet-5-6' }, ask)).rejects.toBe(e);
      expect(stream.calls).toBe(1);
    }
  });

  it('has nothing older for Haiku', async () => {
    const e = refused(404, 'not_found_error');
    const stream = scripted([{ fail: e }]);
    await expect(askClaude(stream, { model: 'claude-haiku-5-5' }, ask)).rejects.toBe(e);
    expect(stream.calls).toBe(1);
  });
});

describe('what is kept of a reply', () => {
  const reply = (content: unknown[], stop_reason = 'end_turn') => ({ content, stop_reason }) as unknown as Reply;
  const thinking = { type: 'thinking', thinking: '', signature: 's' };
  const said = { type: 'text', text: 'Hello.' };
  const call = { type: 'tool_use', id: 't', name: 'x', input: {} };
  const over = { type: 'fallback', from: { model: 'a' }, to: { model: 'b' } };

  it('keeps everything unchanged and in order', () => {
    expect(keepOf(reply([thinking, said, call]))).toEqual([thinking, said, call]);
  });
  it('keeps nothing of a reply that said and did nothing: an empty message would break the talk', () => {
    for (const nothing of [[], [thinking], [thinking, { type: 'text', text: ' \n' }]]) expect(keepOf(reply(nothing))).toBeNull();
    expect(keepOf(reply([thinking, { type: 'text', text: '' }, call]))).toEqual([thinking, call]);
  });
  it('leaves out what the first model was thinking and doing when another one took over', () => {
    expect(keepOf(reply([thinking, said, call, over, thinking, said]))).toEqual([said, over, thinking, said]);
  });
  it('knows a reply that does not count', () => {
    expect(brokenReply(reply([call], 'schema_enforcement_failed'))).toBe(true);
    expect(brokenReply(reply([call], 'tool_use'))).toBe(false);
  });
});

describe('errors in plain words', () => {
  it('says what he can do, without codes', () => {
    expect(plainApiError(refused(401, 'authentication_error'))).toBe('Your Claude key was not accepted. Check it in Settings, under Keys.');
    expect(plainApiError(refused(402, 'billing_error'))).toContain('no credit left');
    expect(plainApiError(refused(429, 'rate_limit_error'))).toContain('busy');
    expect(plainApiError(refused(529, 'overloaded_error'))).toContain('busy');
    expect(plainApiError(new Anthropic.APIConnectionError({ message: 'x' }))).toContain('internet');
    expect(plainApiError(new Anthropic.AnthropicError('Unable to parse tool parameter JSON from model'))).toBe('The answer broke off on the way. Please ask again.');
    expect(plainApiError(new Error('The game is not legal.'))).toBe('The game is not legal.');
  });
});
