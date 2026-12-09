<script lang="ts">
  import { Calendar, Plus, Edit, Trash2, ArrowRightLeft, AlertCircle, CheckCircle, XCircle, Loader2, LogOut, User, Mail, ChevronDown, ChevronUp } from 'lucide-svelte';
  import { Card, CardHeader, CardTitle, CardDescription, CardContent, CardFooter, Button, Input, Label, Select, Badge, Alert, Separator, Dialog } from '../ui';
  import { appStore } from '../../store.svelte';
  import { formatScheduleRef, parseScheduleRef, getAvailableDestinos, validateOrigemOwnership } from '../../scheduleRef';
  
  const CONTACT_EMAIL = 'lucasprett129@gmail.com';
  
  // Form state
  let showForm = $state(false);
  let editingMovimentacao = $derived(appStore.editingMovimentacao);
  let formData = $state({
    Origem: '',
    Destino: '',
  });
  let formErrors = $state<Record<string, string>>({});
  let isSubmitting = $state(false);
  
  // Floating pill tooltip state
  let showPillTooltip = $state(false);
  
  // Derived available origins (member's current assignments)
  let availableOrigens = $derived(() => {
    if (!appStore.membroNome) return [];
    
    const origins: { value: string; label: string }[] = [];
    const seen = new Set<string>();
    
    for (const item of appStore.escala) {
      const slots = [item['Mulher 1'], item['Mulher 2'], item['Homem 1'], item['Homem 2']];
      const hasAssignment = slots.some(slot => slot?.trim().toLowerCase() === appStore.membroNome!.toLowerCase());
      
      if (hasAssignment) {
        const ref = `${item.Tipo}:${item.Data}`;
        if (!seen.has(ref)) {
          seen.add(ref);
          origins.push({
            value: ref,
            label: formatScheduleRef(ref),
          });
        }
      }
    }
    
    return origins;
  });
  
  // Derived available destinations based on selected origin
  let availableDestinos = $derived(() => {
    if (!formData.Origem || !appStore.membroNome) return [];
    
    const destinos = getAvailableDestinos(appStore.escala, formData.Origem, appStore.membroNome);
    return destinos.map(d => ({
      value: `${d.Tipo}:${d.Data}`,
      label: formatScheduleRef(`${d.Tipo}:${d.Data}`),
    }));
  });
  
  // Validate form
  function validateForm(): boolean {
    const errors: Record<string, string> = {};
    
    if (!formData.Origem) {
      errors.Origem = 'Origem é obrigatória';
    } else if (appStore.membroNome && !validateOrigemOwnership(appStore.escala, formData.Origem, appStore.membroNome)) {
      errors.Origem = 'Você não está escalado nesta origem';
    }
    
    if (!formData.Destino) {
      errors.Destino = 'Destino é obrigatório';
    } else if (formData.Destino === formData.Origem) {
      errors.Destino = 'Destino deve ser diferente da origem';
    }
    
    formErrors = errors;
    return Object.keys(errors).length === 0;
  }
  
  // Reset form
  function resetForm() {
    formData = {
      Origem: '',
      Destino: '',
    };
    formErrors = {};
  }
  
  // Open create form
  function openCreateForm() {
    resetForm();
    appStore.editingMovimentacao = null;
    showForm = true;
  }
  
  // Open edit form
  function openEditForm(mov: typeof appStore.movimentacoes[0]) {
    formData = {
      Origem: mov.Origem,
      Destino: mov.Destino,
    };
    appStore.editingMovimentacao = mov;
    showForm = true;
  }
  
  // Close form
  function closeForm() {
    showForm = false;
    appStore.editingMovimentacao = null;
    resetForm();
  }
  
  // Handle submit
  async function handleSubmit() {
    if (!validateForm()) return;
    
    isSubmitting = true;
    try {
      if (editingMovimentacao) {
        await appStore.updateMovimentacao(editingMovimentacao.row!, {
          Origem: formData.Origem,
          Destino: formData.Destino,
        });
      } else {
        await appStore.createMovimentacao({
          Origem: formData.Origem,
          Destino: formData.Destino,
        });
      }
      closeForm();
    } finally {
      isSubmitting = false;
    }
  }
  
  // Handle delete
  async function handleDelete(row: number) {
    if (!confirm('Tem certeza que deseja excluir esta solicitação de movimentação?')) return;
    
    await appStore.deleteMovimentacao(row);
  }
  
  // Disconnect
  function handleDisconnect() {
    if (confirm('Deseja sair? Você precisará do link de convite para acessar novamente.')) {
      appStore.disconnect();
    }
  }
  
  // Format date for display
  function formatDateDisplay(dateStr: string): string {
    const [year, month, day] = dateStr.split('-');
    return `${day}/${month}/${year}`;
  }
  
  // Get member's assignments for an escala item
  function getMemberAssignments(item: typeof appStore.escala[0]): string[] {
    if (!appStore.membroNome) return [];
    const slots = [
      { label: 'Mulher 1', value: item['Mulher 1'] },
      { label: 'Mulher 2', value: item['Mulher 2'] },
      { label: 'Homem 1', value: item['Homem 1'] },
      { label: 'Homem 2', value: item['Homem 2'] },
    ];
    return slots
      .filter(s => s.value?.trim().toLowerCase() === appStore.membroNome!.toLowerCase())
      .map(s => s.label);
  }
  
  // Computed stats
  const meusEventos = $derived(appStore.escala.filter(item => getMemberAssignments(item).length > 0).length);
  
  // Pill tooltip content
  const pillItems = $derived([
    { label: 'Meus eventos', value: meusEventos, icon: Calendar },
    { label: 'Movimentações pendentes', value: appStore.movimentacoes.length, icon: ArrowRightLeft },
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
          <p class="text-xs text-muted-foreground">Visão de Membro</p>
        </div>
      </div>
      
      <div class="flex items-center gap-2">
        <span class="text-sm text-muted-foreground hidden sm:block">
          {appStore.membroNome}
        </span>
        <Badge variant="secondary" class="hidden sm:inline-flex">
          <User class="h-3 w-3 mr-1" />
          Membro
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
            <CardTitle>Minha Escala</CardTitle>
            <CardDescription>Eventos com nomes dos membros escalados</CardDescription>
          </div>
        </CardHeader>
        <CardContent>
          {#if appStore.escala.length === 0}
            <div class="text-center py-8 text-muted-foreground">
              <Calendar class="h-12 w-12 mx-auto mb-4 opacity-50" />
              <p>Nenhum evento na escala</p>
            </div>
          {:else}
            <div class="space-y-3">
              {#each appStore.escala as item (item.row)}
                <div class="flex items-start justify-between p-4 border rounded-lg bg-card hover:bg-muted/50 transition-colors">
                  <div class="flex-1">
                    <div class="flex items-center gap-2 font-medium">
                      <Calendar class="h-4 w-4 text-muted-foreground" />
                      <span>{item.Tipo}</span>
                    </div>
                    <div class="text-sm text-muted-foreground mb-2">{formatDateDisplay(item.Data)}</div>
                    
                    <!-- Member assignments -->
                    <div class="flex flex-wrap gap-2">
                      {#each ['Mulher 1', 'Mulher 2', 'Homem 1', 'Homem 2'] as slot}
                        {#if item[slot as keyof typeof item]}
                          <Badge 
                            variant={getMemberAssignments(item).includes(slot) ? 'default' : 'outline'}
                            className="text-xs"
                          >
                            {slot}: {item[slot as keyof typeof item]}
                          </Badge>
                        {/if}
                      {/each}
                    </div>
                    
                    {#if getMemberAssignments(item).length > 0}
                      <p class="text-xs text-primary mt-1 font-medium">← Você está escalado aqui</p>
                    {/if}
                  </div>
                </div>
              {/each}
            </div>
          {/if}
        </CardContent>
      </Card>

      <!-- Movimentações List -->
      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <div>
            <CardTitle>Minhas Movimentações</CardTitle>
            <CardDescription>Solicitações de troca de escala pendentes</CardDescription>
          </div>
          <Button onclick={openCreateForm} disabled={availableOrigens.length === 0}>
            <Plus class="h-4 w-4 mr-2" />
            Nova Movimentação
          </Button>
        </CardHeader>
        <CardContent>
          {#if availableOrigens.length === 0}
            <Alert variant="warning">
              <AlertCircle class="h-4 w-4" />
              <div class="text-sm">
                <p class="font-medium">Você não está escalado em nenhum evento</p>
                <p>Para solicitar uma movimentação, você precisa estar escalado em pelo menos um evento como origem.</p>
              </div>
            </Alert>
          {:else if appStore.movimentacoes.length === 0}
            <div class="text-center py-8 text-muted-foreground">
              <ArrowRightLeft class="h-12 w-12 mx-auto mb-4 opacity-50" />
              <p>Nenhuma movimentação pendente</p>
              <p class="text-sm">Clique em "Nova Movimentação" para solicitar uma troca</p>
            </div>
          {:else}
            <div class="space-y-3">
              {#each appStore.movimentacoes as mov (mov.row)}
                <div class="flex items-start justify-between p-4 border rounded-lg bg-card">
                  <div class="flex-1 space-y-2">
                    <div class="flex items-center gap-2">
                      <ArrowRightLeft class="h-4 w-4 text-muted-foreground" />
                      <span class="font-medium">Movimentação solicitada</span>
                    </div>
                    <div class="flex flex-col sm:flex-row gap-4 text-sm ml-6">
                      <div class="flex items-center gap-2 text-red-600">
                        <span class="font-medium">Origem:</span>
                        <span>{formatScheduleRef(mov.Origem)}</span>
                      </div>
                      <div class="flex items-center gap-2 text-green-600">
                        <span class="font-medium">Destino:</span>
                        <span>{formatScheduleRef(mov.Destino)}</span>
                      </div>
                    </div>
                  </div>
                  <div class="flex items-center gap-2 ml-4 shrink-0">
                    <Button variant="ghost" size="icon" onclick={() => openEditForm(mov)} aria-label="Editar">
                      <Edit class="h-4 w-4" />
                    </Button>
                    <Button variant="ghost" size="icon" onclick={() => handleDelete(mov.row!)} aria-label="Excluir" class="text-red-600 hover:text-red-700">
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
          <p>Movimentações são solicitações pendentes. O processamento e efetivação da troca são feitos manualmente pelo operador.</p>
          <p class="mt-2">A origem deve ser um evento onde você está escalado atualmente. O destino não pode ser o mesmo evento da origem.</p>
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
          <span class="font-bold text-primary">{meusEventos}</span>
        </div>
        <div class="flex items-center gap-1">
          <ArrowRightLeft class="h-4 w-4 text-blue-600" />
          <span class="font-bold text-blue-600">{appStore.movimentacoes.length}</span>
        </div>
      </button>
    </div>
  </div>

  <!-- Movimentação Form Dialog -->
  <Dialog open={showForm} onOpenChange={(v) => showForm = v} onClose={closeForm}>
    <div class="space-y-6">
      <div>
        <h2 class="text-xl font-semibold">{editingMovimentacao ? 'Editar Movimentação' : 'Nova Movimentação'}</h2>
        <p class="text-sm text-muted-foreground mt-1">
          Selecione a origem (onde você está escalado atualmente) e o destino (para onde deseja ir).
          O campo <strong>Nome</strong> é preenchido automaticamente com seu nome.
        </p>
      </div>

      <form onsubmit={(e) => { e.preventDefault(); handleSubmit(); }}>
        <div class="space-y-4">
          <div class="space-y-2">
            <Label for="origem">Origem *</Label>
            <Select
              id="origem"
              value={formData.Origem}
              onchange={(e) => formData.Origem = e.target.value}
              className={formErrors.Origem ? 'border-red-500 focus:ring-red-500' : ''}
              disabled={editingMovimentacao !== null}
            >
              <option value="">Selecione um evento onde você está escalado</option>
              {#each availableOrigens as opt}
                <option value={opt.value}>{opt.label}</option>
              {/each}
            </Select>
            {#if formErrors.Origem}
              <p class="text-sm text-red-500">{formErrors.Origem}</p>
            {/if}
          </div>

          <div class="space-y-2">
            <Label for="destino">Destino *</Label>
            <Select
              id="destino"
              value={formData.Destino}
              onchange={(e) => formData.Destino = e.target.value}
              className={formErrors.Destino ? 'border-red-500 focus:ring-red-500' : ''}
              disabled={availableDestinos.length === 0}
            >
              {#if availableDestinos.length === 0}
                <option value="">Selecione a origem primeiro</option>
              {:else}
                <option value="">Selecione o destino</option>
                {#each availableDestinos as opt}
                  <option value={opt.value}>{opt.label}</option>
                {/each}
              {/if}
            </Select>
            {#if formErrors.Destino}
              <p class="text-sm text-red-500">{formErrors.Destino}</p>
            {/if}
          </div>
        </div>

        <div class="flex justify-end gap-3 pt-4 border-t">
          <Button variant="outline" type="button" onclick={closeForm}>
            Cancelar
          </Button>
          <Button type="submit" disabled={isSubmitting || availableDestinos.length === 0}>
            {#if isSubmitting}
              <Loader2 class="h-4 w-4 mr-2 animate-spin" />
              Salvando...
            {:else if editingMovimentacao}
              Atualizar
            {:else}
              <Plus class="h-4 w-4 mr-2" />
              Criar Movimentação
            {/if}
          </Button>
        </div>
      </form>
    </div>
  </Dialog>
</div>