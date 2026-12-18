<script lang="ts">
  import {
    AlertCircle,
    ArrowRightLeft,
    Calendar,
    Check,
    ChevronLeft,
    ChevronRight,
    Loader2,
    LogOut,
    User,
    X,
  } from 'lucide-svelte';
  import { Alert, Badge, Card, Dialog } from '../ui';
  import { appStore } from '../../store.svelte';
  import {
    createScheduleRef,
    formatScheduleRef,
    getAvailableDestinos,
    parseScheduleRef,
    validateOrigemOwnership,
  } from '../../scheduleRef';
  import type {
    EscalaItem,
    MatchingMovimentacaoItem,
    MovimentacaoItem,
    ScheduleRef,
  } from '../../types';

  type ScheduleSlot = 'Mulher 1' | 'Mulher 2' | 'Homem 1' | 'Homem 2';
  type GenderTone = 'female' | 'male';
  type MemberView = 'schedule' | 'mine' | 'matching';

  type CalendarCell =
    | { kind: 'empty'; key: string }
    | {
        kind: 'day';
        key: string;
        date: string;
        day: number;
        isScheduled: boolean;
        destinations: ScheduleRef[];
      };

  const scheduleSlots: ScheduleSlot[] = ['Mulher 1', 'Mulher 2', 'Homem 1', 'Homem 2'];
  const weekdays = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

  let activeView = $state<MemberView>('schedule');
  let showCalendar = $state(false);
  let showCancelDialog = $state(false);
  let isSubmitting = $state(false);
  let isCancelling = $state(false);
  let acceptingRow = $state<number | null>(null);
  let formErrors = $state<Record<string, string>>({});
  let selectedDestinationDate = $state('');
  let calendarYear = $state(new Date().getFullYear());
  let calendarMonthIndex = $state(new Date().getMonth());
  let selectedDestinations = $state<ScheduleRef[]>([]);
  let cancelOrigin = $state('');
  let cancellationError = $state('');
  let formData = $state({
    Origem: '',
  });

  let mySchedule = $derived.by(() =>
    appStore.escala.filter((item) => getMemberAssignments(item).length > 0),
  );

  let myRequestsByOrigin = $derived.by(() => {
    const groups = new Map<string, MovimentacaoItem[]>();
    for (const movement of appStore.movimentacoes) {
      const requests = groups.get(movement.Origem) || [];
      requests.push(movement);
      groups.set(movement.Origem, requests);
    }

    return Array.from(groups, ([origin, requests]) => ({ origin, requests }));
  });

  let memberGenderTone = $derived.by((): GenderTone => {
    const memberSlot = mySchedule.flatMap((item) => getMemberAssignments(item))[0];
    return memberSlot?.startsWith('Mulher') ? 'female' : 'male';
  });

  let availableDestinos = $derived.by(() => {
    if (!formData.Origem || !appStore.usuarioNome) return [];
    return getAvailableDestinos(appStore.escala, formData.Origem, appStore.usuarioNome).filter(
      (destination) => !mySchedule.some((item) => item.Data === destination.Data),
    );
  });

  let destinationChoicesForDate = $derived.by(() =>
    availableDestinos.filter((destination) => destination.Data === selectedDestinationDate),
  );

  let selectedOriginDate = $derived(parseScheduleRef(formData.Origem)?.Data || '');

  let monthLabel = $derived(
    new Intl.DateTimeFormat('pt-BR', {
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC',
    }).format(new Date(Date.UTC(calendarYear, calendarMonthIndex, 1))),
  );

  let cancelRequests = $derived.by(() =>
    appStore.movimentacoes.filter((movement) => movement.Origem === cancelOrigin),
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
      const scheduledEntries = appStore.escala.filter(
        (item) => item.Data === date && getMemberAssignments(item).length > 0,
      );
      const destinations = availableDestinos.filter((destination) => destination.Data === date);

      cells.push({
        kind: 'day',
        key: date,
        date,
        day,
        isScheduled: scheduledEntries.length > 0,
        destinations,
      });
    }

    return cells;
  });

  function getMemberAssignments(item: EscalaItem): ScheduleSlot[] {
    const memberName = String(appStore.usuarioNome || '').trim().toLowerCase();
    if (!memberName) return [];

    return scheduleSlots.filter(
      (slot) => String(item[slot] || '').trim().toLowerCase() === memberName,
    );
  }

  function hasPendingMovement(item: EscalaItem): boolean {
    const origin = createScheduleRef(item.Tipo, item.Data);
    return appStore.movimentacoes.some((movement) => movement.Origem === origin);
  }

  function isOwnAssignment(item: EscalaItem, slot: ScheduleSlot): boolean {
    return getMemberAssignments(item).includes(slot);
  }

  function getNamePillClass(item: EscalaItem, slot: ScheduleSlot): string {
    const isOwnPill = isOwnAssignment(item, slot);
    if (!isOwnPill) {
      return 'inline-flex items-center rounded-full border border-border bg-white px-2.5 py-1 text-xs font-medium text-foreground';
    }

    const genderClass =
      memberGenderTone === 'female'
        ? 'border-pink-200 bg-pink-100 text-pink-900'
        : 'border-blue-200 bg-blue-100 text-blue-900';
    const pendingClass =
      hasPendingMovement(item) ? 'grayscale opacity-70' : '';

    return `inline-flex items-center rounded-full border px-2.5 py-1 text-xs font-medium ${genderClass} ${pendingClass}`;
  }

  function getNamePillTitle(item: EscalaItem, slot: ScheduleSlot): string {
    const name = item[slot] || '';
    if (isOwnAssignment(item, slot) && hasPendingMovement(item)) {
      return `${name}. Já existe uma solicitação de troca pendente para este dia.`;
    }
    return name;
  }

  function openSwitchCalendar(item: EscalaItem): void {
    formData = {
      Origem: createScheduleRef(item.Tipo, item.Data),
    };
    selectedDestinationDate = '';
    selectedDestinations = [];
    formErrors = {};
    calendarYear = Number(item.Data.slice(0, 4));
    calendarMonthIndex = Number(item.Data.slice(5, 7)) - 1;
    showCalendar = true;
  }

  function closeCalendar(): void {
    showCalendar = false;
    selectedDestinationDate = '';
    selectedDestinations = [];
    formData = { Origem: '' };
    formErrors = {};
  }

  function changeMonth(amount: number): void {
    const nextMonth = new Date(Date.UTC(calendarYear, calendarMonthIndex + amount, 1));
    calendarYear = nextMonth.getUTCFullYear();
    calendarMonthIndex = nextMonth.getUTCMonth();
    selectedDestinationDate = '';
  }

  function selectCalendarDate(cell: Extract<CalendarCell, { kind: 'day' }>): void {
    if (cell.kind !== 'day' || cell.destinations.length === 0) return;

    if (selectedDestinationDate === cell.date) {
      selectedDestinationDate = '';
      return;
    }

    if (cell.destinations.length === 1) {
      selectedDestinationDate = '';
      toggleDestinationRef(cell.destinations[0]);
      return;
    }

    if (selectedDestinations.length >= 3 && !cell.destinations.some(isDestinationSelected)) {
      selectedDestinationDate = '';
      formErrors = { Destino: 'Você pode selecionar no máximo 3 destinos para troca.' };
      return;
    }

    selectedDestinationDate = cell.date;
    formErrors = {};
  }

  function toggleDestinationRef(destination: ScheduleRef): void {
    const existingIndex = selectedDestinations.findIndex(
      (selected) => selected.Tipo === destination.Tipo && selected.Data === destination.Data,
    );

    if (existingIndex >= 0) {
      selectedDestinations = selectedDestinations.filter((_, index) => index !== existingIndex);
      formErrors = {};
      return;
    }

    if (selectedDestinations.length >= 3) {
      formErrors = { Destino: 'Você pode selecionar no máximo 3 destinos para troca.' };
      return;
    }

    selectedDestinations = [...selectedDestinations, destination];
    formErrors = {};
  }

  function isDestinationSelected(destination: ScheduleRef): boolean {
    return selectedDestinations.some(
      (selected) => selected.Tipo === destination.Tipo && selected.Data === destination.Data,
    );
  }

  function isDestinationDateSelected(date: string): boolean {
    return selectedDestinations.some((destination) => destination.Data === date);
  }

  function canSelectCalendarCell(cell: Extract<CalendarCell, { kind: 'day' }>): boolean {
    return (
      cell.destinations.length > 0 &&
      (isDestinationDateSelected(cell.date) ||
        selectedDestinationDate === cell.date ||
        cell.destinations.some(isDestinationSelected) ||
        selectedDestinations.length < 3)
    );
  }

  function removeDestination(destination: ScheduleRef): void {
    selectedDestinations = selectedDestinations.filter(
      (selected) => !(selected.Tipo === destination.Tipo && selected.Data === destination.Data),
    );
    formErrors = {};
  }

  function validateForm(): boolean {
    const errors: Record<string, string> = {};

    if (
      !formData.Origem ||
      !appStore.usuarioNome ||
      !validateOrigemOwnership(appStore.escala, formData.Origem, appStore.usuarioNome)
    ) {
      errors.Origem = 'A origem precisa ser um dia em que você está escalado.';
    }

    if (selectedDestinations.length === 0) {
      errors.Destino = 'Selecione pelo menos um destino disponível no calendário.';
    } else if (selectedDestinations.length > 3) {
      errors.Destino = 'Você pode selecionar no máximo 3 dias para troca.';
    } else if (
      selectedDestinations.some(
        (selected) =>
          !availableDestinos.some(
            (destination) =>
              destination.Tipo === selected.Tipo && destination.Data === selected.Data,
          ),
      )
    ) {
      errors.Destino = 'Um dos destinos selecionados não está mais disponível.';
    }

    formErrors = errors;
    return Object.keys(errors).length === 0;
  }

  async function handleSubmit(): Promise<void> {
    if (!validateForm()) return;

    isSubmitting = true;
    try {
      const submittedDestinations = [...selectedDestinations];
      await appStore.createMovimentacoes(
        submittedDestinations.map((destination) => ({
          Origem: formData.Origem,
          Destino: createScheduleRef(destination.Tipo, destination.Data),
        })),
      );

      const remainingDestinations = submittedDestinations.filter(
        (destination) =>
          !appStore.movimentacoes.some(
            (movement) =>
              movement.Origem === formData.Origem &&
              movement.Destino === createScheduleRef(destination.Tipo, destination.Data),
          ),
      );
      selectedDestinations = remainingDestinations;

      if (remainingDestinations.length === 0) {
        closeCalendar();
      } else {
        formErrors = {
          Destino:
            appStore.error ||
            `${submittedDestinations.length - remainingDestinations.length} solicitações foram enviadas. Tente novamente para enviar as restantes.`,
        };
      }
    } finally {
      isSubmitting = false;
    }
  }

  function openCancelDialog(item: EscalaItem): void {
    openCancelDialogForOrigin(createScheduleRef(item.Tipo, item.Data));
  }

  function openCancelDialogForOrigin(origin: string): void {
    cancelOrigin = origin;
    cancellationError = '';
    showCancelDialog = true;
  }

  function closeCancelDialog(): void {
    showCancelDialog = false;
    cancelOrigin = '';
    cancellationError = '';
  }

  async function confirmCancelRequests(): Promise<void> {
    const requests = [...cancelRequests].sort((a, b) => (b.row || 0) - (a.row || 0));
    if (requests.length === 0) {
      closeCancelDialog();
      return;
    }

    if (requests.some((request) => request.row === undefined)) {
      cancellationError = 'Não foi possível identificar todas as solicitações. Atualize e tente novamente.';
      return;
    }

    isCancelling = true;
    cancellationError = '';
    try {
      await appStore.deleteMovimentacoes(
        requests.map((request) => request.row as number),
      );
      const remainingRequests = appStore.movimentacoes.filter(
        (movement) => movement.Origem === cancelOrigin,
      );
      if (remainingRequests.length === 0) {
        closeCancelDialog();
      } else {
        cancellationError =
          appStore.error ||
          `Ainda há ${remainingRequests.length} solicitações pendentes para esse dia. Tente novamente para cancelar as restantes.`;
      }
    } finally {
      isCancelling = false;
    }
  }

  function formatDateDisplay(dateStr: string): string {
    const [year, month, day] = dateStr.split('-');
    return `${day}/${month}/${year}`;
  }

  function formatDateKey(year: number, monthIndex: number, day: number): string {
    const month = String(monthIndex + 1).padStart(2, '0');
    const date = String(day).padStart(2, '0');
    return `${year}-${month}-${date}`;
  }

  async function acceptIncomingRequest(movement: MatchingMovimentacaoItem): Promise<void> {
    const message = `Ao aceitar, você ficará escalado em ${formatScheduleRef(movement.Origem)} e ${movement.Nome} passará para ${formatScheduleRef(movement.Destino)}. A escala será atualizada imediatamente. Continuar?`;
    if (!confirm(message)) return;

    acceptingRow = movement.row;
    try {
      await appStore.acceptMatchingMovimentacao(movement);
    } finally {
      acceptingRow = null;
    }
  }

  function calendarCellClass(cell: Extract<CalendarCell, { kind: 'day' }>): string {
    if (cell.date === selectedOriginDate) {
      return 'cursor-not-allowed border-gray-500 bg-gray-500 text-white';
    }
    if (cell.isScheduled) {
      return 'cursor-not-allowed border-gray-300 bg-gray-300 text-gray-900';
    }
    if (cell.destinations.length > 0) {
      return memberGenderTone === 'female'
        ? 'border-pink-300 bg-pink-200 text-pink-900 hover:bg-pink-300'
        : 'border-blue-300 bg-blue-200 text-blue-900 hover:bg-blue-300';
    }
    return 'cursor-not-allowed border-gray-100 bg-gray-100 text-gray-400';
  }

  function calendarCellLabel(cell: Extract<CalendarCell, { kind: 'day' }>): string {
    const date = formatDateDisplay(cell.date);
    if (cell.date === selectedOriginDate) return `${date}: origem selecionada.`;
    if (isDestinationDateSelected(cell.date)) {
      return `${date}: destino selecionado. Toque novamente para remover.`;
    }
    if (
      cell.destinations.length > 0 &&
      selectedDestinations.length >= 3 &&
      selectedDestinationDate !== cell.date
    ) {
      return `${date}: disponível, mas o máximo de 3 dias já foi selecionado.`;
    }
    if (cell.isScheduled && cell.destinations.length > 0) {
      return `${date}: você está escalado e há outros destinos disponíveis.`;
    }
    if (cell.isScheduled) return `${date}: você está escalado neste dia.`;
    if (cell.destinations.length > 0) {
      return selectedDestinations.some((destination) => destination.Data === cell.date)
        ? `${date}: destino selecionado.`
        : `${date}: destino disponível.`;
    }
    return `${date}: indisponível para troca.`;
  }

  function handleDisconnect(): void {
    if (confirm('Deseja sair? Você precisará do link de convite para acessar novamente.')) {
      appStore.disconnect();
    }
  }
</script>

<div class="min-h-screen bg-background">
  <header class="sticky top-0 z-10 border-b bg-card">
    <div class="container mx-auto flex items-center justify-between px-4 py-3">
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
        <span class="hidden text-sm text-muted-foreground sm:block">{appStore.usuarioNome}</span>
        <Badge variant="secondary" className="hidden sm:inline-flex">
          <User class="mr-1 h-3 w-3" />
          Membro
        </Badge>
        <button
          type="button"
          class="inline-flex h-10 w-10 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          onclick={handleDisconnect}
          aria-label="Sair"
        >
          <LogOut class="h-4 w-4" />
        </button>
      </div>
    </div>
  </header>

  <main class="container mx-auto space-y-6 px-4 pb-8 pt-10">
    {#if appStore.error}
      <Alert variant="destructive" dismissible onDismiss={() => (appStore.error = null)}>
        <AlertCircle class="h-4 w-4" />
        <div>{appStore.error}</div>
        <button
          type="button"
          class="rounded-md px-3 py-1 text-sm hover:bg-accent"
          onclick={() => appStore.retry()}
        >
          <Loader2 class="mr-1 inline h-4 w-4 animate-spin" />
          Tentar novamente
        </button>
      </Alert>
    {/if}

    {#if appStore.isLoading}
      <div class="flex items-center justify-center py-12">
        <Loader2 class="h-8 w-8 animate-spin text-primary" />
        <span class="sr-only">Carregando...</span>
      </div>
    {:else}
      <div
        class="grid grid-cols-3 gap-1 rounded-full border border-border bg-muted p-1"
        role="group"
        aria-label="Visualizações da escala"
      >
        <button
          type="button"
          class={`flex min-w-0 items-center justify-center gap-1.5 rounded-full px-2 py-2 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary sm:text-sm ${activeView === 'schedule' ? 'bg-primary text-primary-foreground shadow-sm' : 'text-muted-foreground hover:bg-white hover:text-foreground'}`}
          aria-label="Todos os dias escalados"
          aria-pressed={activeView === 'schedule'}
          onclick={() => (activeView = 'schedule')}
        >
          <span class="sm:hidden">Escala</span>
          <span class="hidden sm:inline">Dias escalados</span>
          <span class="rounded-full bg-background/70 px-1.5 py-0.5 text-[10px]">{mySchedule.length}</span>
        </button>
        <button
          type="button"
          class={`flex min-w-0 items-center justify-center gap-1.5 rounded-full px-2 py-2 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary sm:text-sm ${activeView === 'mine' ? 'bg-primary text-primary-foreground shadow-sm' : 'text-muted-foreground hover:bg-white hover:text-foreground'}`}
          aria-label="Minhas solicitações de troca"
          aria-pressed={activeView === 'mine'}
          onclick={() => (activeView = 'mine')}
        >
          <span class="sm:hidden">Minhas</span>
          <span class="hidden sm:inline">Minhas trocas</span>
          <span class="rounded-full bg-background/70 px-1.5 py-0.5 text-[10px]">{appStore.movimentacoes.length}</span>
        </button>
        <button
          type="button"
          class={`flex min-w-0 items-center justify-center gap-1.5 rounded-full px-2 py-2 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary sm:text-sm ${activeView === 'matching' ? 'bg-primary text-primary-foreground shadow-sm' : 'text-muted-foreground hover:bg-white hover:text-foreground'}`}
          aria-label="Solicitações compatíveis para aceitar"
          aria-pressed={activeView === 'matching'}
          onclick={() => (activeView = 'matching')}
        >
          <span class="sm:hidden">Aceitar</span>
          <span class="hidden sm:inline">Para aceitar</span>
          <span class="rounded-full bg-background/70 px-1.5 py-0.5 text-[10px]">{appStore.incomingMovimentacoes.length}</span>
        </button>
      </div>

      {#if activeView === 'schedule'}
        {#if mySchedule.length === 0}
          <div class="rounded-xl border border-dashed border-border py-12 text-center text-muted-foreground">
            <Calendar class="mx-auto mb-4 h-12 w-12 opacity-50" />
            <p>Você não está escalado em nenhum evento.</p>
          </div>
        {:else}
          <div class="space-y-3">
            {#each mySchedule as item (item.row)}
              {@const pendingMovement = hasPendingMovement(item)}
              <Card className="overflow-hidden">
                <div class="flex items-start justify-between gap-4 p-4">
                  <div class="min-w-0 flex-1">
                    <div class="flex items-center gap-2 font-medium">
                      <Calendar class="h-4 w-4 shrink-0 text-muted-foreground" />
                      <span>{item.Tipo}</span>
                    </div>
                    <div class="mb-2 mt-1 text-sm text-muted-foreground">
                      {formatDateDisplay(item.Data)}
                    </div>

                    <div class="flex flex-wrap gap-2">
                      {#each scheduleSlots as slot}
                        {#if item[slot]}
                          <span
                            class={getNamePillClass(item, slot)}
                            title={getNamePillTitle(item, slot)}
                          >
                            {item[slot]}
                          </span>
                        {/if}
                      {/each}
                    </div>
                  </div>

                  {#if pendingMovement}
                    <button
                      type="button"
                      class="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-border text-muted-foreground transition-colors hover:bg-red-50 hover:text-red-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                      aria-label={`Cancelar solicitações para ${item.Tipo}, ${formatDateDisplay(item.Data)}`}
                      title="Cancelar solicitações de troca deste dia"
                      onclick={() => openCancelDialog(item)}
                    >
                      <X class="h-5 w-5" />
                    </button>
                  {:else}
                    <button
                      type="button"
                      class="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-border text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                      aria-label={`Solicitar troca para ${item.Tipo}, ${formatDateDisplay(item.Data)}`}
                      title="Solicitar troca deste dia"
                      onclick={() => openSwitchCalendar(item)}
                    >
                      <ArrowRightLeft class="h-5 w-5" />
                    </button>
                  {/if}
                </div>
              </Card>
            {/each}
          </div>

          <Alert variant="warning" onDismiss={() => {}}>
            <AlertCircle class="h-4 w-4" />
            <div class="text-sm">
              <p class="font-medium">Importante:</p>
              <p>
                Suas solicitações ficam pendentes até um membro compatível aceitá-las. Ao aceitar, a escala é atualizada imediatamente.
              </p>
            </div>
          </Alert>
        {/if}
      {:else if activeView === 'mine'}
        {#if myRequestsByOrigin.length === 0}
          <div class="rounded-xl border border-dashed border-border py-12 text-center text-muted-foreground">
            <ArrowRightLeft class="mx-auto mb-4 h-12 w-12 opacity-50" />
            <p>Você não tem solicitações de troca pendentes.</p>
          </div>
        {:else}
          <div class="space-y-3">
            {#each myRequestsByOrigin as group (group.origin)}
              <Card className="overflow-hidden">
                <div class="flex items-start justify-between gap-4 p-4">
                  <div class="min-w-0 flex-1 space-y-3">
                    <div>
                      <p class="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Origem</p>
                      <p class="mt-1 font-medium">{formatScheduleRef(group.origin)}</p>
                    </div>
                    <div class="space-y-2">
                      {#each group.requests as request (request.row ?? request.Destino)}
                        <div class="flex items-start gap-2 rounded-lg bg-muted px-3 py-2 text-sm">
                          <ArrowRightLeft class="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
                          <span>Trocar por {formatScheduleRef(request.Destino)}</span>
                        </div>
                      {/each}
                    </div>
                  </div>
                  <button
                    type="button"
                    class="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-border text-muted-foreground transition-colors hover:bg-red-50 hover:text-red-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                    aria-label={`Cancelar solicitações de troca para ${formatScheduleRef(group.origin)}`}
                    title="Cancelar todas as opções desta origem"
                    onclick={() => openCancelDialogForOrigin(group.origin)}
                  >
                    <X class="h-5 w-5" />
                  </button>
                </div>
              </Card>
            {/each}
          </div>
        {/if}
      {:else}
        {#if appStore.incomingMovimentacoes.length === 0}
          <div class="rounded-xl border border-dashed border-border py-12 text-center text-muted-foreground">
            <Check class="mx-auto mb-4 h-12 w-12 opacity-50" />
            <p>Não há solicitações compatíveis com seus dias escalados.</p>
          </div>
        {:else}
          <div class="space-y-3">
            {#each appStore.incomingMovimentacoes as movement (movement.row)}
              <Card className="overflow-hidden">
                <div class="flex flex-col gap-4 p-4 sm:flex-row sm:items-center sm:justify-between">
                  <div class="min-w-0 flex-1">
                    <div class="flex items-center gap-2 font-medium">
                      <ArrowRightLeft class="h-4 w-4 shrink-0 text-muted-foreground" />
                      <span>{movement.Nome} solicita uma troca</span>
                    </div>
                    <p class="mt-2 text-sm text-muted-foreground">
                      Origem: {formatScheduleRef(movement.Origem)}
                    </p>
                    <p class="text-sm text-muted-foreground">
                      Destino: {formatScheduleRef(movement.Destino)}
                    </p>
                    <p class="mt-2 text-sm">
                      Ao aceitar, você ficará na origem e {movement.Nome} irá para o destino.
                    </p>
                  </div>
                  <button
                    type="button"
                    class="inline-flex h-10 shrink-0 items-center justify-center gap-2 rounded-md bg-primary px-4 text-sm font-medium text-white transition-colors hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
                    aria-label={`Aceitar a troca solicitada por ${movement.Nome}`}
                    disabled={acceptingRow !== null || appStore.isSyncing}
                    onclick={() => acceptIncomingRequest(movement)}
                  >
                    {#if acceptingRow === movement.row}
                      <Loader2 class="h-4 w-4 animate-spin" />
                      Aplicando...
                    {:else}
                      <Check class="h-4 w-4" />
                      Aceitar
                    {/if}
                  </button>
                </div>
              </Card>
            {/each}
          </div>
          <p class="text-center text-sm text-muted-foreground">
            Você pode ignorar uma solicitação; ela continuará pendente para outros membros compatíveis.
          </p>
        {/if}
      {/if}
    {/if}
  </main>

  <Dialog
    open={showCalendar}
    onOpenChange={(open: boolean) => {
      if (!open) showCalendar = false;
    }}
    onClose={closeCalendar}
  >
    <section class="space-y-4" aria-label="Calendário para solicitar troca de escala">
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
              class={`aspect-square rounded-lg border text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 disabled:cursor-not-allowed ${calendarCellClass(cell)} ${isDestinationDateSelected(cell.date) || selectedDestinationDate === cell.date ? 'ring-2 ring-primary ring-offset-2' : ''}`}
              aria-label={calendarCellLabel(cell)}
              aria-pressed={isDestinationDateSelected(cell.date) || selectedDestinationDate === cell.date}
              title={calendarCellLabel(cell)}
              disabled={!canSelectCalendarCell(cell)}
              onclick={() => selectCalendarDate(cell)}
            >
              {cell.day}
            </button>
          {/if}
        {/each}
      </div>

      <p class="text-xs text-muted-foreground">
        Selecione até 3 destinos para troca. Em dias com mais de um evento, você pode escolher mais de um.
      </p>

      {#if selectedDestinationDate && destinationChoicesForDate.length > 1}
        <div class="space-y-2" role="group" aria-label="Escolha o evento de destino">
          <p class="text-sm font-medium">
            Há mais de um evento em {formatDateDisplay(selectedDestinationDate)}. Escolha um ou mais:
          </p>
          <div class="flex flex-wrap gap-2">
            {#each destinationChoicesForDate as destination (`${destination.Tipo}|${destination.Data}`)}
              <button
                type="button"
                class={`rounded-full border px-3 py-1.5 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${isDestinationSelected(destination) ? 'border-primary bg-primary text-primary-foreground' : 'border-border bg-white text-foreground hover:bg-accent'}`}
                aria-pressed={isDestinationSelected(destination)}
                onclick={() => toggleDestinationRef(destination)}
              >
                {destination.Tipo}
              </button>
            {/each}
          </div>
        </div>
      {/if}

      {#if selectedDestinations.length > 0}
        <div class="space-y-2" aria-live="polite">
          <p class="text-sm font-medium">{selectedDestinations.length}/3 destinos selecionados</p>
          <ul class="space-y-2">
            {#each selectedDestinations as destination (`${destination.Tipo}|${destination.Data}`)}
              <li class="flex items-center justify-between gap-3 rounded-lg bg-muted px-3 py-2 text-sm">
                <span>{formatScheduleRef(createScheduleRef(destination.Tipo, destination.Data))}</span>
                <button
                  type="button"
                  class="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:bg-white hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                  aria-label={`Remover destino ${formatScheduleRef(createScheduleRef(destination.Tipo, destination.Data))}`}
                  onclick={() => removeDestination(destination)}
                >
                  <X class="h-4 w-4" />
                </button>
              </li>
            {/each}
          </ul>
        </div>
      {/if}

      {#if formErrors.Destino}
        <p class="text-sm text-red-600" role="alert">{formErrors.Destino}</p>
      {/if}

      <div class="flex justify-end gap-3 border-t pt-4">
        <button
          type="button"
          class="rounded-md border border-border px-4 py-2 text-sm font-medium hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          onclick={closeCalendar}
        >
          Cancelar
        </button>
        <button
          type="button"
          class="inline-flex items-center gap-2 rounded-md bg-primary px-4 py-2 text-sm font-medium text-white hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
          disabled={isSubmitting || selectedDestinations.length === 0}
          onclick={handleSubmit}
        >
          {#if isSubmitting}
            <Loader2 class="h-4 w-4 animate-spin" />
            Enviando...
          {:else}
            <ArrowRightLeft class="h-4 w-4" />
            Solicitar trocas ({selectedDestinations.length}/3)
          {/if}
        </button>
      </div>
    </section>
  </Dialog>

  <Dialog
    open={showCancelDialog}
    onOpenChange={(open: boolean) => {
      if (!open) showCancelDialog = false;
    }}
    onClose={closeCancelDialog}
  >
    <section class="space-y-5" aria-labelledby="cancel-switch-title">
      <header>
        <h2 id="cancel-switch-title" class="text-xl font-semibold">Cancelar solicitações?</h2>
        <p class="mt-2 text-sm text-muted-foreground">
          {cancelRequests.length} {cancelRequests.length === 1 ? 'solicitação pendente' : 'solicitações pendentes'} para
          <span class="font-medium text-foreground">{formatScheduleRef(cancelOrigin)}</span>
          serão removidas.
        </p>
      </header>

      {#if cancellationError}
        <p class="text-sm text-red-600" role="alert">{cancellationError}</p>
      {/if}

      <div class="flex justify-end gap-3 border-t pt-4">
        <button
          type="button"
          class="rounded-md border border-border px-4 py-2 text-sm font-medium hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          disabled={isCancelling}
          onclick={closeCancelDialog}
        >
          Manter
        </button>
        <button
          type="button"
          class="inline-flex items-center gap-2 rounded-md bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-600 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
          disabled={isCancelling || cancelRequests.length === 0}
          onclick={confirmCancelRequests}
        >
          {#if isCancelling}
            <Loader2 class="h-4 w-4 animate-spin" />
            Cancelando...
          {:else}
            <X class="h-4 w-4" />
            Confirmar cancelamento
          {/if}
        </button>
      </div>
    </section>
  </Dialog>
</div>
