// API Client for Google Apps Script backend
// AC-3, AC-12: GET/render before rotation, browser-level API/CORS proof

import type {
  ApiResponse,
  EscalaItem,
  PedidoItem,
  MovimentacaoItem,
  MatchingMovimentacaoItem,
  CreatePedidoRequest,
  CreateMovimentacaoRequest,
  BatchCreatePedidosRequest,
  BatchCreateMovimentacoesRequest,
  BatchDeleteRequest,
  RotateAccessTokenRequest,
  StoredCredentials,
  Usuario,
} from './types';
import { buildApiUrl } from './credentials';

/**
 * Generic fetch wrapper that handles Apps Script responses
 * Apps Script returns HTTP 200 even for application errors - must check `ok` and `status` in JSON body
 * GET requests omit Content-Type so they remain CORS-simple. POSTs send JSON
 * text as text/plain to avoid an application/json OPTIONS preflight, which
 * Apps Script Web Apps do not handle.
 */
async function fetchJson<T>(url: string, options?: RequestInit): Promise<ApiResponse<T>> {
  const isPost = options?.method === 'POST';
  const headers = new Headers(options?.headers);
  if (isPost) {
    headers.set('Content-Type', 'text/plain;charset=utf-8');
  }

  const response = await fetch(url, {
    ...options,
    headers,
  });

  const text = await response.text();
  let data: Record<string, unknown>;
  try {
    const parsed: unknown = JSON.parse(text);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error('Expected JSON object');
    }
    data = parsed as Record<string, unknown>;
  } catch {
    data = { ok: false, error: 'Resposta inválida do servidor' };
  }

  // Apps Script returns HTTP 200 for application errors too
  // The actual success/failure is in the JSON body's `ok` field
  const bodyStatus = Number(data.status);
  return {
    ...data,
    // Keep the application status from the JSON body; use transport status
    // only when the server did not return a valid body status.
    status: Number.isInteger(bodyStatus) ? bodyStatus : response.status,
  } as ApiResponse<T>;
}

/**
 * Builds query string from parameters
 */
function buildQueryString(params: Record<string, string | number | boolean | undefined>): string {
  const searchParams = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== '') {
      searchParams.append(key, String(value));
    }
  }
  const query = searchParams.toString();
  return query ? `?${query}` : '';
}

/**
 * GET /?recurso=escala - Returns schedule with role-based projection
 */
export async function fetchEscala(credentials: StoredCredentials): Promise<ApiResponse<EscalaItem[]>> {
  const url = `${buildApiUrl(credentials.deployment_id)}${buildQueryString({
    recurso: 'escala',
    token: credentials.access_token,
  })}`;
  
  return fetchJson<EscalaItem[]>(url);
}

/**
 * GET /?recurso=pedidos - Returns pedidos (optionally filtered)
 */
export async function fetchPedidos(credentials: StoredCredentials, filters?: { requerente?: string; data?: string; escopo?: string }): Promise<ApiResponse<PedidoItem[]>> {
  const url = `${buildApiUrl(credentials.deployment_id)}${buildQueryString({
    recurso: 'pedidos',
    token: credentials.access_token,
    ...filters,
  })}`;
  
  return fetchJson<PedidoItem[]>(url);
}

/**
 * GET /?recurso=movimentacoes - Returns movimentações (optionally filtered)
 */
export async function fetchMovimentacoes(credentials: StoredCredentials, filters?: { nome?: string; origem?: string; destino?: string; escopo?: string }): Promise<ApiResponse<MovimentacaoItem[]>> {
  const url = `${buildApiUrl(credentials.deployment_id)}${buildQueryString({
    recurso: 'movimentacoes',
    token: credentials.access_token,
    ...filters,
  })}`;
  
  return fetchJson<MovimentacaoItem[]>(url);
}

/**
 * GET only the pending movements that the authenticated member can safely accept.
 */
export async function fetchMatchingMovimentacoes(
  credentials: StoredCredentials,
): Promise<ApiResponse<MatchingMovimentacaoItem[]>> {
  const url = `${buildApiUrl(credentials.deployment_id)}${buildQueryString({
    recurso: 'movimentacoes',
    acao: 'matches',
    token: credentials.access_token,
  })}`;

  return fetchJson<MatchingMovimentacaoItem[]>(url);
}

/**
 * GET /?recurso=deployment - Returns the current Apps Script deployment URL/ID.
 * Used to refresh stored deployment when the app is served by a newer deployment.
 */
export async function fetchDeployment(credentials: StoredCredentials): Promise<ApiResponse<{ deployment_id?: string; deployment_url?: string; has_deployment?: boolean }>> {
  const url = `${buildApiUrl(credentials.deployment_id)}${buildQueryString({
    recurso: 'deployment',
    token: credentials.access_token,
  })}`;

  return fetchJson<{ deployment_id?: string; deployment_url?: string; has_deployment?: boolean }>(url);
}

/**
 * POST helper for mutations - uses text/plain to avoid CORS preflight
 */
async function postJson<T>(credentials: StoredCredentials, body: Record<string, unknown>): Promise<ApiResponse<T>> {
  const url = buildApiUrl(credentials.deployment_id);
  
  return fetchJson<T>(url, {
    method: 'POST',
    // Keep credentials in the simple JSON-text body rather than a Bearer
    // header, which would add a CORS preflight to Apps Script requests.
    body: JSON.stringify({ ...body, token: credentials.access_token }),
  });
}

/**
 * POST create pedido
 */
export async function createPedido(credentials: StoredCredentials, pedido: Omit<CreatePedidoRequest, 'recurso'>): Promise<ApiResponse<PedidoItem>> {
  return postJson<PedidoItem>(credentials, {
    recurso: 'pedido',
    ...pedido,
  });
}

export async function createPedidos(
  credentials: StoredCredentials,
  pedidos: BatchCreatePedidosRequest['items'],
): Promise<ApiResponse<PedidoItem>> {
  return postJson<PedidoItem>(credentials, {
    recurso: 'pedido',
    acao: 'create',
    items: pedidos,
  });
}

/**
 * POST update pedido
 */
export async function updatePedido(credentials: StoredCredentials, row: number, pedido: Partial<PedidoItem>): Promise<ApiResponse<PedidoItem>> {
  return postJson<PedidoItem>(credentials, {
    recurso: 'pedido',
    acao: 'update',
    row,
    ...pedido,
  });
}

/**
 * POST delete pedido
 */
export async function deletePedido(credentials: StoredCredentials, row: number): Promise<ApiResponse<{ deletedRow: number }>> {
  return postJson<{ deletedRow: number }>(credentials, {
    recurso: 'pedido',
    acao: 'delete',
    row,
  });
}

export async function deletePedidos(
  credentials: StoredCredentials,
  rows: BatchDeleteRequest['rows'],
): Promise<ApiResponse> {
  return postJson<unknown>(credentials, {
    recurso: 'pedido',
    acao: 'delete',
    rows,
  });
}

/**
 * POST create movimentação
 */
export async function createMovimentacao(credentials: StoredCredentials, mov: Omit<CreateMovimentacaoRequest, 'recurso' | 'token' | 'access_token'>): Promise<ApiResponse<MovimentacaoItem>> {
  return postJson<MovimentacaoItem>(credentials, {
    recurso: 'movimentacao',
    token: credentials.access_token,
    ...mov,
  });
}

export async function createMovimentacoes(
  credentials: StoredCredentials,
  movimentacoes: BatchCreateMovimentacoesRequest['items'],
): Promise<ApiResponse<MovimentacaoItem>> {
  return postJson<MovimentacaoItem>(credentials, {
    recurso: 'movimentacao',
    acao: 'create',
    token: credentials.access_token,
    items: movimentacoes,
  });
}

/**
 * POST update movimentação
 */
export async function updateMovimentacao(credentials: StoredCredentials, row: number, mov: Partial<MovimentacaoItem>): Promise<ApiResponse<MovimentacaoItem>> {
  return postJson<MovimentacaoItem>(credentials, {
    recurso: 'movimentacao',
    acao: 'update',
    row,
    token: credentials.access_token,
    ...mov,
  });
}

/**
 * POST delete movimentação
 */
export async function deleteMovimentacao(credentials: StoredCredentials, row: number): Promise<ApiResponse<{ deletedRow: number }>> {
  return postJson<{ deletedRow: number }>(credentials, {
    recurso: 'movimentacao',
    acao: 'delete',
    row,
    token: credentials.access_token,
  });
}

export async function deleteMovimentacoes(
  credentials: StoredCredentials,
  rows: BatchDeleteRequest['rows'],
): Promise<ApiResponse> {
  return postJson<unknown>(credentials, {
    recurso: 'movimentacao',
    acao: 'delete',
    rows,
    token: credentials.access_token,
  });
}

/**
 * Accept a matching member request. The echoed fields guard against stale sheet
 * row numbers; the backend still rechecks eligibility and applies the swap.
 */
export async function acceptMatchingMovimentacao(
  credentials: StoredCredentials,
  movement: MatchingMovimentacaoItem,
): Promise<ApiResponse> {
  return postJson(credentials, {
    recurso: 'movimentacao',
    acao: 'accept',
    row: movement.row,
    Nome: movement.Nome,
    Origem: movement.Origem,
    Destino: movement.Destino,
  });
}

/**
 * POST rotate access token
 * AC-3: Rotation happens after successful GET and UI update
 * AC-5: Save replacement token and handle retry
 */
export async function rotateAccessToken(credentials: StoredCredentials): Promise<ApiResponse<{ rotated: boolean; access_token: string }>> {
  return postJson<{ rotated: boolean; access_token: string }>(credentials, {
    recurso: 'auth',
    acao: 'rotate',
    token: credentials.access_token,
  });
}

/**
 * Validates if an API response indicates a definitive auth failure (invalid/revoked token)
 * vs a transient network/CORS failure
 */
export function isDefinitiveAuthError(response: ApiResponse): boolean {
  if (response.ok) return false;
  
  // Check for specific auth error codes/messages
  const error = response.error?.toLowerCase() || '';
  const code = response.code?.toLowerCase() || '';
  
  return (
    code === 'duplicate_access_token' ||
    error.includes('access token inválido') ||
    error.includes('access token expirado') ||
    error.includes('acesso negado') ||
    response.status === 401
  );
}

/**
 * Checks if an error is a transient network/CORS failure
 */
export function isTransientError(error: unknown): boolean {
  if (error instanceof TypeError && error.message.includes('fetch')) {
    return true; // Network error, CORS, etc.
  }
  if (error instanceof Response) {
    return error.status === 0 || error.status >= 500;
  }
  return false;
}


export async function postAdmin(credentials: StoredCredentials, body: { acao: string; row?: number }): Promise<ApiResponse> {
  return postJson(credentials, {
    recurso: 'admin',
    ...body,
  });
}

export async function adminGetInvite(credentials: StoredCredentials, row: number): Promise<ApiResponse<{ invite_url: string }>> {
  return postJson<{ invite_url: string }>(credentials, {
    recurso: 'admin',
    acao: 'get_invite',
    row,
  });
}

export async function adminRotateUserToken(credentials: StoredCredentials, row: number): Promise<ApiResponse<{ invite_url: string; access_token: string }>> {
  return postJson<{ invite_url: string; access_token: string }>(credentials, {
    recurso: 'admin',
    acao: 'rotate_token',
    row,
  });
}

/**
 * GET /?recurso=usuarios&escopo=admin - Returns all users (admin only)
 */
export async function fetchUsuarios(credentials: StoredCredentials): Promise<ApiResponse<Usuario[]>> {
  const url = `${buildApiUrl(credentials.deployment_id)}${buildQueryString({
    recurso: 'usuarios',
    token: credentials.access_token,
    escopo: 'admin',
  })}`;
  
  return fetchJson<Usuario[]>(url);
}
