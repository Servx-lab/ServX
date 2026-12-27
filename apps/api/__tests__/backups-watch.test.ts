import { runDue } from '../src/domains/backups/watch';
import { runPlan } from '../src/domains/backups/run';
import { supabaseAdmin } from '../src/utils/supabaseAdmin';

jest.mock('../src/utils/supabaseAdmin', () => {
  const done = Promise.resolve({ data: [], error: null });
  const chain: any = { delete: () => chain, lt: () => chain, or: () => done };
  return { supabaseAdmin: { from: () => chain, rpc: jest.fn() } };
});
jest.mock('../src/domains/backups/run', () => ({
  must: async (query: PromiseLike<{ data: unknown }>) => (await query).data,
  runPlan: jest.fn().mockResolvedValue(undefined),
}));

const claim = supabaseAdmin.rpc as unknown as jest.Mock;
const none = { data: [], error: null };

beforeEach(() => jest.clearAllMocks());

describe('the round of the backups', () => {
  it('makes everything that is due, one after the other', async () => {
    claim.mockResolvedValueOnce({ data: [{ id: 'a' }] }).mockResolvedValueOnce({ data: [{ id: 'b' }] }).mockResolvedValue(none);
    await runDue();
    expect((runPlan as jest.Mock).mock.calls.map(([plan]) => plan.id)).toEqual(['a', 'b']);
  });

  it('looks once more when a backup is asked for while it finds nothing', async () => {
    let answer!: (value: unknown) => void;
    claim.mockReturnValueOnce(new Promise((resolve) => { answer = resolve; })).mockResolvedValueOnce({ data: [{ id: 'c' }] }).mockResolvedValue(none);
    const round = runDue();
    await new Promise(setImmediate);
    await runDue();
    answer(none);
    await round;
    expect(runPlan).toHaveBeenCalledTimes(1);
  });

  it('goes on after a round that could not reach the database', async () => {
    claim.mockRejectedValueOnce(new Error('away')).mockResolvedValueOnce({ data: [{ id: 'd' }] }).mockResolvedValue(none);
    await expect(runDue()).rejects.toThrow('away');
    await runDue();
    expect(runPlan).toHaveBeenCalledTimes(1);
  });
});
