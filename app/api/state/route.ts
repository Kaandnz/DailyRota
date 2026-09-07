import { identity, readState, json, failure } from '@/db';
export async function GET() {
  try {
    const user = await identity();
    return json({
      state: await readState(user.userId),
      user: { name: user.fullName || '', email: user.email },
    });
  } catch (e) {
    return failure(e);
  }
}
