<script lang="ts">
  interface Props {
    className?: string;
  }

  const { className = '' } = $props();
</script>

<div class="flex items-center p-6 pt-0 {className}">
  <slot />
</div>