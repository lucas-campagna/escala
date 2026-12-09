<script lang="ts">
  import type { HTMLInputAttributes } from 'svelte/elements';

  interface Props {
    type?: HTMLInputAttributes['type'];
    value: string;
    placeholder?: string;
    disabled?: boolean;
    required?: boolean;
    readonly?: boolean;
    id?: string;
    name?: string;
    autocomplete?: HTMLInputAttributes['autocomplete'];
    className?: string;
    oninput?: (event: Event & { target: HTMLInputElement }) => void;
    onchange?: (event: Event & { target: HTMLInputElement }) => void;
    onblur?: (event: FocusEvent) => void;
    onfocus?: (event: FocusEvent) => void;
  }

  const { 
    type = 'text', 
    value, 
    placeholder = '', 
    disabled = false, 
    required = false, 
    readonly = false, 
    id = '', 
    name = '', 
    autocomplete = 'off', 
    className = '', 
    oninput, 
    onchange, 
    onblur, 
    onfocus 
  } = $props();

  const inputId = $derived(id || `input-${Math.random().toString(36).slice(2)}`);
</script>

<input
  type={type}
  id={inputId}
  name={name}
  value={value}
  placeholder={placeholder}
  disabled={disabled}
  required={required}
  readonly={readonly}
  autocomplete={autocomplete}
  class="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background file:border-0 file:bg-transparent file:text-sm file:font-medium placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 {className}"
  oninput={oninput}
  onchange={onchange}
  onblur={onblur}
  onfocus={onfocus}
/>