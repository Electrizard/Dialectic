import { describe, expect, it } from 'vitest';
import prompts from './debate-prompts.json';

describe('debate-prompts.json', () => {
  it('has well-formed records', () => {
    expect(prompts.length).toBeGreaterThan(0);
    for (const p of prompts) {
      expect(typeof p.category).toBe('string');
      expect(typeof p.question).toBe('string');
      expect(typeof p.proposition).toBe('string');
      expect(p.category.trim()).not.toBe('');
      expect(p.question.trim()).not.toBe('');
      expect(p.proposition.trim()).not.toBe('');
    }
  });

  it('has unique propositions, since the queue matches players by proposition text', () => {
    const propositions = prompts.map((p) => p.proposition);
    expect(new Set(propositions).size).toBe(propositions.length);
  });
});
