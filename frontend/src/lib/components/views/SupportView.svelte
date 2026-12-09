<script lang="ts">
  import { Calendar, Plus, Edit, Trash2, AlertCircle, CheckCircle, XCircle, Loader2, LogOut, User, Mail, Info } from 'lucide-svelte';
  import { Card, CardHeader, CardTitle, CardDescription, CardContent, CardFooter, Button, Input, Label, Select, Textarea, Badge, Alert, Separator, Dialog } from '../ui';
  import { appStore } from '../../store.svelte';
  import { format } from 'date-fns';
  
  const CONTACT_EMAIL = 'lucasprett129@gmail.com';
  
  // Form state
  let showForm = $state(false);
  let editingPedido = $derived(appStore.editingPedido);
  let formData = $state({
    Data: '',
    Evento: '',
    Recorrência: 'única',
    Tamanho: 1,
  });
  let formErrors = $state<Record<string, string>>({});
  let isSubmitting = $state(false);
  
  // Floating pill tooltip state
  let showPillTooltip = $state(false);
  
  // Recurrence options
  const recurrenceOptions = [
    { value: 'única', label: 'Única' },
    { value: 'semanal', label: 'Semanal' },
    { value: 'quinzenal', label: 'Quinzenal' },
    { value: 'mensal', label: 'Mensal' },
  ];
  
  // Format date for display (DD/MM/YYYY)
  function formatDateDisplay(dateStr: string): string {
    const [year, month, day] = dateStr.split('-');
    return `${day}/${month}/${year}`;
  }
  
  // Get today's date in YYYY-MM-DD
  function getToday(): string {
    const today = new Date();
    return today.toISOString().split('T')[0];
  }
  
  // Validate form
  function validateForm(): boolean {
    const errors: Record<string, string> = {};
    
    if (!formData.Data) {
      errors.Data = 'Data é obrigatória';
    }
    
    if (!formData.Evento.trim()) {
      errors.Evento = 'Evento é obrigatório';
    }
    
    if (!formData.Recorrência.trim()) {
      errors.Recorrência = 'Recorrência é obrigatória';
    }
    
    if (!formData.Tamanho || formData.Tamanho < 1) {
      errors.Tamanho = 'Tamanho deve ser um número positivo';
    }
    
    formErrors = errors;
    return Object.keys(errors).length === 0;
  }
  
  // Reset form
  function resetForm() {
    formData = {
      Data: getToday(),
      Evento: '',
      Recorrência: 'única',
      Tamanho: 1,
    };
    formErrors = {};
  }
  
  // Open create form
  function openCreateForm() {
    resetForm();
    appStore.editingPedido = null;
    showForm = true;
  }
  
  // Open edit form
  function openEditForm(pedido: typeof appStore.pedidos[0]) {
    formData = {
      Data: pedido.Data,
      Evento: pedido.Evento,
      Recorrência: pedido.Recorrência || pedido.Recorrencia || 'única',
      Tamanho: pedido.Tamanho,
    };
    appStore.editingPedido = pedido;
    showForm = true;
  }
  
  // Close form
  function closeForm() {
    showForm = false;
    appStore.editingPedido = null;
    resetForm();
  }
  
  // Handle submit
  async function handleSubmit() {
    if (!validateForm()) return;
    
    isSubmitting = true;
    try {
      if (editingPedido) {
        await appStore.updatePedido(editingPedido.row!, {
          Data: formData.Data,
          Evento: formData.Evento,
          Recorrência: formData.Recorrência,
          Tamanho: formData.Tamanho,
        });
      } else {
        await appStore.createPedido({
          Data: formData.Data,
          Requerente: appStore.membroNome || '',
          Evento: formData.Evento,
          Recorrência: formData.Recorrência,
          Tamanho: formData.Tamanho,
        });
      }
      closeForm();
    } finally {
      isSubmitting = false;
    }
  }
  
  // Handle delete
  async function handleDelete(row: number) {
    if (!confirm('Tem certeza que deseja excluir este pedido?')) return;
    
    await appStore.deletePedido(row);
  }
  
  // Disconnect
  function handleDisconnect() {
    if (confirm('Deseja sair? Você precisará do link de convite para acessar novamente.')) {
      appStore.disconnect();
    }
  }
  
  // Computed stats
  const totalAlocacoes = $derived(appStore.escala.reduce((sum, e) => sum + e.quantidade_nomes, 0));
  
  // Pill tooltip content
  const pillItems = $derived([
    { label: 'Eventos na escala', value: appStore.escala.length, icon: Calendar },
    { label: 'Total de alocações', value: totalAlocacoes, icon: CheckCircle },
    { label: 'Pedidos pendentes', value: appStore.pedidos.length, icon: AlertCircle },
  ]);
</script>

<div class="min-h-screen bg-background">
  <!-- Header -->
  <header class="border-b bg-card sticky top-0 z-10">
    <div class="container mx-auto px-4 py-3 flex items-center justify-between">
      <div class="flex items-center gap-3">
        <div class="flex h-8 w-8 items-center justify-center rounded-full bg-primary/10">
          <Calendar class="h-5 w-5 text-primary" />
        </div>
        <div>
          <h1 class="font-bold">Escala</h1>
          <p class="text-xs text-muted-foreground">Visão de Suporte</p>
        </div>
      </div>
      
      <div class="flex items-center gap-2">
        <span class="text-sm text-muted-foreground hidden sm:block">
          {appStore.membroNome}
        </span>
        <Badge variant="secondary" class="hidden sm:inline-flex">
          <User class="h-3 w-3 mr-1" />
          Suporte
        </Badge>
        <Button variant="ghost" size="icon" onclick={handleDisconnect} aria-label="Sair">
          <LogOut class="h-4 w-4" />
        </Button>
      </div>
    </div>
  </header>

  <!-- Main Content -->
  <main class="container mx-auto px-4 pb-24 space-y-6">
    <!-- Error Alert -->
    {#if appStore.error}
      <Alert variant="destructive" dismissible onDismiss={() => appStore.error = null}>
        <AlertCircle class="h-4 w-4" />
        <div>{appStore.error}</div>
        <Button variant="ghost" size="sm" onclick={() => appStore.retry()}>
          <Loader2 class="h-4 w-4 mr-1 animate-spin" />
          Tentar novamente
        </Button>
      </Alert>
    {/if}

    <!-- Loading State -->
    {#if appStore.isLoading}
      <div class="flex items-center justify-center py-12">
        <Loader2 class="h-8 w-8 text-primary animate-spin" />
        <span class="sr-only">Carregando...</span>
      </div>
    {:else}
      <!-- Schedule List -->
      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <div>
            <CardTitle>Escala de Eventos</CardTitle>
            <CardDescription>Visualização de contagens (nomes ocultos para suporte)</CardDescription>
          </div>
        </CardHeader>
        <CardContent>
          {#if appStore.escala.length === 0}
            <div class="text-center py-8 text-muted-foreground">
              <Calendar class="h-12 w-12 mx-auto mb-4 opacity-50" />
              <p>Nenhum evento na escala</p>
              <p class="text-sm">A escala é gerada automaticamente ou adicionada manualmente</p>
            </div>
          {:else}
            <div class="space-y-3">
              {#each appStore.escala as item (item.row)}
                <div class="flex items-center justify-between p-4 border rounded-lg bg-card hover:bg-muted/50 transition-colors">
                  <div class="flex-1">
                    <div class="flex items-center gap-2 font-medium">
                      <Calendar class="h-4 w-4 text-muted-foreground" />
                      <span>{item.Tipo}</span>
                    </div>
                    <div class="flex items-center gap-4 mt-1 text-sm text-muted-foreground">
                      <span>{formatDateDisplay(item.Data)}</span>
                      <Badge variant="outline" className="gap-1">
                        <span>{item.quantidade_nomes}</span>
                        <span>alocado{item.quantidade_nomes !== 1 ? 's' : ''}</span>
                      </Badge>
                    </div>
                  </div>
                </div>
              {/each}
            </div>
          {/if}
        </CardContent>
      </Card>

      <!-- Pedidos List -->
      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <div>
            <CardTitle>Meus Pedidos</CardTitle>
            <CardDescription>Solicitações de eventos pendentes de processamento</CardDescription>
          </div>
          <Button onclick={openCreateForm}>
            <Plus class="h-4 w-4 mr-2" />
            Novo Pedido
          </Button>
        </CardHeader>
        <CardContent>
          {#if appStore.pedidos.length === 0}
            <div class="text-center py-8 text-muted-foreground">
              <AlertCircle class="h-12 w-12 mx-auto mb-4 opacity-50" />
              <p>Nenhum pedido pendente</p>
              <p class="text-sm">Clique em "Novo Pedido" para solicitar um evento</p>
            </div>
          {:else}
            <div class="space-y-3">
              {#each appStore.pedidos as pedido (pedido.row)}
                <div class="flex items-start justify-between p-4 border rounded-lg bg-card">
                  <div class="flex-1 space-y-2">
                    <div class="flex items-center gap-2">
                      <span class="font-medium">{pedido.Evento}</span>
                      <Badge variant="outline" className="text-xs">{pedido.Recorrência || pedido.Recorrencia}</Badge>
                      <Badge variant="secondary" className="text-xs">{pedido.Tamanho} pessoas</Badge>
                    </div>
                    <div class="text-sm text-muted-foreground flex flex-wrap gap-4">
                      <span>{formatDateDisplay(pedido.Data)}</span>
                      <span>Requerente: {pedido.Requerente}</span>
                    </div>
                  </div>
                  <div class="flex items-center gap-2 ml-4 shrink-0">
                    <Button variant="ghost" size="icon" onclick={() => openEditForm(pedido)} aria-label="Editar">
                      <Edit class="h-4 w-4" />
                    </Button>
                    <Button variant="ghost" size="icon" onclick={() => handleDelete(pedido.row!)} aria-label="Excluir" class="text-red-600 hover:text-red-700">
                      <Trash2 class="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              {/each}
            </div>
          {/if}
        </CardContent>
      </Card>

      <!-- Info Notice -->
      <Alert variant="warning">
        <AlertCircle class="h-4 w-4" />
        <div class="text-sm">
          <p class="font-medium">Importante:</p>
          <p>Pedidos são solicitações pendentes. O processamento e inclusão na escala são feitos manualmente pelo operador.</p>
        </div>
      </Alert>
    {/if}
  </main>

  <!-- Floating Stats Pill -->
  <div 
    class="fixed bottom-4 left-1/2 -translate-x-1/2 z-40 transition-all duration-200"
    style="transform: translateX(-50%);"
  >
    <div class="relative">
      <!-- Tooltip -->
      {#if showPillTooltip}
        <div 
          class="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 w-56 rounded-lg bg-card border shadow-lg p-3 z-50 animate-in fade-in-0 zoom-in-95"
          role="tooltip"
        >
          <div class="space-y-2">
            {#each pillItems as item}
              <div class="flex items-center gap-2 text-sm">
                <item.icon class="h-4 w-4 text-primary" />
                <div class="flex-1">
                  <p class="font-medium">{item.label}</p>
                  <p class="text-2xl font-bold text-primary">{item.value}</p>
                </div>
              </div>
            {/each}
          </div>
          <div class="absolute bottom-0 left-1/2 -translate-x-1/2 translate-y-1/2 w-0 h-0 border-l-4 border-r-4 border-t-4 border-transparent border-t-card"></div>
        </div>
      {/if}
      
      <!-- Pill Button -->
      <button
        class="flex items-center gap-3 px-4 py-2 rounded-full bg-card border shadow-lg text-sm font-medium transition-all duration-200 hover:shadow-xl hover:scale-[1.02]"
        onclick={() => showPillTooltip = !showPillTooltip}
        aria-label="Estatísticas"
        aria-expanded={showPillTooltip}
      >
        <div class="flex items-center gap-1">
          <Calendar class="h-4 w-4 text-primary" />
          <span class="font-bold text-primary">{appStore.escala.length}</span>
        </div>
        <div class="flex items-center gap-1">
          <CheckCircle class="h-4 w-4 text-green-600" />
          <span class="font-bold text-green-600">{totalAlocacoes}</span>
        </div>
        <div class="flex items-center gap-1">
          <AlertCircle class="h-4 w-4 text-blue-600" />
          <span class="font-bold text-blue-600">{appStore.pedidos.length}</span>
        </div>
      </button>
    </div>
  </div>

  <!-- Pedido Form Dialog -->
  <Dialog open={showForm} onOpenChange={(v) => showForm = v} onClose={closeForm}>
    <div class="space-y-6">
      <div>
        <h2 class="text-xl font-semibold">{editingPedido ? 'Editar Pedido' : 'Novo Pedido'}</h2>
        <p class="text-sm text-muted-foreground mt-1">
          Preencha os dados da solicitação de evento. O campo <strong>Requerente</strong> é preenchido automaticamente com seu nome.
        </p>
      </div>

      <form onsubmit={(e) => { e.preventDefault(); handleSubmit(); }}>
        <div class="space-y-4">
          <div class="grid gap-2 sm:grid-cols-2">
            <div class="space-y-2">
              <Label for="data">Data *</Label>
              <Input
                id="data"
                type="date"
                value={formData.Data}
                onchange={(e) => formData.Data = e.target.value}
                min={getToday()}
                className={formErrors.Data ? 'border-red-500 focus:ring-red-500' : ''}
              />
              {#if formErrors.Data}
                <p class="text-sm text-red-500">{formErrors.Data}</p>
              {/if}
            </div>
            
            <div class="space-y-2">
              <Label for="tamanho">Tamanho *</Label>
              <Input
                id="tamanho"
                type="number"
                min="1"
                value={String(formData.Tamanho)}
                onchange={(e) => formData.Tamanho = Number(e.target.value)}
                className={formErrors.Tamanho ? 'border-red-500 focus:ring-red-500' : ''}
              />
              {#if formErrors.Tamanho}
                <p class="text-sm text-red-500">{formErrors.Tamanho}</p>
              {/if}
            </div>
          </div>

          <div class="space-y-2">
            <Label for="evento">Evento *</Label>
            <Input
              id="evento"
              value={formData.Evento}
              onchange={(e) => formData.Evento = e.target.value}
              placeholder="Ex: Vigília de Oração, Culto de Jovens, etc."
              className={formErrors.Evento ? 'border-red-500 focus:ring-red-500' : ''}
            />
            {#if formErrors.Evento}
              <p class="text-sm text-red-500">{formErrors.Evento}</p>
            {/if}
          </div>

          <div class="space-y-2">
            <Label for="recorrencia">Recorrência *</Label>
            <Select
              id="recorrencia"
              value={formData.Recorrência}
              onchange={(e) => formData.Recorrência = e.target.value}
              className={formErrors.Recorrência ? 'border-red-500 focus:ring-red-500' : ''}
            >
              {#each recurrenceOptions as option}
                <option value={option.value}>{option.label}</option>
              {/each}
            </Select>
            {#if formErrors.Recorrência}
              <p class="text-sm text-red-500">{formErrors.Recorrência}</p>
            {/if}
          </div>
        </div>

        <div class="flex justify-end gap-3 pt-4 border-t">
          <Button variant="outline" type="button" onclick={closeForm}>
            Cancelar
          </Button>
          <Button type="submit" disabled={isSubmitting}>
            {#if isSubmitting}
              <Loader2 class="h-4 w-4 mr-2 animate-spin" />
              Salvando...
            {:else if editingPedido}
              Atualizar
            {:else}
              <Plus class="h-4 w-4 mr-2" />
              Criar Pedido
            {/if}
          </Button>
        </div>
      </form>
    </div>
  </Dialog>
</div>