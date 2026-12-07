import { describe, it, expect } from 'vitest';
import { checkTitle } from '../../src/automation/rules/title-checker';

describe('checkTitle', () => {
  it('passes when no rules are defined', () => {
    const result = checkTitle('Hello world', {});
    expect(result.valid).toBe(true);
    expect(result.reasons).toHaveLength(0);
  });

  it('detects title too short', () => {
    const result = checkTitle('Hi', { title_text_min_length: 10 });
    expect(result.valid).toBe(false);
    expect(result.reasons[0]).toContain('trop court');
  });

  it('detects title too long', () => {
    const result = checkTitle('x'.repeat(50), { title_text_max_length: 20 });
    expect(result.valid).toBe(false);
    expect(result.reasons[0]).toContain('trop long');
  });

  it('passes when title length is within bounds', () => {
    const result = checkTitle('Hello world title', {
      title_text_min_length: 5,
      title_text_max_length: 100,
    });
    expect(result.valid).toBe(true);
  });

  it('detects missing required strings', () => {
    const result = checkTitle('Hello world', {
      title_required_strings: ['[OC]', '[Art]'],
    });
    expect(result.valid).toBe(false);
    expect(result.reasons[0]).toContain('doit contenir');
  });

  it('passes when one required string is present', () => {
    const result = checkTitle('[OC] My artwork', {
      title_required_strings: ['[OC]', '[Art]'],
    });
    expect(result.valid).toBe(true);
  });

  it('detects blacklisted strings', () => {
    const result = checkTitle('Get free stuff here', {
      title_blacklisted_strings: ['free', 'cheap'],
    });
    expect(result.valid).toBe(false);
    expect(result.reasons[0]).toContain('termes interdits');
  });

  it('passes when no blacklisted strings match', () => {
    const result = checkTitle('Premium content here', {
      title_blacklisted_strings: ['free', 'cheap'],
    });
    expect(result.valid).toBe(true);
  });

  it('detects non-matching regex', () => {
    const result = checkTitle('Hello world', {
      title_regexes: ['^\\[.*\\]'],
    });
    expect(result.valid).toBe(false);
    expect(result.reasons[0]).toContain('format imposé');
  });

  it('passes when title matches regex', () => {
    const result = checkTitle('[Discussion] Hello world', {
      title_regexes: ['^\\[.*\\]'],
    });
    expect(result.valid).toBe(true);
  });

  it('ignores invalid regex patterns', () => {
    const result = checkTitle('Hello world', {
      title_regexes: ['[invalid-regex'],
    });
    // Invalid regex is skipped, no valid regexes = pass
    expect(result.valid).toBe(true);
  });

  it('accumulates multiple failures', () => {
    const result = checkTitle('Hi', {
      title_text_min_length: 20,
      title_required_strings: ['[OC]'],
    });
    expect(result.valid).toBe(false);
    expect(result.reasons.length).toBeGreaterThanOrEqual(2);
  });
});
