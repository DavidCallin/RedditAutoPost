import { describe, it, expect } from 'vitest';
import {
  ELEMENT_DEFINITIONS,
  getElement,
  getActiveStrategies,
} from '../../src/automation/selector-engine/element-definitions';

describe('ElementDefinitions', () => {
  it('has definitions for all required elements', () => {
    const ids = ELEMENT_DEFINITIONS.map((e) => e.id);
    expect(ids).toContain('title-field');
    expect(ids).toContain('content-field');
    expect(ids).toContain('url-field');
    expect(ids).toContain('submit-button');
    expect(ids).toContain('flair-selector');
  });

  it('each element has at least one strategy', () => {
    for (const def of ELEMENT_DEFINITIONS) {
      expect(def.strategies.length).toBeGreaterThan(0);
    }
  });

  it('strategies are ordered by priority', () => {
    for (const def of ELEMENT_DEFINITIONS) {
      const priorities = def.strategies.map((s) => s.priority);
      const sorted = [...priorities].sort((a, b) => a - b);
      expect(priorities).toEqual(sorted);
    }
  });
});

describe('getElement', () => {
  it('returns element by id', () => {
    const el = getElement('title-field');
    expect(el).toBeDefined();
    expect(el?.label).toBe('Champ Titre');
  });

  it('returns undefined for unknown id', () => {
    expect(getElement('nonexistent')).toBeUndefined();
  });
});

describe('getActiveStrategies', () => {
  it('returns only enabled strategies sorted by priority', () => {
    const strategies = getActiveStrategies('title-field');
    expect(strategies.length).toBeGreaterThan(0);
    expect(strategies.every((s) => s.enabled)).toBe(true);

    for (let i = 1; i < strategies.length; i++) {
      expect(strategies[i].priority).toBeGreaterThanOrEqual(strategies[i - 1].priority);
    }
  });

  it('returns empty for unknown element', () => {
    expect(getActiveStrategies('nonexistent')).toHaveLength(0);
  });
});
