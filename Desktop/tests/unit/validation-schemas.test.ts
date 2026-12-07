import { describe, it, expect } from 'vitest';
import {
  campaignCreateSchema,
  postCreateSchema,
  accountCreateSchema,
  advancedAuthSchema,
  paginationSchema,
} from '../../src/shared/validation/schemas';

describe('campaignCreateSchema', () => {
  it('validates a minimal campaign', () => {
    const result = campaignCreateSchema.safeParse({ name: 'Test campaign' });
    expect(result.success).toBe(true);
  });

  it('rejects empty name', () => {
    const result = campaignCreateSchema.safeParse({ name: '' });
    expect(result.success).toBe(false);
  });

  it('applies defaults', () => {
    const result = campaignCreateSchema.parse({ name: 'Test' });
    expect(result.targetCount).toBe(3);
    expect(result.mode).toBe('manual');
    expect(result.description).toBe('');
  });

  it('rejects invalid mode', () => {
    const result = campaignCreateSchema.safeParse({ name: 'Test', mode: 'invalid' });
    expect(result.success).toBe(false);
  });

  it('limits title to 300 chars', () => {
    const result = campaignCreateSchema.safeParse({
      name: 'Test',
      title: 'x'.repeat(301),
    });
    expect(result.success).toBe(false);
  });
});

describe('postCreateSchema', () => {
  it('validates a minimal post', () => {
    const result = postCreateSchema.safeParse({ name: 'My post' });
    expect(result.success).toBe(true);
  });

  it('defaults to text type and draft', () => {
    const result = postCreateSchema.parse({ name: 'My post' });
    expect(result.type).toBe('text');
    expect(result.isDraft).toBe(true);
  });
});

describe('accountCreateSchema', () => {
  it('validates username', () => {
    const result = accountCreateSchema.safeParse({ username: 'TestUser' });
    expect(result.success).toBe(true);
  });

  it('rejects empty username', () => {
    const result = accountCreateSchema.safeParse({ username: '' });
    expect(result.success).toBe(false);
  });
});

describe('advancedAuthSchema', () => {
  it('validates password', () => {
    const result = advancedAuthSchema.safeParse({ password: 'secret123' });
    expect(result.success).toBe(true);
  });

  it('rejects empty password', () => {
    const result = advancedAuthSchema.safeParse({ password: '' });
    expect(result.success).toBe(false);
  });
});

describe('paginationSchema', () => {
  it('applies defaults', () => {
    const result = paginationSchema.parse({});
    expect(result.page).toBe(1);
    expect(result.pageSize).toBe(20);
    expect(result.sortOrder).toBe('desc');
  });

  it('rejects page 0', () => {
    const result = paginationSchema.safeParse({ page: 0 });
    expect(result.success).toBe(false);
  });
});
