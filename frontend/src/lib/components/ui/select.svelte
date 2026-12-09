<script lang="ts">
  import type { HTMLSelectAttributes } from 'svelte/elements';

  interface Props {
    value: string;
    disabled?: boolean;
    required?: boolean;
    id?: string;
    name?: string;
    className?: string;
    onchange?: (event: Event & { target: HTMLSelectElement }) => void;
    onblur?: (event: FocusEvent) => void;
    onfocus?: (event: FocusEvent) => void;
  }

  const { 
    value, 
    disabled = false, 
    required = false, 
    id = '', 
    name = '', 
    className = '', 
    onchange, 
    onblur, 
    onfocus 
  } = $props();

  const selectId = $derived(id || `select-${Math.random().toString(36).slice(2)}`);
</script>

<select
  id={selectId}
  name={name}
  value={value}
  disabled={disabled}
  required={required}
  class="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 [&>option]:py-2 {className}"
  onchange={onchange}
  onblur={onblur}
  onfocus={onfocus}
>
  <slot />
</select>