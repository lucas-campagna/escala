<script lang="ts">
  import { tv, type VariantProps } from 'tailwind-variants';

  const badgeVariants = tv({
    base: 'inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold transition-colors focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2',
    variants: {
      variant: {
        default: 'border-transparent bg-primary text-primary-foreground hover:bg-primary/80',
        secondary: 'border-transparent bg-secondary text-secondary-foreground hover:bg-secondary/80',
        destructive: 'border-transparent bg-red-600 text-white hover:bg-red-700',
        outline: 'text-foreground',
        success: 'border-transparent bg-green-600 text-white hover:bg-green-700',
        warning: 'border-transparent bg-yellow-600 text-white hover:bg-yellow-700',
      },
    },
    defaultVariants: {
      variant: 'default',
    },
  });

  type BadgeVariant = VariantProps<typeof badgeVariants>['variant'];

  interface Props {
    variant?: BadgeVariant;
    className?: string;
  }

  const { variant = 'default', className = '' } = $props();
  
  const computedClass = $derived(badgeVariants({ variant, class: className }));
</script>

<span class={computedClass}>
  <slot />
</span>