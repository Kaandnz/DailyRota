import { env } from 'cloudflare:workers';
import { getChatGPTUser } from '@/app/chatgpt-auth';
import { emptyState, type State } from '@/lib/core/types';
export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}
export async function identity() {
  const user = await getChatGPTUser();
  if (!user) throw new ApiError(401, 'Devam etmek için hesabına giriş yap.');
  return user;
}
export async function readState(owner: string): Promise<State> {
  if (!env.DB) throw new ApiError(503, 'Veritabanı şu anda kullanılamıyor.');
  const row = await env.DB.prepare(
    'SELECT data FROM workspaces WHERE owner_id = ?',
  )
    .bind(owner)
    .first<{ data: string }>();
  return row ? JSON.parse(row.data) : emptyState();
}
export async function saveState(owner: string, before: State, after: State) {
  const data = JSON.stringify(after);
  if (new TextEncoder().encode(data).length > 1500000)
    throw new ApiError(413, 'Alan doldu. Yedek alıp eski kayıtları azalt.');
  const result =
    before.version === 0
      ? await env.DB.prepare(
          'INSERT INTO workspaces (owner_id, version, data, updated_at) VALUES (?, ?, ?, ?) ON CONFLICT(owner_id) DO NOTHING RETURNING version',
        )
          .bind(owner, after.version, data, new Date().toISOString())
          .first()
      : await env.DB.prepare(
          'UPDATE workspaces SET version = ?, data = ?, updated_at = ? WHERE owner_id = ? AND version = ? RETURNING version',
        )
          .bind(
            after.version,
            data,
            new Date().toISOString(),
            owner,
            before.version,
          )
          .first();
  if (!result)
    throw new ApiError(
      409,
      'Veriler başka bir sekmede değişti. Yenileyip tekrar dene.',
    );
}
export function json(data: unknown, status = 200) {
  return Response.json(data, {
    status,
    headers: {
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}
export async function body(request: Request) {
  const origin = request.headers.get('origin');
  if (origin && new URL(request.url).origin !== origin)
    throw new ApiError(403, 'Bu kaynaktan işlem yapılamaz.');
  const raw = await request.text();
  if (new TextEncoder().encode(raw).length > 2000000)
    throw new ApiError(413, 'İstek çok büyük.');
  try {
    return JSON.parse(raw);
  } catch {
    throw new ApiError(400, 'İstek biçimi geçersiz.');
  }
}
export function failure(error: unknown) {
  return json(
    {
      error:
        error instanceof ApiError
          ? error.message
          : error instanceof Error
            ? error.message
            : 'İşlem yapılamadı.',
    },
    error instanceof ApiError ? error.status : 400,
  );
}
