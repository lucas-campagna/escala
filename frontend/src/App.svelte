<script lang="ts">
  import { onMount } from 'svelte';
  import { AlertCircle, CalendarDays, Download, Loader2, RefreshCw, X } from 'lucide-svelte';
  import LandingPage from './lib/components/views/LandingPage.svelte';
  import SupportView from './lib/components/views/SupportView.svelte';
  import MemberView from './lib/components/views/MemberView.svelte';
  import AdminView from './lib/components/views/AdminView.svelte';
  import { appStore } from './lib/store.svelte';

  interface InstallPromptEvent extends Event {
    prompt: () => Promise<void>;
    userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
  }

  const INSTALL_DISMISSED_KEY = 'escala:pwa-install-dismissed';
  let deferredInstallPrompt = $state<InstallPromptEvent | null>(null);
  let showInstallPrompt = $state(false);
  let showIosInstallInstructions = $state(false);

  function isStandaloneApp(): boolean {
    const safariNavigator = navigator as Navigator & { standalone?: boolean };
    return (
      window.matchMedia('(display-mode: standalone)').matches ||
      safariNavigator.standalone === true
    );
  }

  function isIosDevice(): boolean {
    return (
      /iPad|iPhone|iPod/.test(navigator.userAgent) ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
    );
  }

  function installPromptWasDismissed(): boolean {
    try {
      return sessionStorage.getItem(INSTALL_DISMISSED_KEY) === 'true';
    } catch {
      return false;
    }
  }

  function dismissInstallPrompt(): void {
    showInstallPrompt = false;
    showIosInstallInstructions = false;
    deferredInstallPrompt = null;
    try {
      sessionStorage.setItem(INSTALL_DISMISSED_KEY, 'true');
    } catch {
      // The install suggestion still closes if session storage is unavailable.
    }
  }

  function handleBeforeInstallPrompt(event: Event): void {
    event.preventDefault();
    if (isStandaloneApp() || installPromptWasDismissed()) return;

    deferredInstallPrompt = event as InstallPromptEvent;
    showIosInstallInstructions = false;
    showInstallPrompt = true;
  }

  function handleAppInstalled(): void {
    deferredInstallPrompt = null;
    showInstallPrompt = false;
    showIosInstallInstructions = false;
  }

  async function installApp(): Promise<void> {
    const installPrompt = deferredInstallPrompt;
    if (!installPrompt) return;

    try {
      await installPrompt.prompt();
      const choice = await installPrompt.userChoice;
      deferredInstallPrompt = null;
      if (choice.outcome === 'accepted') {
        showInstallPrompt = false;
      } else {
        dismissInstallPrompt();
      }
    } catch (error) {
      console.warn('Escala PWA install prompt failed:', error);
      dismissInstallPrompt();
    }
  }

  onMount(() => {
    appStore.initialize();

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);

    if (!isStandaloneApp() && !installPromptWasDismissed()) {
      showIosInstallInstructions = isIosDevice();
      showInstallPrompt = true;
    }

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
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

{#if showInstallPrompt && !appStore.isLoading}
  <aside
    class="fixed bottom-4 left-1/2 z-[70] w-[calc(100%-2rem)] max-w-md -translate-x-1/2 space-y-3 rounded-2xl border border-border bg-card p-4 text-card-foreground shadow-xl"
    aria-label="Instalar o aplicativo Escala"
    aria-live="polite"
  >
    <div class="flex items-start gap-3">
      <span class="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
        <Download class="h-5 w-5" aria-hidden="true" />
      </span>
      <div class="min-w-0 flex-1">
        <p class="font-semibold">Instale o Escala</p>
        {#if showIosInstallInstructions}
          <p class="mt-1 text-sm text-muted-foreground">
            No menu Compartilhar do navegador, escolha “Adicionar à Tela de Início”.
          </p>
        {:else}
          <p class="mt-1 text-sm text-muted-foreground">
            Use o menu do navegador para escolher “Instalar aplicativo” ou “Adicionar à tela inicial”.
          </p>
        {/if}
      </div>
      <button
        type="button"
        class="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        aria-label="Fechar sugestão de instalação"
        onclick={dismissInstallPrompt}
      >
        <X class="h-4 w-4" aria-hidden="true" />
      </button>
    </div>

    {#if deferredInstallPrompt}
      <div class="flex justify-end gap-2">
        <button
          type="button"
          class="rounded-md px-3 py-2 text-sm font-medium text-muted-foreground hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          onclick={dismissInstallPrompt}
        >
          Agora não
        </button>
        <button
          type="button"
          class="inline-flex items-center gap-2 rounded-md bg-primary px-4 py-2 text-sm font-medium text-white hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
          onclick={installApp}
        >
          <Download class="h-4 w-4" aria-hidden="true" />
          Instalar
        </button>
      </div>
    {/if}
  </aside>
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
      {#if appStore.error}
        <main class="grid min-h-screen place-items-center p-6">
          <section class="w-full max-w-md rounded-2xl border border-border bg-card p-6 text-center shadow-sm" role="alert">
            <AlertCircle class="mx-auto mb-4 h-10 w-10 text-red-600" aria-hidden="true" />
            <h1 class="mb-2 text-xl font-semibold">Link inválido</h1>
            <p class="mb-5 text-sm text-muted-foreground">{appStore.error}</p>
            <button
              type="button"
              class="rounded-md bg-primary px-4 py-2 text-sm font-medium text-white hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              onclick={() => { appStore.error = null; }}
            >
              Voltar
            </button>
          </section>
        </main>
      {:else}
        <LandingPage />
      {/if}
    {:else if appStore.role === 'admin'}
      <AdminView />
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
