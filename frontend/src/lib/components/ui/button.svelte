<script lang="ts">
  import { tv } from 'tailwind-variants';
  import type { HTMLButtonAttributes, HTMLAnchorAttributes } from 'svelte/elements';

  const buttonVariants = tv({
    base: 'inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-md text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50 active:[&_svg]:rotate-180',
    variants: {
      variant: {
        default: 'bg-primary text-white hover:bg-primary/90',
        destructive: 'bg-red-600 text-white hover:bg-red-700',
        outline: 'border border-input bg-background hover:bg-accent hover:text-accent-foreground',
        secondary: 'bg-secondary text-secondary-foreground hover:bg-secondary/80',
        ghost: 'hover:bg-accent hover:text-accent-foreground',
        link: 'text-primary underline-offset-4 hover:underline',
      },
      size: {
        default: 'h-10 px-4 py-2',
        sm: 'h-9 rounded-md px-3',
        lg: 'h-11 rounded-md px-8',
        xl: 'h-12 rounded-md px-10',
        icon: 'h-10 w-10',
      },
    },
    defaultVariants: {
      variant: 'default',
      size: 'default',
    },
  });

  type ButtonVariant = 'default' | 'destructive' | 'outline' | 'secondary' | 'ghost' | 'link';
  type ButtonSize = 'default' | 'sm' | 'lg' | 'xl' | 'icon';

  interface Props {
    variant?: ButtonVariant;
    size?: ButtonSize;
    disabled?: boolean;
    type?: HTMLButtonAttributes['type'];
    className?: string;
    onclick?: ((event: MouseEvent) => void) | undefined;
    href?: string | undefined;
  }

  const { 
    variant = 'default', 
    size = 'default', 
    disabled = false, 
    type = 'button', 
    className = '', 
    onclick = undefined, 
    href = undefined
  }: Props = $props();

  const computedClass = $derived(buttonVariants({ variant, size, class: className }));

  function handleLinkClick(event: MouseEvent) {
    if (disabled) event.preventDefault();
  }
</script>

{#if href}
  <a
    href={href}
    class={computedClass}
    aria-disabled={disabled}
    tabindex={disabled ? -1 : 0}
    onclick={handleLinkClick}
  >
    <slot />
  </a>
{:else}
  <button
    type={type}
    class={computedClass}
    disabled={disabled}
    onclick={onclick}
  >
    <slot />
  </button>
{/if}