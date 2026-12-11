<script lang="ts">
  import {
    AlertCircle,
    Calendar,
    ChevronLeft,
    ChevronRight,
    Edit,
    Loader2,
    LogOut,
    Plus,
    Trash2,
    User,
  } from 'lucide-svelte';
  import {
    Alert,
    Badge,
    Button,
    Dialog,
    Input,
    Label,
    Select,
    StatsPill,
  } from '../ui';
  import { appStore } from '../../store.svelte';
  
  type CalendarCell =
    | { kind: 'empty'; key: string }
    | { kind: 'day'; key: string; date: string; day: number; scheduledCount: number };

  const weekdays = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

  // Form state
  let showForm = $state(false);
  let editingPedido = $derived(appStore.editingPedido);
  let calendarYear = $state(new Date().getFullYear());
  let calendarMonthIndex = $state(new Date().getMonth());
  let formData = $state({
    Data: '',
    Evento: '',
    Recorrência: 'única',
    Tamanho: 1,
  });
  let formErrors = $state<Record<string, string>>({});
  let isSubmitting = $state(false);
  
  // Recurrence options
  const recurrenceOptions = [
    { value: 'única', label: 'Única' },
    { value: 'semanal', label: 'Semanal' },
    { value: 'quinzenal', label: 'Quinzenal' },
    { value: 'mensal', label: 'Mensal' },
  ];

  let monthLabel = $derived(
    new Intl.DateTimeFormat('pt-BR', {
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC',
    }).format(new Date(Date.UTC(calendarYear, calendarMonthIndex, 1))),
  );

  let calendarCells = $derived.by(() => {
    const firstWeekday = new Date(Date.UTC(calendarYear, calendarMonthIndex, 1)).getUTCDay();
    const daysInMonth = new Date(Date.UTC(calendarYear, calendarMonthIndex + 1, 0)).getUTCDate();
    const cells: CalendarCell[] = Array.from({ length: firstWeekday }, (_, index) => ({
      kind: 'empty',
      key: `empty-${index}`,
    }));

    for (let day = 1; day <= daysInMonth; day += 1) {
      const date = formatDateKey(calendarYear, calendarMonthIndex, day);
      cells.push({
        kind: 'day',
        key: date,
        date,
        day,
        scheduledCount: appStore.escala.filter((event) => event.Data === date).length,
      });
    }

    return cells;
  });
  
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
      errors.Data = 'Selecione uma data no calendário.';
    }
    
    if (!formData.Evento.trim()) {
      errors.Evento = 'Evento é obrigatório';
    }
    
    if (!formData.Recorrência.trim()) {
      errors.Recorrência = 'Recorrência é obrigatória';
    }
    
    if (!formData.Tamanho || formData.Tamanho < 1) {
      errors.Tamanho = 'Informe pelo menos 1 recepcionista.';
    }
    
    formErrors = errors;
    return Object.keys(errors).length === 0;
  }
  
  // Reset form
  function resetForm(date = getToday()) {
    formData = {
      Data: date,
      Evento: '',
      Recorrência: 'única',
      Tamanho: 1,
    };
    formErrors = {};
  }
  
  // Open create form
  function openCreateForm(date: string) {
    resetForm(date);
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

  function formatDateKey(year: number, monthIndex: number, day: number): string {
    const month = String(monthIndex + 1).padStart(2, '0');
    const date = String(day).padStart(2, '0');
    return `${year}-${month}-${date}`;
  }

  function changeMonth(amount: number): void {
    const nextMonth = new Date(Date.UTC(calendarYear, calendarMonthIndex + amount, 1));
    calendarYear = nextMonth.getUTCFullYear();
    calendarMonthIndex = nextMonth.getUTCMonth();
  }

  function isPastDate(date: string): boolean {
    return date < getToday();
  }

  function calendarCellClass(cell: Extract<CalendarCell, { kind: 'day' }>): string {
    if (isPastDate(cell.date)) {
      return 'cursor-not-allowed border-gray-100 bg-gray-100 text-gray-400';
    }
    if (cell.scheduledCount > 0) {
      return 'border-primary/30 bg-primary/10 text-primary hover:bg-primary/20';
    }
    return 'border-border bg-card text-foreground hover:bg-accent';
  }

  function calendarCellLabel(cell: Extract<CalendarCell, { kind: 'day' }>): string {
    const date = formatDateDisplay(cell.date);
    if (isPastDate(cell.date)) return `${date}: data passada, indisponível.`;
    const scheduleLabel =
      cell.scheduledCount === 1
        ? ' Há 1 evento na escala.'
        : cell.scheduledCount > 1
          ? ` Há ${cell.scheduledCount} eventos na escala.`
          : '';
    return `${date}:${scheduleLabel} Clique para criar um pedido nesta data.`;
  }

  function selectCalendarDate(cell: Extract<CalendarCell, { kind: 'day' }>): void {
    if (isPastDate(cell.date)) return;
    openCreateForm(cell.date);
  }
  
  // Handle submit
  async function handleSubmit() {
    if (!validateForm()) return;
    
    isSubmitting = true;
    try {
      let saved = false;
      if (editingPedido) {
        saved = await appStore.updatePedido(editingPedido.row!, {
          Data: formData.Data,
          Evento: formData.Evento,
          Recorrência: formData.Recorrência,
          Tamanho: formData.Tamanho,
        });
      } else {
        saved = await appStore.createPedido({
          Data: formData.Data,
          Requerente: appStore.usuarioNome || '',
          Evento: formData.Evento,
          Recorrência: formData.Recorrência,
          Tamanho: formData.Tamanho,
        });
      }
      if (saved) closeForm();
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
          {appStore.usuarioNome}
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

  <StatsPill
    items={[
      { label: 'Eventos na escala', value: appStore.escala.length, tone: 'primary' },
      {
        label: 'Total de alocações',
        value: appStore.escala.reduce((total, event) => total + event.quantidade_nomes, 0),
        tone: 'green',
      },
      { label: 'Pedidos pendentes', value: appStore.pedidos.length, tone: 'blue' },
    ]}
  />

  <!-- Main Content -->
  <main class="container mx-auto px-4 pb-8 pt-10 space-y-6">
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
      <!-- Event request calendar -->
      <section class="space-y-4" aria-labelledby="event-calendar-title">
        <header>
          <h2 id="event-calendar-title" class="text-xl font-semibold">Calendário de Eventos</h2>
          <p class="mt-1 text-sm text-muted-foreground">
            Selecione uma data futura para criar um pedido. Um ponto indica que já há eventos na escala.
          </p>
        </header>

        <div class="flex items-center justify-between gap-3">
          <button
            type="button"
            class="inline-flex h-10 w-10 items-center justify-center rounded-md border border-border text-foreground hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            aria-label="Mês anterior"
            onclick={() => changeMonth(-1)}
          >
            <ChevronLeft class="h-5 w-5" />
          </button>
          <h3 class="text-center font-semibold capitalize" aria-live="polite">{monthLabel}</h3>
          <button
            type="button"
            class="inline-flex h-10 w-10 items-center justify-center rounded-md border border-border text-foreground hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            aria-label="Próximo mês"
            onclick={() => changeMonth(1)}
          >
            <ChevronRight class="h-5 w-5" />
          </button>
        </div>

        <div class="grid grid-cols-7 gap-1" role="group" aria-label="Calendário do mês">
          {#each weekdays as weekday}
            <span class="py-1 text-center text-xs font-semibold text-muted-foreground">
              {weekday}
            </span>
          {/each}

          {#each calendarCells as cell (cell.key)}
            {#if cell.kind === 'empty'}
              <span class="aspect-square" aria-hidden="true"></span>
            {:else}
              <button
                type="button"
                class={`relative flex aspect-square flex-col items-center justify-center rounded-lg border text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 disabled:cursor-not-allowed ${calendarCellClass(cell)}`}
                aria-label={calendarCellLabel(cell)}
                title={calendarCellLabel(cell)}
                disabled={isPastDate(cell.date)}
                onclick={() => selectCalendarDate(cell)}
              >
                <span>{cell.day}</span>
                {#if cell.scheduledCount > 0}
                  <span class="mt-1 h-1.5 w-1.5 rounded-full bg-primary" aria-hidden="true"></span>
                {/if}
              </button>
            {/if}
          {/each}
        </div>
      </section>

      <!-- Pedidos List -->
      <section class="space-y-4" aria-labelledby="my-requests-title">
        <header>
          <h2 id="my-requests-title" class="text-xl font-semibold">Meus Pedidos</h2>
          <p class="mt-1 text-sm text-muted-foreground">
            Solicitações de eventos pendentes de processamento
          </p>
        </header>

        {#if appStore.pedidos.length === 0}
          <div class="py-8 text-center text-muted-foreground">
            <AlertCircle class="mx-auto mb-4 h-10 w-10 opacity-50" />
            <p>Nenhum pedido pendente</p>
            <p class="text-sm">Selecione uma data no calendário para criar um pedido.</p>
          </div>
        {:else}
          <div class="grid gap-3 md:grid-cols-2">
            {#each appStore.pedidos as pedido (pedido.row)}
              <article class="rounded-lg border bg-card p-4 transition-colors hover:bg-muted/30">
                <div class="flex items-start justify-between gap-3">
                  <div class="min-w-0 flex-1">
                    <h3 class="break-words font-semibold leading-snug">{pedido.Evento}</h3>
                    <p class="mt-1 flex items-center gap-1.5 text-sm text-muted-foreground">
                      <Calendar class="h-4 w-4 shrink-0" />
                      {formatDateDisplay(pedido.Data)}
                    </p>
                    <div class="mt-3 flex flex-wrap gap-2">
                      <Badge variant="outline" className="text-xs">
                        {pedido.Recorrência || pedido.Recorrencia}
                      </Badge>
                      <Badge variant="secondary" className="text-xs">
                        {pedido.Tamanho} pessoas
                      </Badge>
                    </div>
                  </div>
                  <div class="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      class="inline-flex h-10 w-10 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                      onclick={() => openEditForm(pedido)}
                      aria-label={`Editar pedido ${pedido.Evento}`}
                      title="Editar pedido"
                    >
                      <Edit class="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      class="inline-flex h-10 w-10 items-center justify-center rounded-md text-red-600 transition-colors hover:bg-red-50 hover:text-red-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                      onclick={() => handleDelete(pedido.row!)}
                      aria-label={`Excluir pedido ${pedido.Evento}`}
                      title="Excluir pedido"
                    >
                      <Trash2 class="h-4 w-4" />
                    </button>
                  </div>
                </div>
              </article>
            {/each}
          </div>
        {/if}
      </section>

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

  <!-- Pedido Form Dialog -->
  <Dialog open={showForm} onOpenChange={(v) => showForm = v} onClose={closeForm}>
    <div class="space-y-6">
      <h2 class="text-xl font-semibold">{editingPedido ? 'Editar Pedido' : 'Novo Pedido'}</h2>

      <form onsubmit={(e) => { e.preventDefault(); handleSubmit(); }}>
        <div class="space-y-4">
          {#if formErrors.Data && !editingPedido}
            <p class="text-sm text-red-500" role="alert">{formErrors.Data}</p>
          {/if}
          <div class={editingPedido ? 'grid gap-4 sm:grid-cols-2' : 'space-y-2'}>
            {#if editingPedido}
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
            {/if}
            <div class="space-y-2">
              <Label for="recepcionistas">Quantos recepcionistas? *</Label>
              <Input
                id="recepcionistas"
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

        <div class="flex justify-end gap-3 pt-4">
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
