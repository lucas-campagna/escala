<script lang="ts">
  import { tv, type VariantProps } from 'tailwind-variants';

  const separatorVariants = tv({
    base: 'shrink-0 bg-border',
    variants: {
      orientation: {
        horizontal: 'h-[1px] w-full',
        vertical: 'h-full w-[1px]',
      },
      decorative: {
        true: '',
        false: 'aria-hidden="false"',
      },
    },
    defaultVariants: {
      orientation: 'horizontal',
      decorative: true,
    },
  });

  type SeparatorOrientation = VariantProps<typeof separatorVariants>['orientation'];

  interface Props {
    orientation?: SeparatorOrientation;
    decorative?: boolean;
    className?: string;
  }

  const { orientation = 'horizontal', decorative = true, className = '' } = $props();
  
  const computedClass = $derived(separatorVariants({ orientation, decorative, class: className }));
</script>

<hr
  class={computedClass}
  role={decorative ? 'none' : 'separator'}
  aria-orientation={orientation}
/>