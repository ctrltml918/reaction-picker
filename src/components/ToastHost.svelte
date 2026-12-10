<script lang="ts">
  import { onMount } from "svelte";
  import { getToasts, subscribeToToasts, type ToastItem } from "../core/toast";
  import { renderIcon } from "../icons";

  let items = $state<ToastItem[]>(getToasts());

  onMount(() => subscribeToToasts((nextItems) => {
    items = nextItems;
  }));
</script>

<div id="toast-stack" class="toast-stack" role="status" aria-live="polite">
  {#each items as item (item.id)}
    <div class="toast" class:err={item.isError} class:leaving={item.leaving}>
      <span class="toast-icon">{@html renderIcon(item.isError ? "warning" : "info", false)}</span>
      <span>{item.message}</span>
    </div>
  {/each}
</div>
