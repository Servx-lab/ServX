import { expect, it } from 'vitest';
import { retries } from './pipelineTest';

it('gives up after five tries', () => {
  // A misleading line on purpose: Auto-Medic must name the test, not this
  console.error('Error: connect ECONNREFUSED 127.0.0.1:5432');
  expect(retries).toBe(5);
});
