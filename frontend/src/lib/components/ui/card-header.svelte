<script lang="ts">
  interface Props {
    className?: string;
  }

  const { className = '' } = $props();
</script>

<div class="flex flex-col space-y-1.5 p-6 {className}">
  <slot />
</div>