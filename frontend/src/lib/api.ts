// API Client for Google Apps Script backend
// AC-3, AC-12: GET/render before rotation, browser-level API/CORS proof

import type {
  ApiResponse,
  EscalaItem,
  PedidoItem,
  MovimentacaoItem,
  CreatePedidoRequest,
  CreateMovimentacaoRequest,
  RotateAccessTokenRequest,
  StoredCredentials,
  Membro,
} from './types';
import { buildApiUrl } from './credentials';

/**
 * Generic fetch wrapper that handles Apps Script responses
 * Apps Script returns HTTP 200 even for application errors - must check `ok` and `status` in JSON body
 * 
 * CORS workaround for Google Apps Script Web Apps:
 * - GET requests work with CORS when deployed as "Anyone"
 * - POST requests must use 'text/plain' content-type to avoid preflight
 *   (Apps Script doesn't properly handle CORS preflight for application/json)
 */
async function fetchJson<T>(url: string, options?: RequestInit): Promise<ApiResponse<T>> {
  const isPost = options?.method === 'POST';
  
  const response = await fetch(url, {
    ...options,
    headers: {
      // Use text/plain for POST to avoid CORS preflight
      // Apps Script Web Apps accept text/plain and parse JSON from it
      'Content-Type': isPost ? 'text/plain;charset=utf-8' : 'application/json',
      ...options?.headers,
    },
  });
  
  const text = await response.text();
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    // If response isn't JSON, wrap it
    data = { ok: false, error: 'Resposta inválida do servidor', raw: text };
  }
  
  // Apps Script returns HTTP 200 for application errors too
  // The actual success/failure is in the JSON body's `ok` field
  return {
    ...data,
    status: response.status,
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
export async function fetchPedidos(credentials: StoredCredentials, filters?: { requerente?: string; data?: string }): Promise<ApiResponse<PedidoItem[]>> {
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
export async function fetchMovimentacoes(credentials: StoredCredentials, filters?: { nome?: string; origem?: string; destino?: string }): Promise<ApiResponse<MovimentacaoItem[]>> {
  const url = `${buildApiUrl(credentials.deployment_id)}${buildQueryString({
    recurso: 'movimentacoes',
    token: credentials.access_token,
    ...filters,
  })}`;
  
  return fetchJson<MovimentacaoItem[]>(url);
}

/**
 * POST helper for mutations - uses text/plain to avoid CORS preflight
 */
async function postJson<T>(credentials: StoredCredentials, body: Record<string, unknown>): Promise<ApiResponse<T>> {
  const url = buildApiUrl(credentials.deployment_id);
  
  return fetchJson<T>(url, {
    method: 'POST',
    body: JSON.stringify(body),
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