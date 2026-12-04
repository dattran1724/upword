import { describe, it, expect } from 'vitest';
import { extractContextSentence } from '../sentenceExtractor';

describe('Sentence Extractor (extractContextSentence)', () => {
  it('extracts standard sentence delimited by period', () => {
    const text = 'The company decided to implement new workplace safety guidelines next quarter. Everyone must attend.';
    const result = extractContextSentence(text, 'implement');
    expect(result).toBe('The company decided to implement new workplace safety guidelines next quarter.');
  });

  it('extracts sentence delimited by exclamation mark', () => {
    const text = 'We successfully reached our annual revenue target! The celebration starts at noon.';
    const result = extractContextSentence(text, 'revenue');
    expect(result).toBe('We successfully reached our annual revenue target!');
  });

  it('extracts sentence delimited by question mark', () => {
    const text = 'Did you review the contract proposal? We need your feedback before 5 PM.';
    const result = extractContextSentence(text, 'contract');
    expect(result).toBe('Did you review the contract proposal?');
  });

  it('handles titles with dots such as Mr. and Dr. without false splitting', () => {
    const text = 'Mr. Johnson reviewed the quarterly budget proposal yesterday. He approved it without changes.';
    const result = extractContextSentence(text, 'proposal');
    expect(result).toBe('Mr. Johnson reviewed the quarterly budget proposal yesterday.');
  });

  it('handles company suffixes such as Inc. and Ltd. correctly', () => {
    const text = 'Acme Inc. announced a new partnership with foreign vendors. The market reacted positively.';
    const result = extractContextSentence(text, 'partnership');
    expect(result).toBe('Acme Inc. announced a new partnership with foreign vendors.');
  });

  it('handles common abbreviation e.g. and i.e. correctly', () => {
    const text = 'Please bring required office supplies (e.g. pens, notebooks, folders) to the training room.';
    const result = extractContextSentence(text, 'notebooks');
    expect(result).toBe('Please bring required office supplies (e.g. pens, notebooks, folders) to the training room.');
  });

  it('handles time formats such as a.m. and p.m.', () => {
    const text = 'The conference call begins at 9 a.m. sharp tomorrow. Please ensure your microphone works.';
    const result = extractContextSentence(text, 'conference');
    expect(result).toBe('The conference call begins at 9 a.m. sharp tomorrow.');
  });

  it('handles decimal numbers like 4.5% correctly', () => {
    const text = 'Operating margins increased by 3.5% this quarter. Costs were well controlled.';
    const result = extractContextSentence(text, 'margins');
    expect(result).toBe('Operating margins increased by 3.5% this quarter.');
  });

  it('handles newline delimiters between sentences', () => {
    const text = 'First line: submit the quarterly invoice.\nSecond line: wait for manager approval.';
    const result = extractContextSentence(text, 'invoice');
    expect(result).toBe('First line: submit the quarterly invoice.');
  });

  it('handles case-insensitive word matching', () => {
    const text = 'The committee will ALLOCATE additional funds for marketing.';
    const result = extractContextSentence(text, 'allocate');
    expect(result).toBe('The committee will ALLOCATE additional funds for marketing.');
  });

  it('returns safe fallback on missing or non-matching inputs', () => {
    expect(extractContextSentence('', 'word')).toBe('');
    expect(extractContextSentence('Some sample text here.', '')).toBe('Some sample text here.');
    expect(extractContextSentence('Hello world.', 'missingWord')).toBe('Hello world.');
  });
});
