// API Types based on swagger.yml and backend contracts

export interface Usuario {
  Nome: string;
  Contato?: string;
  Sexo?: string;
  Contagem?: number;
  Escalado: boolean;
  Admin?: boolean;
  Time?: string;
  'Nome Completo'?: string;
  'Access Token': string;
  Desativado?: boolean;
}

export interface EscalaItem {
  Tipo: string;
  Data: string; // YYYY-MM-DD
  'Mulher 1'?: string;
  'Mulher 2'?: string;
  'Homem 1'?: string;
  'Homem 2'?: string;
  quantidade_nomes: number;
  row?: number;
}

export interface PedidoItem {
  Data: string; // YYYY-MM-DD
  Requerente: string;
  Evento: string;
  Recorrência: string; // canonical with accent
  Recorrencia?: string; // alias without accent
  Tamanho: number;
  row?: number;
}

export interface MovimentacaoItem {
  Nome: string;
  Origem: string; // Tipo:YYYY-MM-DD format
  Destino: string; // Tipo:YYYY-MM-DD format
  row?: number;
}

export interface MatchingMovimentacaoItem extends MovimentacaoItem {
  row: number;
}

export interface ScheduleRef {
  Tipo: string;
  Data: string; // YYYY-MM-DD
}

export interface ApiResponse<T = unknown> {
  status: number;
  ok: boolean;
  error?: string;
  code?: string;
  recurso?: string;
  acao?: string;
  count?: number;
  data?: T;
  items?: T[];
  membro?: string;
  suporte?: boolean;
  message?: string;
  item?: T;
  solicitadoPor?: string;
  deletedRows?: number[];
  rotated?: boolean;
  access_token?: string;
  deployment_id?: string;
  deployment_url?: string;
  deployment_target?: string;
  has_deployment?: boolean;
  endpoints?: {
    get: string[];
    post: string[];
  };
}

export interface CreatePedidoRequest {
  recurso: 'pedido' | 'pedidos';
  token?: string;
  Data: string;
  Requerente: string;
  Evento: string;
  Recorrência: string;
  Tamanho: number;
}

export interface CreateMovimentacaoRequest {
  recurso: 'movimentacao' | 'movimentacoes';
  token?: string;
  access_token?: string;
  Origem: string; // Tipo:YYYY-MM-DD
  Destino: string; // Tipo:YYYY-MM-DD
}

export interface BatchCreateMovimentacoesRequest {
  recurso: 'movimentacao' | 'movimentacoes';
  acao?: 'create';
  items: Array<Pick<CreateMovimentacaoRequest, 'Origem' | 'Destino'>>;
}

export interface BatchCreatePedidosRequest {
  recurso: 'pedido' | 'pedidos';
  acao?: 'create';
  items: Array<Pick<CreatePedidoRequest, 'Data' | 'Evento' | 'Recorrência' | 'Tamanho'>>;
}

export interface BatchDeleteRequest {
  recurso: 'pedido' | 'pedidos' | 'movimentacao' | 'movimentacoes';
  acao: 'delete';
  token?: string;
  access_token?: string;
  rows: number[];
}

export interface RotateAccessTokenRequest {
  recurso: 'auth';
  acao: 'rotate';
  token: string;
}

export interface StoredCredentials {
  deployment_id: string;
  access_token: string;
  access_token_rotated_at: string; // ISO timestamp
}

export type UserRole = 'support' | 'member' | 'admin';

export interface AppState {
  credentials: StoredCredentials | null;
  role: UserRole | null;
  membroNome: string | null;
  isLoading: boolean;
  error: string | null;
}
