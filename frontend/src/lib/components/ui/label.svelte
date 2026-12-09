<script lang="ts">
  import type { HTMLLabelAttributes } from 'svelte/elements';

  interface Props {
    for?: HTMLLabelAttributes['for'];
    className?: string;
  }

  const { for: forProp = '', className = '' } = $props();
</script>

<label
  for={forProp}
  class="text-sm font-medium leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70 {className}"
>
  <slot />
</label>