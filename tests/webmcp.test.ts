import { test } from 'node:test';
import assert from 'node:assert/strict';
import { registerRotaTools, type ModelContext } from '../lib/assistant/webmcp';
import { emptyState, type Plan } from '../lib/core/types';
void test('WebMCP contract reads current state and stages without bypassing confirmation', async () => {
  const tools = new Map<string, Parameters<ModelContext['registerTool']>[0]>();
  const signal = new AbortController().signal;
  const registry: ModelContext = {
    registerTool(tool, options) {
      assert.equal(options.signal, signal);
      tools.set(tool.name, tool);
    },
  };
  const state = emptyState();
  let staged: Plan | undefined;
  await registerRotaTools(
    registry,
    () => state,
    (plan) => {
      staged = plan;
    },
    signal,
  );
  assert.deepEqual(
    [...tools.keys()],
    ['read_rota_daily_summary', 'prepare_rota_command'],
  );
  assert.equal(
    tools.get('read_rota_daily_summary')!.annotations.readOnlyHint,
    true,
  );
  const read = tools.get('read_rota_daily_summary')!.execute({}) as {
    version: number;
  };
  assert.equal(read.version, 0);
  const prepare = tools.get('prepare_rota_command')!;
  const result = prepare.execute({ text: 'Süt almam lazım.' }) as {
    status: string;
  };
  assert.equal(result.status, 'awaiting_user_confirmation');
  assert.equal(staged?.operations.length, 1);
  assert.equal(state.items.length, 0);
  assert.throws(() => prepare.execute({ text: '', confirmed: true }));
  assert.equal(state.version, 0);
});
