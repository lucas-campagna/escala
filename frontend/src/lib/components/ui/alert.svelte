<script lang="ts">
  import { tv, type VariantProps } from 'tailwind-variants';
  import { X } from 'lucide-svelte';
  import Button from './button.svelte';

  const alertVariants = tv({
    base: 'relative w-full rounded-lg border p-4 [&>svg~*]:pl-7 [&>svg+div]:translate-y-[-3px] [&>svg]:absolute [&>svg]:left-4 [&>svg]:top-4 [&>svg]:text-foreground',
    variants: {
      variant: {
        default: 'bg-background text-foreground',
        destructive: 'border-red-500/50 text-red-500 dark:border-red-500 [&>svg]:text-red-500',
        success: 'border-green-500/50 text-green-500 dark:border-green-500 [&>svg]:text-green-500',
        warning: 'border-yellow-500/50 text-yellow-500 dark:border-yellow-500 [&>svg]:text-yellow-500',
      },
    },
    defaultVariants: {
      variant: 'default',
    },
  });

  type AlertVariant = VariantProps<typeof alertVariants>['variant'];

  interface Props {
    variant?: AlertVariant;
    className?: string;
    dismissible?: boolean;
    onDismiss?: () => void;
  }

  const { 
    variant = 'default', 
    className = '', 
    dismissible = false, 
    onDismiss 
  } = $props();
  
  const computedClass = $derived(alertVariants({ variant, class: className }));
</script>

<div class={computedClass} role="alert">
  <div class="grid gap-1 [&>svg]:size-4">
    <slot name="icon" />
    <div class="grid gap-1 [&>p]:leading-relaxed">
      <slot />
    </div>
  </div>
  {#if dismissible}
    <Button
      variant="ghost"
      size="icon"
      className="absolute right-4 top-4 hover:bg-transparent focus:bg-transparent"
      onclick={onDismiss}
      aria-label="Dismiss"
    >
      <X class="h-4 w-4" />
    </Button>
  {/if}
</div>