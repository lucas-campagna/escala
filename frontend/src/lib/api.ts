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
 */
async function fetchJson<T>(url: string, options?: RequestInit): Promise<ApiResponse<T>> {
  const response = await fetch(url, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...options?.headers,
    },
  });
  
  const data = await response.json();
  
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
 * POST create pedido
 */
export async function createPedido(credentials: StoredCredentials, pedido: Omit<CreatePedidoRequest, 'recurso'>): Promise<ApiResponse<PedidoItem>> {
  const url = buildApiUrl(credentials.deployment_id);
  const body: CreatePedidoRequest = {
    recurso: 'pedido',
    ...pedido,
  };
  
  return fetchJson<PedidoItem>(url, {
    method: 'POST',
    body: JSON.stringify(body),
  });
}

/**
 * POST update pedido
 */
export async function updatePedido(credentials: StoredCredentials, row: number, pedido: Partial<PedidoItem>): Promise<ApiResponse<PedidoItem>> {
  const url = buildApiUrl(credentials.deployment_id);
  const body = {
    recurso: 'pedido',
    acao: 'update',
    row,
    ...pedido,
  };
  
  return fetchJson<PedidoItem>(url, {
    method: 'POST',
    body: JSON.stringify(body),
  });
}

/**
 * POST delete pedido
 */
export async function deletePedido(credentials: StoredCredentials, row: number): Promise<ApiResponse<{ deletedRow: number }>> {
  const url = buildApiUrl(credentials.deployment_id);
  const body = {
    recurso: 'pedido',
    acao: 'delete',
    row,
  };
  
  return fetchJson<{ deletedRow: number }>(url, {
    method: 'POST',
    body: JSON.stringify(body),
  });
}

/**
 * POST create movimentação
 */
export async function createMovimentacao(credentials: StoredCredentials, mov: Omit<CreateMovimentacaoRequest, 'recurso' | 'token' | 'access_token'>): Promise<ApiResponse<MovimentacaoItem>> {
  const url = buildApiUrl(credentials.deployment_id);
  const body: CreateMovimentacaoRequest = {
    recurso: 'movimentacao',
    token: credentials.access_token,
    ...mov,
  };
  
  return fetchJson<MovimentacaoItem>(url, {
    method: 'POST',
    body: JSON.stringify(body),
  });
}

/**
 * POST update movimentação
 */
export async function updateMovimentacao(credentials: StoredCredentials, row: number, mov: Partial<MovimentacaoItem>): Promise<ApiResponse<MovimentacaoItem>> {
  const url = buildApiUrl(credentials.deployment_id);
  const body = {
    recurso: 'movimentacao',
    acao: 'update',
    row,
    token: credentials.access_token,
    ...mov,
  };
  
  return fetchJson<MovimentacaoItem>(url, {
    method: 'POST',
    body: JSON.stringify(body),
  });
}

/**
 * POST delete movimentação
 */
export async function deleteMovimentacao(credentials: StoredCredentials, row: number): Promise<ApiResponse<{ deletedRow: number }>> {
  const url = buildApiUrl(credentials.deployment_id);
  const body = {
    recurso: 'movimentacao',
    acao: 'delete',
    row,
    token: credentials.access_token,
  };
  
  return fetchJson<{ deletedRow: number }>(url, {
    method: 'POST',
    body: JSON.stringify(body),
  });
}

/**
 * POST rotate access token
 * AC-3: Rotation happens after successful GET and UI update
 * AC-5: Save replacement token and handle retry
 */
export async function rotateAccessToken(credentials: StoredCredentials): Promise<ApiResponse<{ rotated: boolean; access_token: string }>> {
  const url = buildApiUrl(credentials.deployment_id);
  const body: RotateAccessTokenRequest = {
    recurso: 'auth',
    acao: 'rotate',
    token: credentials.access_token,
  };
  
  return fetchJson<{ rotated: boolean; access_token: string }>(url, {
    method: 'POST',
    body: JSON.stringify(body),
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