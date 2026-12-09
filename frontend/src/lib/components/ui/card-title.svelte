<script lang="ts">
  interface Props {
    className?: string;
  }

  const { className = '' } = $props();
</script>

<h3 class="text-2xl font-semibold leading-none tracking-tight {className}">
  <slot />
</h3>