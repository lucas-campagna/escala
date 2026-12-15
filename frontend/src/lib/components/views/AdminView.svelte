<script lang="ts">
  import { Calendar, ChevronLeft, ChevronRight, Loader2, LogOut, Shield, Check, X, User, Plus, Copy, ExternalLink, MoreHorizontal, RotateCcw, Trash2, Edit } from 'lucide-svelte';
  import { Alert, Badge, Button, Dialog, Input, Label } from '../ui';
  import { appStore } from '../../store.svelte';
  import type { EscalaItem, MovimentacaoItem } from '../../types';
  import { formatScheduleRef, parseScheduleRef } from '../../scheduleRef';
  import { buildApiUrl } from '../../credentials';
  import { adminGetInvite, adminRotateUserToken } from '../../api';

  type CalendarCell =
    | { kind: 'empty'; key: string }
    | { kind: 'day'; key: string; date: string; day: number; items: EscalaItem[]; pedidos: import('../../types').PedidoItem[]; movimentacoesSaida: MovimentacaoItem[] };

  const weekdays = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
  let calendarYear = $state(new Date().getFullYear());
  let calendarMonthIndex = $state(new Date().getMonth());
  let selectedDate = $state('');
  let showDayDialog = $state(false);
  let busyRow = $state<number | null>(null);
  let showAddForm = $state(false);
  let isSubmitting = $state(false);
  let formErrors = $state<Record<string, string>>({});
  let formData = $state({ Evento: '', Tamanho: 1 });
  let showUserModal = $state(false);

  // Add User form state
  let showAddUser = $state(false);
  let userFormData = $state({ Nome: '', Escalado: true, Admin: false });
  let userFormErrors = $state<Record<string, string>>({});
  let userFormSubmitting = $state(false);
  let lastInviteUrl = $state<string>('');
  let showInviteUrl = $state(false);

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
    showAddForm = false;
    formErrors = {};
    formData = { Evento: '', Tamanho: 1 };
  }

  function openAddForm() {
    showAddForm = true;
    formErrors = {};
    formData = { Evento: '', Tamanho: 1 };
  }

  function validateForm(): boolean {
    const errors: Record<string, string> = {};
    if (!formData.Evento.trim()) errors.Evento = 'Evento é obrigatório';
    if (!formData.Tamanho || formData.Tamanho < 1 || formData.Tamanho > 4) errors.Tamanho = 'Informe de 1 a 4 membros';
    formErrors = errors;
    return Object.keys(errors).length === 0;
  }

  async function handleCreatePedido() {
    if (!validateForm() || isSubmitting) return;
    isSubmitting = true;
    try {
      const saved = await appStore.createPedido({
        Data: selectedDate,
        Requerente: appStore.usuarioNome || '',
        Evento: formData.Evento.trim(),
        Recorrência: 'única',
        Tamanho: formData.Tamanho,
      });
      if (saved) {
        showAddForm = false;
        formData = { Evento: '', Tamanho: 1 };
        formErrors = {};
      }
    } finally {
      isSubmitting = false;
    }
  }

  function openAddUser() {
    showAddUser = true;
    showInviteUrl = false;
    lastInviteUrl = '';
    userFormData = { Nome: '', Escalado: true, Admin: false };
    userFormErrors = {};
  }

  async function copyInviteUrlForUser(u: { row: number; Nome: string; Escalado: boolean; Admin: boolean }) {
    try {
      const response = await adminGetInvite(appStore.credentials!, u.row);
      if (response.ok && response.invite_url) {
        await navigator.clipboard.writeText(response.invite_url);
        alert('Link de convite copiado!');
      } else {
        alert(response.error || 'Erro ao obter link de convite');
      }
    } catch (e) {
      alert('Erro de conexão');
    }
  }

  async function rotateUserToken(u: { row: number; Nome: string; Escalado: boolean; Admin: boolean }) {
    if (!confirm(`Rotacionar token de ${u.Nome}? O link antigo deixará de funcionar.`)) return;
    try {
      const response = await adminRotateUserToken(appStore.credentials!, u.row);
      if (response.ok) {
        alert('Token rotacionado! Novo link de convite disponível.');
      } else {
        alert(response.error || 'Erro ao rotacionar token');
      }
    } catch (e) {
      alert('Erro de conexão');
    }
  }

  function validateUserForm(): boolean {
    const errors: Record<string, string> = {};
    if (!userFormData.Nome.trim()) errors.Nome = 'Nome é obrigatório';
    userFormErrors = errors;
    return Object.keys(errors).length === 0;
  }

  async function handleCreateUser() {
    if (!validateUserForm() || userFormSubmitting) return;
    userFormSubmitting = true;
    try {
      const response = await fetch(`${buildApiUrl(appStore.credentials!.deployment_id)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({
          recurso: 'usuarios',
          acao: 'create',
          token: appStore.credentials!.access_token,
          Nome: userFormData.Nome.trim(),
          Escalado: userFormData.Escalado,
          Admin: userFormData.Admin,
        }),
      });
      const text = await response.text();
      let data: any = {};
      try { data = JSON.parse(text); } catch {}
      if (data.ok && data.invite_url) {
        lastInviteUrl = data.invite_url;
        showInviteUrl = true;
        userFormData = { Nome: '', Escalado: true, Admin: false };
      } else {
        userFormErrors = { submit: data.error || 'Erro ao criar usuário' };
      }
    } finally {
      userFormSubmitting = false;
    }
  }

  function copyInviteUrl() {
    navigator.clipboard.writeText(lastInviteUrl);
  }

  function openInviteUrl() {
    window.open(lastInviteUrl, '_blank');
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
        <Button variant="ghost" size="icon" onclick={() => (showUserModal = true)} aria-label="Gerenciar usuários">
          <MoreHorizontal class="h-5 w-5" />
        </Button>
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
              <button type="button" class={`relative aspect-square overflow-hidden rounded-md border p-1.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${cell.movimentacoesSaida.length > 0 ? 'border-rose-300 bg-rose-50 text-rose-900 hover:bg-rose-100' : cell.pedidos.length > 0 ? 'border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100' : cell.items.length > 0 ? 'border-primary/30 bg-primary/10 text-primary hover:bg-primary/20' : 'border-border bg-card text-muted-foreground hover:bg-accent'}`} onclick={() => openDay(cell)} aria-label={`${formatDateDisplay(cell.date)}: ${cell.items.length} evento(s), ${cell.pedidos.length} pedido(s), ${cell.movimentacoesSaida.length} saída(s). Clique para ver detalhes ou adicionar evento.`}>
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

      <div class="border-t pt-4 space-y-3">
        {#if showAddForm}
          <h3 class="text-sm font-semibold">Novo evento</h3>
          <form class="space-y-4" onsubmit={(e) => { e.preventDefault(); handleCreatePedido(); }}>
            <div class="space-y-2">
              <Label for="admin-evento">Nome do evento *</Label>
              <Input id="admin-evento" type="text" value={formData.Evento} onchange={(e) => formData.Evento = (e.target as HTMLInputElement).value} placeholder="Ex: Culto, Casamento..." className={formErrors.Evento ? 'border-red-500 focus:ring-red-500' : ''} />
              {#if formErrors.Evento}<p class="text-sm text-red-500">{formErrors.Evento}</p>{/if}
            </div>
            <div class="space-y-2">
              <div class="flex items-center justify-between gap-3">
                <Label for="admin-tamanho">Quantidade de membros *</Label>
                <span class="inline-flex h-8 min-w-8 items-center justify-center rounded-md border border-border bg-muted px-2 text-sm font-semibold">{formData.Tamanho}</span>
              </div>
              <input
                id="admin-tamanho"
                type="range"
                min="1"
                max="4"
                step="1"
                value={formData.Tamanho}
                oninput={(e) => (formData.Tamanho = Number((e.currentTarget as HTMLInputElement).value))}
                class="w-full accent-[hsl(var(--primary))]"
                aria-label="Quantidade de membros"
              />
              <div class="flex justify-between text-xs text-muted-foreground px-0.5">
                <span>1</span><span>2</span><span>3</span><span>4</span>
              </div>
              {#if formErrors.Tamanho}<p class="text-sm text-red-500">{formErrors.Tamanho}</p>{/if}
            </div>
            <div class="flex justify-end gap-2">
              <Button variant="outline" onclick={() => { showAddForm = false; formErrors = {}; }}>Cancelar</Button>
              <Button type="submit" disabled={isSubmitting}>
                {#if isSubmitting}<Loader2 class="mr-2 h-4 w-4 animate-spin" />Salvando...{:else}Adicionar{/if}
              </Button>
            </div>
          </form>
        {:else}
          <Button variant="outline" className="w-full" onclick={openAddForm}>
            <Plus class="mr-2 h-4 w-4" />
            Adicionar evento
          </Button>
        {/if}
      </div>
    </div>
  </Dialog>

  <!-- Add User Dialog -->
  <Dialog open={showAddUser} onOpenChange={(v: boolean) => { showAddUser = v; if (!v) showInviteUrl = false; }}>
    <div class="space-y-6">
      {#if showInviteUrl && lastInviteUrl}
        <div class="space-y-4">
          <h2 class="text-xl font-semibold">Usuário criado!</h2>
          <Alert variant="success">
            <div class="space-y-2">
              <p class="text-sm">O link de convite foi gerado. Compartilhe com o novo usuário:</p>
              <div class="flex gap-2">
                <Input
                  id="invite-url"
                  type="text"
                  value={lastInviteUrl}
                  readonly
                  className="flex-1 bg-muted"
                />
                <Button variant="outline" onclick={copyInviteUrl} aria-label="Copiar link">
                  <Copy class="h-4 w-4" />
                </Button>
                <Button variant="outline" onclick={openInviteUrl} aria-label="Abrir link">
                  <ExternalLink class="h-4 w-4" />
                </Button>
              </div>
              <p class="text-xs text-muted-foreground">O link contém o token de acesso. Guarde com segurança.</p>
            </div>
          </Alert>
          <Button variant="outline" className="w-full" onclick={() => { showInviteUrl = false; lastInviteUrl = ''; userFormData = { Nome: '', Escalado: true, Admin: false }; }}>
            <Plus class="mr-2 h-4 w-4" />
            Adicionar outro usuário
          </Button>
        </div>
      {:else}
        <h2 class="text-xl font-semibold">Adicionar novo usuário</h2>
        <form class="space-y-4" onsubmit={(e) => { e.preventDefault(); handleCreateUser(); }}>
          <div class="space-y-2">
            <Label for="user-nome">Nome *</Label>
            <Input
              id="user-nome"
              type="text"
              value={userFormData.Nome}
              onchange={(e) => userFormData.Nome = (e.target as HTMLInputElement).value}
              placeholder="Ex: João Silva"
              className={userFormErrors.Nome ? 'border-red-500 focus:ring-red-500' : ''}
              autofocus
            />
            {#if userFormErrors.Nome}<p class="text-sm text-red-500">{userFormErrors.Nome}</p>{/if}
          </div>
          <div class="space-y-2">
            <Label class="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={userFormData.Escalado}
                onchange={(e) => userFormData.Escalado = (e.target as HTMLInputElement).checked}
                class="h-4 w-4 rounded border-border text-primary focus:ring-primary"
              />
              <span>Escalado (pode ser escalado)</span>
            </Label>
            <p class="text-xs text-muted-foreground ml-6">Se desmarcado, o usuário verá a visão de Suporte.</p>
          </div>
          <div class="space-y-2">
            <Label class="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={userFormData.Admin}
                onchange={(e) => userFormData.Admin = (e.target as HTMLInputElement).checked}
                class="h-4 w-4 rounded border-border text-primary focus:ring-primary"
              />
              <span>Admin (acesso total + gerenciar usuários/pedidos)</span>
            </Label>
            <p class="text-xs text-muted-foreground ml-6">Admin ignora a configuração de Escalado.</p>
          </div>
          {#if userFormErrors.submit}<p class="text-sm text-red-500">{userFormErrors.submit}</p>{/if}
          <div class="flex justify-end gap-2 pt-2">
            <Button variant="outline" onclick={() => { showAddUser = false; userFormErrors = {}; }}>Cancelar</Button>
            <Button type="submit" disabled={userFormSubmitting}>
              {#if userFormSubmitting}<Loader2 class="mr-2 h-4 w-4 animate-spin" />Criando...{:else}Criar usuário{/if}
            </Button>
          </div>
        </form>
      {/if}
    </div>
  </Dialog>

  <!-- User Management Modal -->
  <Dialog open={showUserModal} onOpenChange={(v: boolean) => { showUserModal = v; }}>
    <div class="space-y-6">
      <div class="flex items-center justify-between">
        <h2 class="text-xl font-semibold">Gerenciar usuários</h2>
        <Button variant="outline" className="gap-1" onclick={openAddUser}>
          <Plus class="h-4 w-4" /> Adicionar
        </Button>
      </div>

      {#if appStore.usuarios.length === 0}
        <div class="rounded-lg border border-dashed border-border p-6 text-center text-muted-foreground">
          Nenhum usuário encontrado.
        </div>
      {:else}
        <div class="space-y-2 max-h-96 overflow-y-auto">
          {#each appStore.usuarios as u (u.row)}
            <div class="flex items-center justify-between gap-3 rounded-lg border border-border bg-card p-3">
              <div class="flex-1 min-w-0">
                <p class="text-sm font-medium truncate">{u.Nome}</p>
                <p class="text-xs text-muted-foreground flex items-center gap-1">
                  <span>{u.Escalado ? 'Escalado' : 'Suporte'}</span>
                  {#if u.Admin}
                    <Badge variant="secondary" className="text-[10px] h-4 px-1.5">Admin</Badge>
                  {/if}
                </p>
              </div>
              <div class="flex items-center gap-1 shrink-0">
                <Button
                  variant="ghost"
                  size="icon"
                  onclick={() => copyInviteUrlForUser(u)}
                  title="Copiar link de convite"
                  aria-label="Copiar link de convite"
                >
                  <Copy class="h-4 w-4" />
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  onclick={() => rotateUserToken(u)}
                  title="Rotacionar token"
                  aria-label="Rotacionar token"
                >
                  <RotateCcw class="h-4 w-4" />
                </Button>
              </div>
            </div>
          {/each}
        </div>
      {/if}

      <div class="border-t pt-4 flex justify-end gap-2">
        <Button variant="outline" onclick={handleDisconnect}>
          <LogOut class="mr-2 h-4 w-4" /> Sair
        </Button>
      </div>
    </div>
  </Dialog>
</div>
