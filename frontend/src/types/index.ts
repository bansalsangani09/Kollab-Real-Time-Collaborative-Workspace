export type User = { id: string; name: string; email: string; avatarUrl?: string | null; createdAt: string; updatedAt: string };
export type SessionResponse = { accessToken: string; csrfToken: string; user: User };
export type AuthCredentials = { email: string; password: string };
export type RegisterInput = AuthCredentials & { name: string };
