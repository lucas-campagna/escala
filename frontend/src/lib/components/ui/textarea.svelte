<script lang="ts">
  import type { HTMLTextareaAttributes } from 'svelte/elements';

  interface Props {
    value?: string;
    placeholder?: string;
    disabled?: boolean;
    required?: boolean;
    readonly?: boolean;
    id?: string;
    name?: string;
    rows?: number;
    className?: string;
    oninput?: (event: Event & { target: HTMLTextAreaElement }) => void;
    onchange?: (event: Event & { target: HTMLTextAreaElement }) => void;
    onblur?: (event: FocusEvent) => void;
    onfocus?: (event: FocusEvent) => void;
  }

  const { 
    value = '', 
    placeholder = '', 
    disabled = false, 
    required = false, 
    readonly = false, 
    id = '', 
    name = '', 
    rows = 3, 
    className = '', 
    oninput, 
    onchange, 
    onblur, 
    onfocus 
  } = $props();

  const textareaId = $derived(id || `textarea-${Math.random().toString(36).slice(2)}`);
</script>

<textarea
  id={textareaId}
  name={name}
  value={value}
  placeholder={placeholder}
  disabled={disabled}
  required={required}
  readonly={readonly}
  rows={rows}
  class="flex min-h-[80px] w-full rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 {className}"
  oninput={oninput}
  onchange={onchange}
  onblur={onblur}
  onfocus={onfocus}
/>