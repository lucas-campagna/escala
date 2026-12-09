<script lang="ts">
  import { onMount } from 'svelte';
  import LandingPage from './lib/components/views/LandingPage.svelte';
  import SupportView from './lib/components/views/SupportView.svelte';
  import MemberView from './lib/components/views/MemberView.svelte';
  import { appStore } from './lib/store.svelte';
  import { Loader2 } from 'lucide-svelte';

  // Initialize app on mount
  onMount(() => {
    appStore.initialize();
  });
</script>

<svelte:head>
  <title>Escala IBC</title>
  <meta name="description" content="Sistema de escalas e solicitações - IBC" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <link rel="icon" type="image/svg+xml" href="/favicon.svg" />
</svelte:head>

<!-- Loading overlay during initialization -->
{#if appStore.isLoading && !appStore.credentials}
  <div class="fixed inset-0 z-50 flex items-center justify-center bg-background">
    <div class="flex flex-col items-center gap-4">
      <Loader2 class="h-12 w-12 text-primary animate-spin" />
      <p class="text-muted-foreground">Carregando...</p>
    </div>
  </div>
{/if}

<!-- Main App Content -->
<div class="min-h-screen bg-background">
  {#if !appStore.isLoading}
    {#if !appStore.isAuthenticated}
      <!-- Landing Page (AC-1) -->
      <LandingPage />
    {:else if appStore.role === 'support'}
      <!-- Support View (AC-7) -->
      <SupportView />
    {:else if appStore.role === 'member'}
      <!-- Member View (AC-8) -->
      <MemberView />
    {:else}
      <!-- Fallback -->
      <div class="min-h-screen flex items-center justify-center p-4">
        <div class="text-center">
          <p class="text-muted-foreground">Carregando perfil do usuário...</p>
        </div>
      </div>
    {/if}
  {/if}
</div>