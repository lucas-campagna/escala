<script lang="ts">
  type Tone = 'primary' | 'green' | 'blue';

  interface StatItem {
    label: string;
    value: number;
    tone?: Tone;
  }

  interface Props {
    items: StatItem[];
  }

  const { items }: Props = $props();

  const toneClasses: Record<Tone, string> = {
    primary: 'text-primary',
    green: 'text-green-700',
    blue: 'text-blue-700',
  };

  let expanded = $state(false);
  let containerRef = $state<HTMLDivElement | undefined>();
  let triggerRef = $state<HTMLButtonElement | undefined>();
  let topOffset = $state(88);

  const accessibleLabel = $derived(
    `Estatísticas. ${items.map((item) => `${item.label}: ${item.value}`).join('. ')}. Ative para ver os detalhes.`,
  );

  function toneClass(tone: Tone | undefined): string {
    return toneClasses[tone ?? 'primary'];
  }

  $effect(() => {
    const updateTopOffset = () => {
      const header = document.querySelector('header');
      const headerHeight = header instanceof HTMLElement ? header.offsetHeight : 72;
      topOffset = headerHeight + 12;
    };

    updateTopOffset();
    window.addEventListener('resize', updateTopOffset);

    const header = document.querySelector('header');
    const observer =
      typeof ResizeObserver !== 'undefined' && header instanceof HTMLElement
        ? new ResizeObserver(updateTopOffset)
        : null;
    if (observer && header instanceof HTMLElement) observer.observe(header);

    return () => {
      window.removeEventListener('resize', updateTopOffset);
      observer?.disconnect();
    };
  });

  $effect(() => {
    if (!expanded) return;

    const handlePointerDown = (event: PointerEvent) => {
      if (containerRef && !containerRef.contains(event.target as Node)) {
        expanded = false;
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        expanded = false;
        triggerRef?.focus();
      }
    };

    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);

    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  });
</script>

<div
  class="pointer-events-none sticky z-20 -mb-6 mt-3 flex justify-center px-4"
  style={`top: ${topOffset}px;`}
>
  <div bind:this={containerRef} class="pointer-events-auto relative">
    <div
      id="schedule-stats-tooltip"
      class="absolute left-1/2 top-full z-50 mt-2 w-max min-w-60 max-w-[calc(100vw-2rem)] -translate-x-1/2 rounded-xl border border-border bg-card p-3 text-card-foreground shadow-lg"
      role="tooltip"
      hidden={!expanded}
    >
      <ul class="space-y-2">
        {#each items as item}
          <li class="flex items-center justify-between gap-6 text-sm">
            <span>{item.label}</span>
            <span class="font-semibold tabular-nums {toneClass(item.tone)}">{item.value}</span>
          </li>
        {/each}
      </ul>
    </div>

    <button
      bind:this={triggerRef}
      type="button"
      class="flex min-h-11 max-w-[calc(100vw-2rem)] items-center gap-3 rounded-full border border-border bg-card px-4 py-2 text-sm font-medium text-foreground shadow-lg transition-shadow hover:shadow-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
      aria-label={accessibleLabel}
      aria-expanded={expanded}
      aria-controls="schedule-stats-tooltip"
      aria-describedby={expanded ? 'schedule-stats-tooltip' : undefined}
      onclick={() => (expanded = !expanded)}
    >
      {#each items as item, index}
        {#if index > 0}
          <span class="text-muted-foreground" aria-hidden="true">·</span>
        {/if}
        <span class="font-semibold tabular-nums {toneClass(item.tone)}">{item.value}</span>
      {/each}
      <span class="sr-only">Toque ou clique para ver os detalhes</span>
    </button>
  </div>
</div>
