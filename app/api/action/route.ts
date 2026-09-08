import {
  identity,
  readState,
  saveState,
  json,
  failure,
  body,
  ApiError,
} from '@/db';
import {
  performAction,
  ActionError,
  type ActionRequest,
} from '@/lib/core/actions';
export async function POST(request: Request) {
  try {
    const user = await identity();
    const input = await body(request);
    const state = await readState(user.userId);
    const next = performAction(state, input as ActionRequest);
    await saveState(user.userId, state, next);
    return json({ state: next });
  } catch (e) {
    return failure(
      e instanceof ActionError ? new ApiError(e.status, e.message) : e,
    );
  }
}
