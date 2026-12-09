<script lang="ts">
  interface Props {
    className?: string;
  }

  const { className = '' } = $props();
</script>

<div class="rounded-lg border bg-card text-card-foreground shadow-sm {className}">
  <slot />
</div>