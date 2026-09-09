import * as admin from 'firebase-admin';

export interface RequestLike {
  headers: Record<string, string | string[] | undefined>;
}

export interface ResponseLike {
  status(code: number): {
    json(body: unknown): unknown;
    send(body: unknown): unknown;
  };
}

export interface AuthenticatedUser {
  uid: string;
  email?: string;
  isAnonymous?: boolean;
}

/**
 * Authorization: Bearer <ID_TOKEN> başlığını doğrular.
 * Geçerli değilse HTTP 401 döner ve null verir.
 */
export async function authenticateRequest(
  req: RequestLike,
  res: ResponseLike,
): Promise<AuthenticatedUser | null> {
  const rawHeader = req.headers.authorization;
  const authHeader = Array.isArray(rawHeader) ? rawHeader[0] : rawHeader;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({
      error: 'Yetkilendirme hatası: Oturum açılmış geçerli bir kullanıcı belirteci (token) gerekli.',
    });
    return null;
  }

  const idToken = authHeader.split('Bearer ')[1]?.trim();
  if (!idToken) {
    res.status(401).json({
      error: 'Yetkilendirme hatası: Belirteç boş olamaz.',
    });
    return null;
  }

  try {
    const decoded = await admin.auth().verifyIdToken(idToken);
    return {
      uid: decoded.uid,
      email: decoded.email,
      isAnonymous: decoded.firebase?.sign_in_provider === 'anonymous',
    };
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    console.warn('[authenticateRequest] Token doğrulanamadı:', message);
    res.status(401).json({
      error: 'Geçersiz veya süresi dolmuş oturum belirteci.',
    });
    return null;
  }
}
