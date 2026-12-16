import { describe, expect, it } from 'vitest';
import { SAMPLE_PRODUCTS, SAMPLE_REGIONS, sampleAnswer } from './sampleData';

describe('sampleAnswer', () => {
  it('routes questions by keyword', () => {
    expect(sampleAnswer('Which region had the highest revenue?').results).toBe(SAMPLE_REGIONS);
    expect(sampleAnswer('Top PRODUCTS please').results).toBe(SAMPLE_PRODUCTS);
    expect(sampleAnswer('Show monthly revenue').columns).toEqual(['month', 'revenue', 'order_count']);
  });

  it('says it is sample data for questions it cannot match', () => {
    expect(sampleAnswer('How many returns last week?').content).toMatch(/sample data/i);
  });
});
