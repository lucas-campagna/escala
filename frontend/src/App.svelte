<script lang="ts">
  import { onMount } from 'svelte';
  import { AlertCircle, CalendarDays, Loader2, RefreshCw } from 'lucide-svelte';
  import LandingPage from './lib/components/views/LandingPage.svelte';
  import SupportView from './lib/components/views/SupportView.svelte';
  import MemberView from './lib/components/views/MemberView.svelte';
  import { appStore } from './lib/store.svelte';

  // Initialize app on mount
  onMount(() => {
    appStore.initialize();
  });
</script>

<svelte:head>
  <title>Escala</title>
  <meta name="description" content="Escalas e solicitações" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
</svelte:head>

{#if appStore.isSyncing}
  <div
    class="pointer-events-none fixed left-1/2 top-2 z-[60] -translate-x-1/2"
    role="status"
    aria-label="Sincronizando dados"
    title="Sincronizando dados"
  >
    <span class="flex h-9 w-9 items-center justify-center rounded-full border border-border bg-white text-primary shadow-md">
      <RefreshCw class="h-4 w-4 animate-spin" aria-hidden="true" />
    </span>
    <span class="sr-only">Sincronizando seus dados</span>
  </div>
{/if}

{#if appStore.isLoading}
  <div class="grid min-h-screen place-items-center bg-background p-6">
    <div class="w-full max-w-sm rounded-2xl border border-border bg-card p-8 text-center shadow-sm" role="status">
      <div class="mx-auto mb-5 flex h-14 w-14 items-center justify-center rounded-2xl bg-primary/10 text-primary">
        <CalendarDays class="h-7 w-7" aria-hidden="true" />
      </div>
      <h1 class="mb-2 text-2xl font-semibold">Escala</h1>
      <p class="text-sm text-muted-foreground">
        {appStore.credentials ? 'Carregando seus dados...' : 'Preparando seu acesso...'}
      </p>
      <Loader2 class="mx-auto mt-5 h-5 w-5 animate-spin text-primary" aria-hidden="true" />
    </div>
  </div>
{:else}
  <div class="min-h-screen bg-background">
    {#if !appStore.isAuthenticated}
      <LandingPage />
    {:else if appStore.role === 'support'}
      <SupportView />
    {:else if appStore.role === 'member'}
      <MemberView />
    {:else if appStore.error}
      <main class="grid min-h-screen place-items-center p-6">
        <section class="w-full max-w-md rounded-2xl border border-border bg-card p-6 text-center shadow-sm" role="alert">
          <AlertCircle class="mx-auto mb-4 h-10 w-10 text-red-600" aria-hidden="true" />
          <h1 class="mb-2 text-xl font-semibold">Não foi possível carregar sua escala</h1>
          <p class="mb-5 text-sm text-muted-foreground">{appStore.error}</p>
          <div class="flex flex-wrap justify-center gap-3">
            <button
              type="button"
              class="rounded-md bg-primary px-4 py-2 text-sm font-medium text-white hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              onclick={() => appStore.retry()}
            >
              Tentar novamente
            </button>
            <button
              type="button"
              class="rounded-md border border-border px-4 py-2 text-sm font-medium hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              onclick={() => appStore.disconnect()}
            >
              Desconectar
            </button>
          </div>
        </section>
      </main>
    {:else}
      <div class="grid min-h-screen place-items-center p-6">
        <p class="text-muted-foreground">Preparando seu perfil...</p>
      </div>
    {/if}
  </div>
{/if}
