<script lang="ts">
  interface Props {
    className?: string;
  }

  const { className = '' } = $props();
</script>

<p class="text-sm text-muted-foreground {className}">
  <slot />
</p>