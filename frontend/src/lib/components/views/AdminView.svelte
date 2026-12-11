<script lang="ts">
  import { Calendar, ChevronLeft, ChevronRight, Loader2, LogOut, Shield, Check, X, User } from 'lucide-svelte';
  import { Alert, Badge, Dialog, StatsPill } from '../ui';
  import { appStore } from '../../store.svelte';
  import type { EscalaItem, MovimentacaoItem } from '../../types';
  import { formatScheduleRef, parseScheduleRef } from '../../scheduleRef';

  type CalendarCell =
    | { kind: 'empty'; key: string }
    | { kind: 'day'; key: string; date: string; day: number; items: EscalaItem[]; pedidos: import('../../types').PedidoItem[]; movimentacoesSaida: MovimentacaoItem[] };

  const weekdays = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
  let calendarYear = $state(new Date().getFullYear());
  let calendarMonthIndex = $state(new Date().getMonth());
  let selectedDate = $state('');
  let showDayDialog = $state(false);
  let busyRow = $state<number | null>(null);

  const monthLabel = $derived(
    new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric', timeZone: 'UTC' })
      .format(new Date(Date.UTC(calendarYear, calendarMonthIndex, 1))),
  );

  function movOrigemDate(mov: MovimentacaoItem): string {
    return parseScheduleRef(mov.Origem)?.Data || '';
  }

  const calendarCells = $derived.by(() => {
    const firstWeekday = new Date(Date.UTC(calendarYear, calendarMonthIndex, 1)).getUTCDay();
    const daysInMonth = new Date(Date.UTC(calendarYear, calendarMonthIndex + 1, 0)).getUTCDate();
    const cells: CalendarCell[] = Array.from({ length: firstWeekday }, (_, index) => ({
      kind: 'empty', key: `empty-${index}`,
    }));
    for (let day = 1; day <= daysInMonth; day += 1) {
      const date = formatDateKey(calendarYear, calendarMonthIndex, day);
      const items = appStore.escala.filter((e) => e.Data === date);
      const pedidos = appStore.pedidos.filter((p) => p.Data === date);
      const movimentacoesSaida = appStore.movimentacoes.filter((m) => movOrigemDate(m) === date);
      cells.push({ kind: 'day', key: date, date, day, items, pedidos, movimentacoesSaida });
    }
    return cells;
  });

  const selectedItems = $derived(appStore.escala.filter((e) => e.Data === selectedDate));
  const selectedPedidos = $derived(appStore.pedidos.filter((p) => p.Data === selectedDate));
  const selectedMovimentacoesSaida = $derived(appStore.movimentacoes.filter((m) => movOrigemDate(m) === selectedDate));

  const movimentacaoGroups = $derived.by(() => {
    const groups = new Map<string, { key: string; nome: string; origem: string; items: MovimentacaoItem[] }>();
    for (const mov of appStore.movimentacoes) {
      const nome = String(mov.Nome || '').trim();
      const origem = String(mov.Origem || '').trim();
      const key = `${nome.toLowerCase()}|||${origem}`;
      const existing = groups.get(key);
      if (existing) existing.items.push(mov);
      else groups.set(key, { key, nome, origem, items: [mov] });
    }
    return Array.from(groups.values()).sort((a, b) => a.origem.localeCompare(b.origem) || a.nome.localeCompare(b.nome));
  });

  function formatDateKey(year: number, monthIndex: number, day: number): string {
    return `${year}-${String(monthIndex + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  }
  function formatDateDisplay(dateStr: string): string {
    if (!dateStr) return '';
    const [year, month, day] = dateStr.split('-');
    return `${day}/${month}/${year}`;
  }

  function relativeUntil(dateStr: string): string {
    if (!dateStr) return '';
    const [y, m, d] = dateStr.split('-').map(Number);
    if (!y || !m || !d) return '';
    const today = new Date();
    const todayMid = new Date(today.getFullYear(), today.getMonth(), today.getDate());
    const target = new Date(y, m - 1, d);
    const diffDays = Math.round((target.getTime() - todayMid.getTime()) / 86400000);
    const abs = Math.abs(diffDays);
    const future = diffDays >= 0;
    const prefix = future ? 'em ' : 'há ';
    if (diffDays === 0) return 'hoje';
    const unit = (n: number, singular: string, plural: string) => `${prefix}${n} ${n === 1 ? singular : plural}`;

    if (abs > 56) {
      const months = Math.max(1, Math.round(abs / 30));
      return unit(months, 'mês', 'meses');
    }
    if (abs > 14) {
      const weeks = Math.max(1, Math.round(abs / 7));
      return unit(weeks, 'semana', 'semanas');
    }
    return unit(abs, 'dia', 'dias');
  }
  function changeMonth(amount: number): void {
    const next = new Date(Date.UTC(calendarYear, calendarMonthIndex + amount, 1));
    calendarYear = next.getUTCFullYear();
    calendarMonthIndex = next.getUTCMonth();
  }
  function openDay(cell: Extract<CalendarCell, { kind: 'day' }>) {
    selectedDate = cell.date;
    showDayDialog = true;
  }
  function namesOf(item: EscalaItem): string[] {
    return [item['Mulher 1'], item['Mulher 2'], item['Homem 1'], item['Homem 2']]
      .map((v) => String(v || '').trim()).filter(Boolean);
  }
  async function approvePedido(row?: number) {
    if (!row || busyRow) return;
    busyRow = row;
    try { await appStore.adminApprovePedido(row); } finally { busyRow = null; }
  }
  async function rejectPedido(row?: number) {
    if (!row || busyRow || !confirm('Rejeitar este pedido?')) return;
    busyRow = row;
    try { await appStore.adminRejectPedido(row); } finally { busyRow = null; }
  }
  async function approveMov(row?: number) {
    if (!row || busyRow) return;
    if (!confirm('Aprovar esta movimentação? A escala será atualizada e as outras opções da mesma origem serão removidas.')) return;
    busyRow = row;
    try { await appStore.adminApproveMovimentacao(row); } finally { busyRow = null; }
  }
  async function rejectMov(row?: number) {
    if (!row || busyRow || !confirm('Rejeitar esta opção de movimentação?')) return;
    busyRow = row;
    try { await appStore.adminRejectMovimentacao(row); } finally { busyRow = null; }
  }
  function handleDisconnect() {
    if (confirm('Deseja sair? Você precisará do link de convite para acessar novamente.')) appStore.disconnect();
  }
</script>

<div class="min-h-screen bg-background">
  <header class="border-b bg-card sticky top-0 z-10">
    <div class="container mx-auto px-4 py-3 flex items-center justify-between">
      <div class="flex items-center gap-3">
        <div class="flex h-8 w-8 items-center justify-center rounded-full bg-primary/10">
          <Shield class="h-5 w-5 text-primary" />
        </div>
        <div>
          <h1 class="font-bold">Escala</h1>
          <p class="text-xs text-muted-foreground">Visão Admin</p>
        </div>
      </div>
      <div class="flex items-center gap-2">
        <span class="text-sm text-muted-foreground hidden sm:block">{appStore.usuarioNome}</span>
        <Badge variant="secondary">Admin</Badge>
        <button type="button" class="inline-flex h-9 w-9 items-center justify-center rounded-md hover:bg-accent" onclick={handleDisconnect} aria-label="Sair" title="Sair">
          <LogOut class="h-4 w-4" />
        </button>
      </div>
    </div>
  </header>

  <main class="container mx-auto px-4 py-6 space-y-6">
    {#if appStore.error}
      <Alert variant="destructive" dismissible={false}>
        <div class="flex items-center justify-between gap-4">
          <span>{appStore.error}</span>
          <button type="button" class="text-sm underline" onclick={() => appStore.retry()}>Tentar novamente</button>
        </div>
      </Alert>
    {/if}

    <StatsPill items={[
      { label: 'Eventos', value: appStore.escala.length, tone: 'primary' },
      { label: 'Pedidos', value: appStore.pedidos.length, tone: 'blue' },
      { label: 'Movimentações', value: appStore.movimentacoes.length, tone: 'green' },
    ]} />

    <section class="space-y-4">
      <div class="space-y-3">
        <div>
          <h2 class="text-xl font-semibold">Escala</h2>
          <p class="text-sm text-muted-foreground">Clique em um dia para ver os detalhes.</p>
        </div>
        <div class="flex items-center justify-between gap-3">
          <button type="button" class="inline-flex h-10 w-10 items-center justify-center rounded-md border border-border text-foreground hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary" onclick={() => changeMonth(-1)} aria-label="Mês anterior"><ChevronLeft class="h-5 w-5" /></button>
          <h3 class="text-center font-semibold capitalize" aria-live="polite">{monthLabel}</h3>
          <button type="button" class="inline-flex h-10 w-10 items-center justify-center rounded-md border border-border text-foreground hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary" onclick={() => changeMonth(1)} aria-label="Próximo mês"><ChevronRight class="h-5 w-5" /></button>
        </div>
      </div>

      <div class="rounded-lg border border-border bg-card p-3 sm:p-4">
        <div class="grid grid-cols-7 gap-2 text-center text-xs font-medium text-muted-foreground">
          {#each weekdays as weekday}<div class="py-2">{weekday}</div>{/each}
        </div>
        <div class="grid grid-cols-7 gap-2">
          {#each calendarCells as cell (cell.key)}
            {#if cell.kind === 'empty'}
              <div class="aspect-square rounded-md"></div>
            {:else}
              <button type="button" class={`relative aspect-square overflow-hidden rounded-md border p-1.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:cursor-not-allowed disabled:opacity-40 ${cell.movimentacoesSaida.length > 0 ? 'border-rose-300 bg-rose-50 text-rose-900 hover:bg-rose-100' : cell.pedidos.length > 0 ? 'border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100' : cell.items.length > 0 ? 'border-primary/30 bg-primary/10 text-primary hover:bg-primary/20' : 'border-border bg-card text-muted-foreground'}`} onclick={() => openDay(cell)} disabled={cell.items.length === 0 && cell.pedidos.length === 0 && cell.movimentacoesSaida.length === 0} aria-label={`${formatDateDisplay(cell.date)}: ${cell.items.length} evento(s), ${cell.pedidos.length} pedido(s), ${cell.movimentacoesSaida.length} saída(s)`}>
                <span class="absolute right-1.5 top-1.5 flex items-center gap-0.5" aria-hidden="true">
                  {#if cell.items.length > 0}
                    <span class="flex items-center">
                      <span class="h-[5px] w-[5px] rounded-full bg-primary"></span>
                      {#if cell.items.length > 1}
                        <span class="-ml-[2px] h-[5px] w-[5px] rounded-full bg-primary"></span>
                      {/if}
                    </span>
                  {/if}
                  {#if cell.pedidos.length > 0}
                    <span class="flex items-center">
                      <span class="h-[5px] w-[5px] rounded-full bg-amber-500"></span>
                      {#if cell.pedidos.length > 1}
                        <span class="-ml-[2px] h-[5px] w-[5px] rounded-full bg-amber-500"></span>
                      {/if}
                    </span>
                  {/if}
                  {#if cell.movimentacoesSaida.length > 0}
                    <span class="flex items-center">
                      <span class="h-[5px] w-[5px] rounded-full bg-rose-500"></span>
                      {#if cell.movimentacoesSaida.length > 1}
                        <span class="-ml-[2px] h-[5px] w-[5px] rounded-full bg-rose-500"></span>
                      {/if}
                    </span>
                  {/if}
                </span>
                {#if cell.items.length > 0 || cell.pedidos.length > 0 || cell.movimentacoesSaida.length > 0}
                  <span class="absolute bottom-1 left-1.5 text-sm font-semibold leading-none">{cell.day}</span>
                {:else}
                  <span class="flex h-full w-full items-center justify-center text-base font-medium leading-none">{cell.day}</span>
                {/if}
              </button>
            {/if}
          {/each}
        </div>
      </div>
    </section>

    <section class="space-y-3">
      <h2 class="text-xl font-semibold">Pedidos</h2>
      {#if appStore.pedidos.length === 0}
        <div class="rounded-lg border border-dashed border-border p-6 text-center text-muted-foreground">Nenhum pedido pendente.</div>
      {:else}
        <div class="space-y-3">
          {#each appStore.pedidos as pedido (pedido.row)}
            <div class="rounded-lg border border-border bg-card p-4 space-y-3">
              <div class="space-y-1">
                <div class="font-medium">{pedido.Evento}</div>
                <div class="text-sm text-muted-foreground">{formatDateDisplay(pedido.Data)} ({relativeUntil(pedido.Data)})</div>
                <div class="text-sm text-muted-foreground flex flex-wrap items-center gap-x-1 gap-y-0.5">
                  <span>{pedido.Requerente}</span>
                  <span aria-hidden="true">•</span>
                  <span class="inline-flex items-center gap-1">{pedido.Tamanho}<User class="h-3.5 w-3.5" aria-hidden="true" /><span class="sr-only">{pedido.Tamanho === 1 ? 'pessoa' : 'pessoas'}</span></span>
                  <span aria-hidden="true">•</span>
                  <span>{pedido.Recorrência || pedido.Recorrencia || 'única'}</span>
                </div>
              </div>
              <div class="flex flex-wrap gap-2">
                <button type="button" class="inline-flex h-9 items-center gap-1 rounded-md bg-primary px-3 text-sm text-white disabled:opacity-50" disabled={busyRow === pedido.row} onclick={() => approvePedido(pedido.row)}>
                  {#if busyRow === pedido.row}<Loader2 class="h-4 w-4 animate-spin" />{:else}<Check class="h-4 w-4" />{/if}Aprovar
                </button>
                <button type="button" class="inline-flex h-9 items-center gap-1 rounded-md border border-border px-3 text-sm hover:bg-accent disabled:opacity-50" disabled={busyRow === pedido.row} onclick={() => rejectPedido(pedido.row)}><X class="h-4 w-4" />Rejeitar</button>
              </div>
            </div>
          {/each}
        </div>
      {/if}
    </section>

    <section class="space-y-3">
      <h2 class="text-xl font-semibold">Movimentações</h2>
      <p class="text-sm text-muted-foreground">Opções do mesmo usuário para a mesma origem aparecem agrupadas; aprovar uma remove as outras.</p>
      {#if movimentacaoGroups.length === 0}
        <div class="rounded-lg border border-dashed border-border p-6 text-center text-muted-foreground">Nenhuma movimentação pendente.</div>
      {:else}
        <div class="space-y-3">
          {#each movimentacaoGroups as group (group.key)}
            <div class="rounded-lg border border-border bg-card p-4 space-y-3">
              <div>
                <div class="font-medium">{group.nome}</div>
                <div class="text-sm text-muted-foreground">Origem: {formatScheduleRef(group.origem)}</div>
              </div>
              <div class="space-y-3">
                {#each group.items as mov (mov.row)}
                  <div class="rounded-lg border border-border bg-card p-4 space-y-3">
                    <div class="space-y-1">
                      <div class="font-medium">Destino</div>
                      <div class="text-sm text-muted-foreground">{formatScheduleRef(mov.Destino)}</div>
                    </div>
                    <div class="flex flex-wrap gap-2">
                      <button type="button" class="inline-flex h-9 items-center gap-1 rounded-md bg-primary px-3 text-sm text-white disabled:opacity-50" disabled={busyRow === mov.row} onclick={() => approveMov(mov.row)}>
                        {#if busyRow === mov.row}<Loader2 class="h-4 w-4 animate-spin" />{:else}<Check class="h-4 w-4" />{/if}Aprovar
                      </button>
                      <button type="button" class="inline-flex h-9 items-center gap-1 rounded-md border border-border px-3 text-sm hover:bg-accent disabled:opacity-50" disabled={busyRow === mov.row} onclick={() => rejectMov(mov.row)}><X class="h-4 w-4" />Rejeitar</button>
                    </div>
                  </div>
                {/each}
              </div>
            </div>
          {/each}
        </div>
      {/if}
    </section>
  </main>

  <Dialog open={showDayDialog} onClose={() => (showDayDialog = false)} onOpenChange={(v: boolean) => { showDayDialog = v; }}>
    <div class="space-y-4">
      <div class="flex items-center justify-between gap-4">
        <h2 class="text-lg font-semibold">{selectedDate ? `Dia ${formatDateDisplay(selectedDate)}` : 'Dia'}</h2>
      </div>

      {#if selectedPedidos.length > 0}
        <div class="space-y-3">
          <h3 class="text-sm font-semibold text-amber-800">Pedidos</h3>
          {#each selectedPedidos as pedido (pedido.row)}
            <div class="rounded-lg border border-amber-200 bg-amber-50/40 p-4 space-y-3">
              <div class="space-y-1">
                <div class="font-medium">{pedido.Evento}</div>
                <div class="text-sm text-muted-foreground">{formatDateDisplay(pedido.Data)} ({relativeUntil(pedido.Data)})</div>
                <div class="text-sm text-muted-foreground flex flex-wrap items-center gap-x-1 gap-y-0.5">
                  <span>{pedido.Requerente}</span>
                  <span aria-hidden="true">•</span>
                  <span class="inline-flex items-center gap-1">{pedido.Tamanho}<User class="h-3.5 w-3.5" aria-hidden="true" /><span class="sr-only">{pedido.Tamanho === 1 ? 'pessoa' : 'pessoas'}</span></span>
                  <span aria-hidden="true">•</span>
                  <span>{pedido.Recorrência || pedido.Recorrencia || 'única'}</span>
                </div>
              </div>
              <div class="flex flex-wrap gap-2">
                <button type="button" class="inline-flex h-9 items-center gap-1 rounded-md bg-primary px-3 text-sm text-white disabled:opacity-50" disabled={busyRow === pedido.row} onclick={() => approvePedido(pedido.row)}>
                  {#if busyRow === pedido.row}<Loader2 class="h-4 w-4 animate-spin" />{:else}<Check class="h-4 w-4" />{/if}Aprovar
                </button>
                <button type="button" class="inline-flex h-9 items-center gap-1 rounded-md border border-border px-3 text-sm hover:bg-accent disabled:opacity-50" disabled={busyRow === pedido.row} onclick={() => rejectPedido(pedido.row)}><X class="h-4 w-4" />Rejeitar</button>
              </div>
            </div>
          {/each}
        </div>
      {/if}

      {#if selectedMovimentacoesSaida.length > 0}
        <div class="space-y-3">
          <h3 class="text-sm font-semibold text-rose-800">Saídas solicitadas (precisa substituir)</h3>
          {#each selectedMovimentacoesSaida as mov (mov.row)}
            <div class="rounded-lg border border-rose-200 bg-rose-50/40 p-4 space-y-3">
              <div class="space-y-1">
                <div class="font-medium">{mov.Nome}</div>
                <div class="text-sm text-muted-foreground">Origem: {formatScheduleRef(mov.Origem)}</div>
                <div class="text-sm text-muted-foreground">Destino: {formatScheduleRef(mov.Destino)}</div>
              </div>
              <div class="flex flex-wrap gap-2">
                <button type="button" class="inline-flex h-9 items-center gap-1 rounded-md bg-primary px-3 text-sm text-white disabled:opacity-50" disabled={busyRow === mov.row} onclick={() => approveMov(mov.row)}>
                  {#if busyRow === mov.row}<Loader2 class="h-4 w-4 animate-spin" />{:else}<Check class="h-4 w-4" />{/if}Aprovar
                </button>
                <button type="button" class="inline-flex h-9 items-center gap-1 rounded-md border border-border px-3 text-sm hover:bg-accent disabled:opacity-50" disabled={busyRow === mov.row} onclick={() => rejectMov(mov.row)}><X class="h-4 w-4" />Rejeitar</button>
              </div>
            </div>
          {/each}
        </div>
      {/if}

      <div class="space-y-3">
        <h3 class="text-sm font-semibold">Escala</h3>
        {#if selectedItems.length === 0}
          <p class="text-sm text-muted-foreground">Nenhum evento nesta data.</p>
        {:else}
          <div class="space-y-3">
            {#each selectedItems as item (`${item.Tipo}-${item.Data}`)}
              <div class="rounded-md border border-border p-3">
                <div class="font-medium">{item.Tipo}</div>
                <div class="mt-2 flex flex-wrap gap-2">
                  {#each namesOf(item) as name}
                    <span class="inline-flex items-center rounded-full border border-border bg-white px-2.5 py-1 text-xs font-medium">{name}</span>
                  {/each}
                  {#if namesOf(item).length === 0}
                    <span class="text-sm text-muted-foreground">Sem nomes preenchidos.</span>
                  {/if}
                </div>
              </div>
            {/each}
          </div>
        {/if}
      </div>
    </div>
  </Dialog>
</div>
