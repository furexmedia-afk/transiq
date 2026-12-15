/**
 * Minimal session/user/client types mirroring the surface the app uses.
 * Runtime client: see supabase.ts.
 */

export interface ApiError {
  message: string
  details?: string
  hint?: string
  code?: string
}

export interface ApiResponse<T> {
  data: T
  error: ApiError | null
  count?: number | null
}

export interface User {
  id: string
  email?: string
  user_metadata?: Record<string, unknown>
  app_metadata?: Record<string, unknown>
  created_at?: string
  aud?: string
}

export interface Session {
  access_token: string
  refresh_token?: string
  expires_at?: number
  token_type?: string
  user: User
}

/** Structural shape of the query builder (PostgREST-style). */
export interface QueryBuilderLike extends PromiseLike<ApiResponse<any>> {
  select(cols?: string, opts?: { count?: string; head?: boolean }): QueryBuilderLike
  insert(values: unknown): QueryBuilderLike
  update(values: unknown): QueryBuilderLike
  upsert(values: unknown, opts?: { onConflict?: string; ignoreDuplicates?: boolean }): QueryBuilderLike
  delete(): QueryBuilderLike
  eq(col: string, value: unknown): QueryBuilderLike
  neq(col: string, value: unknown): QueryBuilderLike
  gt(col: string, value: unknown): QueryBuilderLike
  gte(col: string, value: unknown): QueryBuilderLike
  lt(col: string, value: unknown): QueryBuilderLike
  lte(col: string, value: unknown): QueryBuilderLike
  like(col: string, value: unknown): QueryBuilderLike
  ilike(col: string, value: unknown): QueryBuilderLike
  is(col: string, value: unknown): QueryBuilderLike
  in(col: string, value: unknown[]): QueryBuilderLike
  match(value: Record<string, unknown>): QueryBuilderLike
  contains(col: string, value: unknown): QueryBuilderLike
  or(expr: string): QueryBuilderLike
  order(col: string, opts?: { ascending?: boolean; nullsFirst?: boolean; foreignTable?: string }): QueryBuilderLike
  limit(n: number, opts?: { foreignTable?: string }): QueryBuilderLike
  range(from: number, to: number): QueryBuilderLike
  single(): QueryBuilderLike
  maybeSingle(): QueryBuilderLike
}

export interface StorageBucketLike {
  upload(
    path: string,
    fileBody: Blob | ArrayBuffer | Uint8Array | File,
    opts?: { contentType?: string; upsert?: boolean },
  ): Promise<ApiResponse<{ path: string }>>
  remove(paths: string[]): Promise<ApiResponse<{ data: unknown }>>
  createSignedUrl(path: string, expiresIn?: number): Promise<ApiResponse<{ signedUrl: string }>>
  getPublicUrl(path: string): ApiResponse<{ publicUrl: string }>
}

export interface SupabaseClient {
  from(table: string): QueryBuilderLike
  rpc<T = any>(fn: string, args?: Record<string, unknown>): Promise<ApiResponse<T>>
  auth: {
    getSession(): Promise<{ data: { session: Session | null }; error: ApiError | null }>
    getUser(): Promise<{ data: { user: User | null }; error: ApiError | null }>
    signInWithPassword(creds: {
      email: string
      password: string
    }): Promise<{ data: { session: Session | null; user: User | null }; error: ApiError | null }>
    signOut(): Promise<{ error: ApiError | null }>
    onAuthStateChange(
      callback: (event: string, session: Session | null) => void,
    ): { data: { subscription: { unsubscribe(): void } } }
  }
  storage: {
    from(bucket: string): StorageBucketLike
  }
}
