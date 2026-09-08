import type { State, Context, Plan } from '../core/types';
import { parseCommand } from './parser';
import { briefing } from '../core/selectors';
import { applyOperations } from '../core/engine';
export interface ModelContext {
  registerTool(
    tool: {
      name: string;
      title: string;
      description: string;
      inputSchema: object;
      annotations: { readOnlyHint: boolean; untrustedContentHint: boolean };
      execute: (input: unknown) => unknown;
    },
    options: { signal: AbortSignal },
  ): void | Promise<void>;
}
export function registerRotaTools(
  registry: ModelContext,
  getState: () => State,
  stage: (plan: Plan, version: number) => void,
  signal: AbortSignal,
) {
  return Promise.all([
    registry.registerTool(
      {
        name: 'read_rota_daily_summary',
        title: 'Rota günlük özeti',
        description:
          'Signed-in user’s daily plans, budget, shopping and upcoming payments. Reads current records without changing them.',
        inputSchema: {
          type: 'object',
          properties: {},
          additionalProperties: false,
        },
        annotations: { readOnlyHint: true, untrustedContentHint: true },
        execute(input) {
          if (!input || typeof input !== 'object' || Object.keys(input).length)
            throw new Error('Parametre beklenmiyor.');
          const state = getState();
          return { version: state.version, summary: briefing(state) };
        },
      },
      { signal },
    ),
    registry.registerTool(
      {
        name: 'prepare_rota_command',
        title: 'Rota işlemini önizle',
        description:
          'Interpret a Turkish daily-life command and open its confirmation preview. Does not save records; the person must confirm in the visible app. Read-only questions return an answer.',
        inputSchema: {
          type: 'object',
          properties: {
            text: { type: 'string', minLength: 1, maxLength: 3000 },
          },
          required: ['text'],
          additionalProperties: false,
        },
        annotations: { readOnlyHint: false, untrustedContentHint: true },
        execute(input) {
          if (
            !input ||
            typeof input !== 'object' ||
            Object.keys(input).some((k) => k !== 'text') ||
            !('text' in input) ||
            typeof input.text !== 'string' ||
            !input.text.trim() ||
            input.text.length > 3000
          )
            throw new Error('1–3.000 karakterlik bir komut gerekli.');
          const state = getState();
          const context: Context = {};
          const plan = parseCommand(input.text, state, context);
          if (plan.operations.length)
            applyOperations(
              state,
              plan.operations,
              'assistant',
              'Önizleme doğrulaması',
            );
          stage(plan, state.version);
          return {
            status: plan.operations.length
              ? 'awaiting_user_confirmation'
              : 'answered',
            summary: plan.reply,
            operationCount: plan.operations.length,
            version: state.version,
          };
        },
      },
      { signal },
    ),
  ]);
}
