// Application state management using Svelte 5 runes
// AC-1 through AC-6: Credential states, invitation handling, GET before rotation

import type {
  StoredCredentials,
  UserRole,
  EscalaItem,
  PedidoItem,
  MovimentacaoItem,
  AppState,
} from './types';
import {
  parseInvitationToken,
  cleanInvitationUrl,
  saveCredentials,
  loadCredentials,
  clearCredentials,
  hasValidCredentials,
  updateTokenAfterRotation,
  isRotationDue,
} from './credentials';
import {
  fetchEscala,
  fetchPedidos,
  fetchMovimentacoes,
  createPedido as apiCreatePedido,
  updatePedido as apiUpdatePedido,
  deletePedido as apiDeletePedido,
  createMovimentacao as apiCreateMovimentacao,
  updateMovimentacao as apiUpdateMovimentacao,
  deleteMovimentacao as apiDeleteMovimentacao,
  rotateAccessToken,
  isDefinitiveAuthError,
  isTransientError,
} from './api';

export class AppStore {
  // State
  credentials = $state<StoredCredentials | null>(null);
  role = $state<UserRole | null>(null);
  membroNome = $state<string | null>(null);
  isLoading = $state<boolean>(false);
  error = $state<string | null>(null);
  
  // Data
  escala = $state<EscalaItem[]>([]);
  pedidos = $state<PedidoItem[]>([]);
  movimentacoes = $state<MovimentacaoItem[]>([]);
  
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
  
  get canRotate(): boolean {
    return this.isAuthenticated && this.credentials !== null && isRotationDue(this.credentials);
  }
  
  // Initialize app - check for invitation or saved credentials
  async initialize(): Promise<void> {
    this.isLoading = true;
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
        await this.loadDataAndRotate();
      }
    } catch (err) {
      console.error('Initialization error:', err);
      this.handleError(err);
    } finally {
      this.isLoading = false;
    }
  }
  
  // Load data (escala, pedidos, movimentacoes) then rotate if due
  // AC-3: GET/render before rotation
  // AC-4: 30-minute rotation cadence
  async loadDataAndRotate(): Promise<void> {
    if (!this.credentials) return;
    
    this.isLoading = true;
    this.error = null;
    
    try {
      // Fetch escala first to determine role
      const escalaResponse = await fetchEscala(this.credentials);
      
      if (!escalaResponse.ok) {
        if (isDefinitiveAuthError(escalaResponse)) {
          // Definitive auth failure - clear credentials
          clearCredentials();
          this.credentials = null;
          this.role = null;
          this.membroNome = null;
          this.error = 'Credenciais inválidas ou revogadas. Por favor, solicite um novo convite.';
          return;
        } else {
          // Transient error - keep credentials, show retry
          throw new Error(escalaResponse.error || 'Erro ao carregar escala');
        }
      }
      
      // Update role and member name from response
      this.membroNome = escalaResponse.membro || null;
      this.role = escalaResponse.suporte === true ? 'support' : 'member';
      this.escala = escalaResponse.data || [];
      
      // Fetch role-specific data
      if (this.role === 'support') {
        const pedidosResponse = await fetchPedidos(this.credentials, { 
          requerente: this.membroNome || undefined 
        });
        if (!pedidosResponse.ok) {
          if (isDefinitiveAuthError(pedidosResponse)) {
            clearCredentials();
            this.credentials = null;
            this.role = null;
            this.membroNome = null;
            this.error = 'Credenciais inválidas ou revogadas. Por favor, solicite um novo convite.';
            return;
          }
          throw new Error(pedidosResponse.error || 'Erro ao carregar seus pedidos');
        }
        this.pedidos = pedidosResponse.data || [];
      } else if (this.role === 'member') {
        const movResponse = await fetchMovimentacoes(this.credentials, { 
          nome: this.membroNome || undefined 
        });
        if (!movResponse.ok) {
          if (isDefinitiveAuthError(movResponse)) {
            clearCredentials();
            this.credentials = null;
            this.role = null;
            this.membroNome = null;
            this.error = 'Credenciais inválidas ou revogadas. Por favor, solicite um novo convite.';
            return;
          }
          throw new Error(movResponse.error || 'Erro ao carregar suas movimentações');
        }
        this.movimentacoes = movResponse.data || [];
      }
      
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
    }
  }
  
  // Perform token rotation after data load
  // AC-5: Save replacement token and handle retry
  async performRotation(): Promise<void> {
    if (!this.credentials || !this.canRotate) return;
    
    try {
      const rotationResponse = await rotateAccessToken(this.credentials);
      
      if (rotationResponse.ok && rotationResponse.access_token) {
        // Save new token
        this.credentials = updateTokenAfterRotation(this.credentials, rotationResponse.access_token);
        saveCredentials(this.credentials);
      } else if (!rotationResponse.ok) {
        // Rotation failed - check if it's a retry case
        if (rotationResponse.code === 'TOKEN_ROTATION_BUSY' || rotationResponse.rotated === false) {
          // Retry case - token was already rotated, fetch current from cache
          // The response should still have the current token
          if (rotationResponse.access_token) {
            this.credentials = updateTokenAfterRotation(this.credentials, rotationResponse.access_token);
            saveCredentials(this.credentials);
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
    clearCredentials();
    this.credentials = null;
    this.role = null;
    this.membroNome = null;
    this.escala = [];
    this.pedidos = [];
    this.movimentacoes = [];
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
    if (!this.credentials || !this.membroNome) return false;
    
    this.isLoading = true;
    try {
      const result = await apiCreatePedido(this.credentials, {
        Data: pedido.Data,
        Requerente: this.membroNome,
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
      this.isLoading = false;
    }
  }
  
  async updatePedido(row: number, pedido: Partial<PedidoItem>): Promise<boolean> {
    if (!this.credentials) return false;
    
    this.isLoading = true;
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
      this.isLoading = false;
    }
  }
  
  async deletePedido(row: number): Promise<boolean> {
    if (!this.credentials) return false;
    
    this.isLoading = true;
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
      this.isLoading = false;
    }
  }
  
  // Movimentação actions (member only)
  async createMovimentacao(mov: Omit<MovimentacaoItem, 'row' | 'Nome'>): Promise<boolean> {
    if (!this.credentials || !this.membroNome) return false;
    
    this.isLoading = true;
    try {
      const result = await apiCreateMovimentacao(this.credentials, {
        Origem: mov.Origem,
        Destino: mov.Destino,
      });
      
      if (result.ok) {
        await this.loadDataAndRotate();
        this.showMovimentacaoForm = false;
        return true;
      } else {
        this.error = result.error || 'Erro ao criar movimentação';
        return false;
      }
    } catch (err) {
      this.handleError(err);
      return false;
    } finally {
      this.isLoading = false;
    }
  }
  
  async updateMovimentacao(row: number, mov: Partial<MovimentacaoItem>): Promise<boolean> {
    if (!this.credentials) return false;
    
    this.isLoading = true;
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
      this.isLoading = false;
    }
  }
  
  async deleteMovimentacao(row: number): Promise<boolean> {
    if (!this.credentials) return false;
    
    this.isLoading = true;
    try {
      const result = await apiDeleteMovimentacao(this.credentials, row);
      
      if (result.ok) {
        await this.loadDataAndRotate();
        return true;
      } else {
        this.error = result.error || 'Erro ao excluir movimentação';
        return false;
      }
    } catch (err) {
      this.handleError(err);
      return false;
    } finally {
      this.isLoading = false;
    }
  }
}

// Singleton instance
export const appStore = new AppStore();
