import { identity, readState, json, failure, body, ApiError } from '@/db';
import { parseCommand } from '@/lib/assistant/parser';
export async function POST(request: Request) {
  try {
    const user = await identity();
    const input = await body(request);
    if (typeof input.text !== 'string' || input.text.length > 3000)
      throw new ApiError(400, 'Komut en fazla 3.000 karakter olabilir.');
    const state = await readState(user.userId);
    return json({
      plan: parseCommand(input.text, state, input.context || {}),
      version: state.version,
    });
  } catch (e) {
    return failure(e);
  }
}
