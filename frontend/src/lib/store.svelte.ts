// Application state management using Svelte 5 runes
// AC-1 through AC-6: Credential states, invitation handling, GET before rotation

import type {
  StoredCredentials,
  UserRole,
  EscalaItem,
  PedidoItem,
  MovimentacaoItem,
  MatchingMovimentacaoItem,
  Usuario,
} from './types';
import {
  parseInvitationToken,
  cleanInvitationUrl,
  saveCredentials,
  loadCredentials,
  clearCredentials,
  hasValidCredentials,
  isValidDeploymentTarget,
  updateTokenAfterRotation,
  isRotationDue,
} from './credentials';
import {
  fetchEscala,
  fetchPedidos,
  fetchMovimentacoes,
  fetchUsuarios,
  fetchDeployment,
  createPedido as apiCreatePedido,
  updatePedido as apiUpdatePedido,
  deletePedido as apiDeletePedido,
  createMovimentacoes as apiCreateMovimentacoes,
  fetchMatchingMovimentacoes,
  acceptMatchingMovimentacao as apiAcceptMatchingMovimentacao,
  deleteMovimentacoes as apiDeleteMovimentacoes,
  updateMovimentacao as apiUpdateMovimentacao,
  rotateAccessToken as apiRotateAccessToken,
  postAdmin as apiPostAdmin,
  isDefinitiveAuthError,
  isTransientError,
} from './api';

const SESSION_VIEW_CACHE_PREFIX = 'escala:view:v2:';

interface SessionViewCache {
  version: 2;
  role: UserRole;
  usuarioNome: string;
  escala: EscalaItem[];
  pedidos: PedidoItem[];
  movimentacoes: MovimentacaoItem[];
  incomingMovimentacoes?: MatchingMovimentacaoItem[];
  savedAt: string;
}

function hashCredentialPair(credentials: StoredCredentials): string {
  const value = `${credentials.deployment_id}\u0000${credentials.access_token}`;
  let first = 2166136261;
  let second = 0x9e3779b9;

  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    first = Math.imul(first ^ code, 16777619);
    second = Math.imul(second ^ code, 2246822519);
  }

  return `${(first >>> 0).toString(36)}-${(second >>> 0).toString(36)}`;
}

function getSessionViewCacheKey(credentials: StoredCredentials): string {
  return SESSION_VIEW_CACHE_PREFIX + hashCredentialPair(credentials);
}

function readSessionViewCache(credentials: StoredCredentials): SessionViewCache | null {
  if (typeof window === 'undefined') return null;

  try {
    const value = sessionStorage.getItem(getSessionViewCacheKey(credentials));
    if (!value) return null;

    const parsed: unknown = JSON.parse(value);
    if (!parsed || typeof parsed !== 'object') return null;

    const cache = parsed as Partial<SessionViewCache>;
    if (
      cache.version !== 2 ||
      (cache.role !== 'support' && cache.role !== 'member') ||
      typeof cache.usuarioNome !== 'string' ||
      !Array.isArray(cache.escala) ||
      !Array.isArray(cache.pedidos) ||
      !Array.isArray(cache.movimentacoes) ||
      (cache.incomingMovimentacoes !== undefined && !Array.isArray(cache.incomingMovimentacoes))
    ) {
      return null;
    }

    return cache as SessionViewCache;
  } catch {
    return null;
  }
}

function writeSessionViewCache(credentials: StoredCredentials, cache: Omit<SessionViewCache, 'savedAt'>): void {
  if (typeof window === 'undefined') return;

  try {
    sessionStorage.setItem(
      getSessionViewCacheKey(credentials),
      JSON.stringify({ ...cache, savedAt: new Date().toISOString() }),
    );
  } catch {
    // Session storage is a convenience cache. Keep the in-memory view if
    // storage is unavailable or full.
  }
}

function clearSessionViewCaches(): void {
  if (typeof window === 'undefined') return;

  try {
    for (let index = sessionStorage.length - 1; index >= 0; index -= 1) {
      const key = sessionStorage.key(index);
      if (key?.startsWith(SESSION_VIEW_CACHE_PREFIX)) sessionStorage.removeItem(key);
    }
  } catch {
    // Logout should still clear the in-memory and localStorage credentials.
  }
}

export class AppStore {
  // State
  credentials = $state<StoredCredentials | null>(null);
  role = $state<UserRole | null>(null);
  usuarioNome = $state<string | null>(null);
  isLoading = $state<boolean>(false);
  isSyncing = $state<boolean>(false);
  error = $state<string | null>(null);
  
  // Data
  escala = $state<EscalaItem[]>([]);
  pedidos = $state<PedidoItem[]>([]);
  movimentacoes = $state<MovimentacaoItem[]>([]);
  incomingMovimentacoes = $state<MatchingMovimentacaoItem[]>([]);
  _usuarios = $state<Usuario[]>([]);
  
  // UI state
  showPedidoForm = $state<boolean>(false);
  editingPedido = $state<PedidoItem | null>(null);
  showMovimentacaoForm = $state<boolean>(false);
  editingMovimentacao = $state<MovimentacaoItem | null>(null);
  
  // Computed
  get isAuthenticated(): boolean {
    return hasValidCredentials(this.credentials);
  }
  
  get isSupport(): boolean {
    return this.role === 'support';
  }
  
  get isMember(): boolean {
    return this.role === 'member';
  }

  get usuarios() {
    return this._usuarios;
  }
  
  get canRotate(): boolean {
    return this.isAuthenticated && this.credentials !== null && isRotationDue(this.credentials);
  }

  private saveCurrentViewCache(): void {
    if (!this.credentials || !this.role || !this.usuarioNome) return;

    writeSessionViewCache(this.credentials, {
      version: 2,
      role: this.role,
      usuarioNome: this.usuarioNome,
      escala: this.escala,
      pedidos: this.pedidos,
      movimentacoes: this.movimentacoes,
      incomingMovimentacoes: this.incomingMovimentacoes,
    });
  }

  private beginDataAction(): void {
    if (this.role) {
      this.isLoading = false;
      this.isSyncing = true;
    } else {
      this.isLoading = true;
    }
  }

  private endDataAction(): void {
    this.isLoading = false;
    this.isSyncing = false;
  }
  
  // Initialize app - check for invitation or saved credentials
  async initialize(): Promise<void> {
    this.beginDataAction();
    this.isSyncing = false;
    this.error = null;
    
    try {
      // Check for invitation token in URL
      if (typeof window !== 'undefined') {
        const urlParams = new URLSearchParams(window.location.search);
        const tokenParam = urlParams.get('token');
        
        if (tokenParam) {
          const parsed = parseInvitationToken(tokenParam);
          if (parsed) {
            // Save credentials and clean URL
            const credentials: StoredCredentials = {
              ...parsed,
              access_token_rotated_at: new Date().toISOString(),
            };
            saveCredentials(credentials);
            cleanInvitationUrl();
            this.credentials = credentials;
          } else {
            // Invalid invitation token
            this.error = 'Link de convite inválido. Solicite um novo convite ao administrador.';
            clearCredentials();
            clearSessionViewCaches();
            this.incomingMovimentacoes = [];
            this.isLoading = false;
            return;
          }
        }
      }
      
      // Load saved credentials if no invitation
      if (!this.credentials) {
        const saved = loadCredentials();
        if (saved) {
          this.credentials = saved;
        }
      }
      
      // If we have credentials, load data
      if (this.credentials) {
        const cachedView = readSessionViewCache(this.credentials);
        if (cachedView) {
          this.role = cachedView.role;
          this.usuarioNome = cachedView.usuarioNome;
          this.escala = cachedView.escala;
          this.pedidos = cachedView.pedidos;
          this.movimentacoes = cachedView.movimentacoes;
          this.incomingMovimentacoes = cachedView.incomingMovimentacoes || [];
          // Render the last session immediately, then refresh it in the background.
          this.isLoading = false;
        }
        await this.loadDataAndRotate();
      }
    } catch (err) {
      console.error('Initialization error:', err);
      this.handleError(err);
    } finally {
      this.endDataAction();
    }
  }
  
  // Load data (escala, pedidos, movimentacoes) then rotate if due
  // AC-3: GET/render before rotation
  // AC-4: 30-minute rotation cadence
  async loadDataAndRotate(): Promise<void> {
    if (!this.credentials) return;

    const hasViewToKeepVisible = this.role !== null;
    if (hasViewToKeepVisible) {
      this.isLoading = false;
      this.isSyncing = true;
    } else {
      this.isLoading = true;
      this.isSyncing = false;
    }
    this.error = null;
    
    try {
      // Fetch escala first to determine role
      const escalaResponse = await fetchEscala(this.credentials);
      
      if (!escalaResponse.ok) {
        if (isDefinitiveAuthError(escalaResponse)) {
          // Definitive auth failure - clear credentials
          clearCredentials();
          clearSessionViewCaches();
          this.credentials = null;
          this.role = null;
          this.usuarioNome = null;
          this.escala = [];
          this.pedidos = [];
          this.movimentacoes = [];
          this.incomingMovimentacoes = [];
          this.error = 'Credenciais inválidas ou revogadas. Por favor, solicite um novo convite.';
          return;
        } else {
          // Transient error - keep credentials, show retry
          throw new Error(escalaResponse.error || 'Erro ao carregar escala');
        }
      }
      
      // Update role and member name from response
      this.usuarioNome = (escalaResponse as any).usuario || escalaResponse.membro || null;
      this.role = (escalaResponse as any).admin === true
        ? 'admin'
        : ((escalaResponse as any).escalado === true ? 'member' : 'support');
      this.escala = escalaResponse.data || [];
      
      // Fetch role-specific data
      if (this.role === 'admin') {
        const [pedidosResponse, movResponse, usuariosResponse] = await Promise.all([
          fetchPedidos(this.credentials, { escopo: 'admin' } as any),
          fetchMovimentacoes(this.credentials, { escopo: 'admin' } as any),
          fetchUsuarios(this.credentials),
        ]);
        if (!pedidosResponse.ok) throw new Error(pedidosResponse.error || 'Erro ao carregar pedidos');
        if (!movResponse.ok) throw new Error(movResponse.error || 'Erro ao carregar movimentações');
        if (!usuariosResponse.ok) throw new Error(usuariosResponse.error || 'Erro ao carregar usuários');
        this.pedidos = pedidosResponse.data || [];
        this.movimentacoes = movResponse.data || [];
        this.incomingMovimentacoes = [];
        this._usuarios = usuariosResponse.data || [];
      } else if (this.role === 'support') {
        const pedidosResponse = await fetchPedidos(this.credentials, { 
          requerente: this.usuarioNome || undefined 
        });
        if (!pedidosResponse.ok) {
          if (isDefinitiveAuthError(pedidosResponse)) {
            clearCredentials();
            clearSessionViewCaches();
            this.credentials = null;
            this.role = null;
            this.usuarioNome = null;
            this.escala = [];
            this.pedidos = [];
            this.movimentacoes = [];
            this.incomingMovimentacoes = [];
            this.error = 'Credenciais inválidas ou revogadas. Por favor, solicite um novo convite.';
            return;
          }
          throw new Error(pedidosResponse.error || 'Erro ao carregar seus pedidos');
        }
        this.pedidos = pedidosResponse.data || [];
        this.movimentacoes = [];
        this.incomingMovimentacoes = [];
      } else if (this.role === 'member') {
        const [movResponse, incomingResponse] = await Promise.all([
          fetchMovimentacoes(this.credentials, {
            nome: this.usuarioNome || undefined,
          }),
          fetchMatchingMovimentacoes(this.credentials),
        ]);
        if (!movResponse.ok) {
          if (isDefinitiveAuthError(movResponse)) {
            clearCredentials();
            clearSessionViewCaches();
            this.credentials = null;
            this.role = null;
            this.usuarioNome = null;
            this.escala = [];
            this.pedidos = [];
            this.movimentacoes = [];
            this.incomingMovimentacoes = [];
            this.error = 'Credenciais inválidas ou revogadas. Por favor, solicite um novo convite.';
            return;
          }
          throw new Error(movResponse.error || 'Erro ao carregar suas movimentações');
        }
        if (!incomingResponse.ok) {
          if (isDefinitiveAuthError(incomingResponse)) {
            clearCredentials();
            clearSessionViewCaches();
            this.credentials = null;
            this.role = null;
            this.usuarioNome = null;
            this.escala = [];
            this.pedidos = [];
            this.movimentacoes = [];
            this.incomingMovimentacoes = [];
            this.error = 'Credenciais inválidas ou revogadas. Por favor, solicite um novo convite.';
            return;
          }
          throw new Error(incomingResponse.error || 'Erro ao carregar solicitações compatíveis');
        }
        this.movimentacoes = movResponse.data || [];
        this.incomingMovimentacoes = incomingResponse.data || [];
        this.pedidos = [];
      }

      this.saveCurrentViewCache();

      // If the backend reports a newer/current deployment URL, switch to it.
      // This keeps existing installs working after a new Apps Script deployment.
      await this.refreshDeploymentIfNeeded();
      
      // AC-3/AC-4: Only rotate AFTER successful data load and UI update
      // The UI will update reactively, then we check rotation
      if (this.canRotate) {
        // Small delay to ensure UI has rendered
        setTimeout(() => this.performRotation(), 100);
      }
    } catch (err) {
      this.handleError(err);
    } finally {
      this.isLoading = false;
      this.isSyncing = false;
    }
  }

  private async refreshDeploymentIfNeeded(): Promise<void> {
    if (!this.credentials) return;

    try {
      const result = await fetchDeployment(this.credentials);
      if (!result.ok) return;

      const nextDeployment = [result.deployment_id, result.deployment_url]
        .map((value) => String(value || '').trim())
        .find(isValidDeploymentTarget) || '';
      if (!nextDeployment || nextDeployment === this.credentials.deployment_id) return;

      const previous = this.credentials;
      this.credentials = { ...previous, deployment_id: nextDeployment };
      saveCredentials(this.credentials);

      // Migrate the session cache key from the old deployment to the new one.
      try {
        if (typeof window !== 'undefined') {
          const previousKey = getSessionViewCacheKey(previous);
          const nextKey = getSessionViewCacheKey(this.credentials);
          const previousValue = sessionStorage.getItem(previousKey);
          if (previousValue && !sessionStorage.getItem(nextKey)) {
            sessionStorage.setItem(nextKey, previousValue);
          }
          sessionStorage.removeItem(previousKey);
        }
      } catch {
        // Cache migration is best-effort.
      }

      this.saveCurrentViewCache();
    } catch {
      // Keep the current deployment on transient failures.
    }
  }
  
  // Perform token rotation after data load
  // AC-5: Save replacement token and handle retry
  async performRotation(): Promise<void> {
    if (!this.credentials || !this.canRotate) return;
    
    try {
      const rotationResponse = await apiRotateAccessToken(this.credentials);
      
      if (rotationResponse.ok && rotationResponse.access_token) {
        // Save new token
        this.credentials = updateTokenAfterRotation(this.credentials, rotationResponse.access_token);
        saveCredentials(this.credentials);
        this.saveCurrentViewCache();
      } else if (!rotationResponse.ok) {
        // Rotation failed - check if it's a retry case
        if (rotationResponse.code === 'TOKEN_ROTATION_BUSY' || rotationResponse.rotated === false) {
          // Retry case - token was already rotated, fetch current from cache
          // The response should still have the current token
          if (rotationResponse.access_token) {
            this.credentials = updateTokenAfterRotation(this.credentials, rotationResponse.access_token);
            saveCredentials(this.credentials);
            this.saveCurrentViewCache();
          }
        } else {
          console.warn('Token rotation failed:', rotationResponse.error);
          // Don't clear credentials on rotation failure - token still valid
        }
      }
    } catch (err) {
      console.warn('Token rotation error:', err);
      // Don't clear credentials on rotation failure
    }
  }
  
  // Retry data load (for transient errors)
  async retry(): Promise<void> {
    if (!this.credentials) return;
    await this.loadDataAndRotate();
  }
  
  // Disconnect/clear session
  disconnect(): void {
    clearSessionViewCaches();
    clearCredentials();
    this.credentials = null;
    this.role = null;
    this.usuarioNome = null;
    this.isLoading = false;
    this.isSyncing = false;
    this.escala = [];
    this.pedidos = [];
    this.movimentacoes = [];
    this.incomingMovimentacoes = [];
    this.error = null;
  }
  
  // Error handling - distinguishes definitive vs transient failures
  // AC-6: Invalid-credential vs transient-failure behavior
  private handleError(err: unknown): void {
    if (isTransientError(err)) {
      this.error = 'Erro de conexão. Verifique sua internet e tente novamente.';
    } else if (err instanceof Error) {
      this.error = err.message;
    } else {
      this.error = 'Erro desconhecido. Tente novamente.';
    }
  }
  
  // Pedido actions (support only)
  async createPedido(pedido: Omit<PedidoItem, 'row'>): Promise<boolean> {
    if (!this.credentials || !this.usuarioNome) return false;
    
    this.beginDataAction();
    try {
      const result = await apiCreatePedido(this.credentials, {
        Data: pedido.Data,
        Requerente: this.usuarioNome,
        Evento: pedido.Evento,
        Recorrência: pedido.Recorrência,
        Tamanho: pedido.Tamanho,
      });
      
      if (result.ok) {
        await this.loadDataAndRotate(); // Refresh data
        this.showPedidoForm = false;
        return true;
      } else {
        this.error = result.error || 'Erro ao criar pedido';
        return false;
      }
    } catch (err) {
      this.handleError(err);
      return false;
    } finally {
      this.endDataAction();
    }
  }
  
  async updatePedido(row: number, pedido: Partial<PedidoItem>): Promise<boolean> {
    if (!this.credentials) return false;
    
    this.beginDataAction();
    try {
      const result = await apiUpdatePedido(this.credentials, row, pedido);
      
      if (result.ok) {
        await this.loadDataAndRotate();
        this.editingPedido = null;
        return true;
      } else {
        this.error = result.error || 'Erro ao atualizar pedido';
        return false;
      }
    } catch (err) {
      this.handleError(err);
      return false;
    } finally {
      this.endDataAction();
    }
  }
  
  async deletePedido(row: number): Promise<boolean> {
    if (!this.credentials) return false;
    
    this.beginDataAction();
    try {
      const result = await apiDeletePedido(this.credentials, row);
      
      if (result.ok) {
        await this.loadDataAndRotate();
        return true;
      } else {
        this.error = result.error || 'Erro ao excluir pedido';
        return false;
      }
    } catch (err) {
      this.handleError(err);
      return false;
    } finally {
      this.endDataAction();
    }
  }
  
  // Movimentação actions (member only)
  async createMovimentacao(mov: Omit<MovimentacaoItem, 'row' | 'Nome'>): Promise<boolean> {
    return (await this.createMovimentacoes([mov])) === 1;
  }

  /**
   * Create multiple destinations for the same schedule origin in one request.
   * Returns the number of destinations that ended up recorded.
   */
  async createMovimentacoes(
    movements: Array<Omit<MovimentacaoItem, 'row' | 'Nome'>>,
  ): Promise<number> {
    if (!this.credentials || !this.usuarioNome || movements.length === 0) return 0;

    const pending = movements.filter(
      (movement) =>
        !this.movimentacoes.some(
          (existing) =>
            existing.Origem === movement.Origem && existing.Destino === movement.Destino,
        ),
    );
    if (pending.length === 0) return movements.length;

    this.beginDataAction();
    this.error = null;
    try {
      const result = await apiCreateMovimentacoes(this.credentials, pending);
      if (result.ok) {
        await this.loadDataAndRotate();
        return movements.length;
      }

      const failureMessage = result.error || 'Erro ao criar movimentação';
      await this.loadDataAndRotate();
      this.error = failureMessage;
      const recorded = movements.filter((movement) =>
        this.movimentacoes.some(
          (existing) =>
            existing.Origem === movement.Origem && existing.Destino === movement.Destino,
        ),
      ).length;
      return recorded;
    } catch (err) {
      this.handleError(err);
      const failureMessage = this.error || 'Erro ao criar movimentação';
      await this.loadDataAndRotate();
      this.error = failureMessage;
      const recorded = movements.filter((movement) =>
        this.movimentacoes.some(
          (existing) =>
            existing.Origem === movement.Origem && existing.Destino === movement.Destino,
        ),
      ).length;
      return recorded;
    } finally {
      this.endDataAction();
    }
  }

  async acceptMatchingMovimentacao(
    movement: MatchingMovimentacaoItem,
  ): Promise<boolean> {
    if (!this.credentials) return false;

    this.beginDataAction();
    this.error = null;
    try {
      const result = await apiAcceptMatchingMovimentacao(this.credentials, movement);
      if (result.ok) {
        await this.loadDataAndRotate();
        return true;
      }

      const failureMessage = result.error || 'Não foi possível aceitar a troca';
      await this.loadDataAndRotate();
      this.error = failureMessage;
      return false;
    } catch (err) {
      this.handleError(err);
      const failureMessage = this.error || 'Não foi possível aceitar a troca';
      await this.loadDataAndRotate();
      this.error = failureMessage;
      return false;
    } finally {
      this.endDataAction();
    }
  }
  
  async updateMovimentacao(row: number, mov: Partial<MovimentacaoItem>): Promise<boolean> {
    if (!this.credentials) return false;
    
    this.beginDataAction();
    try {
      const result = await apiUpdateMovimentacao(this.credentials, row, mov);
      
      if (result.ok) {
        await this.loadDataAndRotate();
        this.editingMovimentacao = null;
        return true;
      } else {
        this.error = result.error || 'Erro ao atualizar movimentação';
        return false;
      }
    } catch (err) {
      this.handleError(err);
      return false;
    } finally {
      this.endDataAction();
    }
  }
  
  async deleteMovimentacao(row: number): Promise<boolean> {
    return (await this.deleteMovimentacoes([row])) === 1;
  }

  /**
   * Delete multiple rows in one request. Refresh after the write to confirm.
   */
  async deleteMovimentacoes(rows: number[]): Promise<number> {
    if (!this.credentials || rows.length === 0) return 0;

    const orderedRows = Array.from(new Set(rows)).sort((a, b) => b - a);
    if (orderedRows.some((row) => !Number.isInteger(row) || row < 2)) {
      this.error = 'Não foi possível identificar as solicitações para cancelar.';
      return 0;
    }

    this.beginDataAction();
    this.error = null;
    try {
      const result = await apiDeleteMovimentacoes(this.credentials, orderedRows);
      if (result.ok) {
        await this.loadDataAndRotate();
        return orderedRows.length;
      }

      const failureMessage = result.error || 'Erro ao excluir movimentação';
      await this.loadDataAndRotate();
      this.error = failureMessage;
      const remaining = orderedRows.filter((row) =>
        this.movimentacoes.some((movement) => movement.row === row),
      ).length;
      return orderedRows.length - remaining;
    } catch (err) {
      this.handleError(err);
      const failureMessage = this.error || 'Erro ao excluir movimentação';
      await this.loadDataAndRotate();
      this.error = failureMessage;
      const remaining = orderedRows.filter((row) =>
        this.movimentacoes.some((movement) => movement.row === row),
      ).length;
      return orderedRows.length - remaining;
    } finally {
      this.endDataAction();
    }
  }

  async adminApprovePedido(row: number): Promise<boolean> {
    if (!this.credentials) return false;
    this.beginDataAction();
    try {
      const result = await apiPostAdmin(this.credentials, { acao: 'approve_pedido', row });
      if (result.ok) { await this.loadDataAndRotate(); return true; }
      this.error = result.error || 'Erro ao aprovar pedido';
      return false;
    } catch (err) { this.handleError(err); return false; }
    finally { this.endDataAction(); }
  }

  async adminRejectPedido(row: number): Promise<boolean> {
    if (!this.credentials) return false;
    this.beginDataAction();
    try {
      const result = await apiPostAdmin(this.credentials, { acao: 'reject_pedido', row });
      if (result.ok) { await this.loadDataAndRotate(); return true; }
      this.error = result.error || 'Erro ao rejeitar pedido';
      return false;
    } catch (err) { this.handleError(err); return false; }
    finally { this.endDataAction(); }
  }

  async adminApproveMovimentacao(row: number): Promise<boolean> {
    if (!this.credentials) return false;
    this.beginDataAction();
    try {
      const result = await apiPostAdmin(this.credentials, { acao: 'approve_movimentacao', row });
      if (result.ok) { await this.loadDataAndRotate(); return true; }
      this.error = result.error || 'Erro ao aprovar movimentação';
      return false;
    } catch (err) { this.handleError(err); return false; }
    finally { this.endDataAction(); }
  }

  async adminRejectMovimentacao(row: number): Promise<boolean> {
    if (!this.credentials) return false;
    this.beginDataAction();
    try {
      const result = await apiPostAdmin(this.credentials, { acao: 'reject_movimentacao', row });
      if (result.ok) { await this.loadDataAndRotate(); return true; }
      this.error = result.error || 'Erro ao rejeitar movimentação';
      return false;
    } catch (err) { this.handleError(err); return false; }
    finally { this.endDataAction(); }
  }
}

// Singleton instance
export const appStore = new AppStore();
