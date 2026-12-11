<script lang="ts">
  interface Props {
    open: boolean;
    className?: string;
    onOpenChange?: ((value: boolean) => void) | undefined;
    onClose?: (() => void) | undefined;
  }

  const { 
    open, 
    className = '', 
    onOpenChange = undefined, 
    onClose = undefined
  }: Props = $props();
  
  let overlayRef = $state<HTMLDivElement | undefined>();
  let contentRef = $state<HTMLDivElement | undefined>();
  
  function handleOverlayClick(event: MouseEvent) {
    if (event.target === overlayRef) {
      close();
    }
  }
  
  function handleKeyDown(event: KeyboardEvent) {
    if (event.key === 'Escape') {
      close();
    }
  }
  
  function close() {
    onOpenChange?.(false);
    onClose?.();
  }
  
  // Trap focus
  function handleFocusTrap(event: KeyboardEvent) {
    if (!contentRef) return;
    const focusableElements = contentRef.querySelectorAll<HTMLElement>(
      'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'
    );
    const firstElement = focusableElements[0];
    const lastElement = focusableElements[focusableElements.length - 1];
    
    if (event.shiftKey && document.activeElement === firstElement) {
      event.preventDefault();
      lastElement?.focus();
    } else if (!event.shiftKey && document.activeElement === lastElement) {
      event.preventDefault();
      firstElement?.focus();
    }
  }

  // Dialogs stay mounted while closed. Only lock scrolling while the dialog is
  // actually open, then restore the body's previous inline overflow value.
  $effect(() => {
    if (!open) return;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    document.addEventListener('keydown', handleKeyDown);

    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = previousOverflow;
    };
  });
</script>

{#if open}
  <div
    class="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm"
    bind:this={overlayRef}
    onclick={handleOverlayClick}
    role="dialog"
    aria-modal="true"
    tabindex="-1"
  >
    <div
      class="fixed left-1/2 top-1/2 z-50 max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-lg bg-background p-6 shadow-lg"
      bind:this={contentRef}
      onkeydown={handleFocusTrap}
      role="document"
    >
      <slot {close} />
    </div>
  </div>
{/if}
