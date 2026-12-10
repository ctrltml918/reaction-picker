<script lang="ts">
  import { onMount } from "svelte";
  import {
    closeContextMenu,
    getContextMenu,
    selectContextAction,
    subscribeToContextMenu,
    type ContextMenuState,
  } from "./menu";
  import { renderIcon } from "../icons";

  let menu = $state<ContextMenuState | null>(getContextMenu());
  let element = $state<HTMLDivElement>();
  let left = $state(8);
  let top = $state(8);

  onMount(() => subscribeToContextMenu((nextMenu) => {
    menu = nextMenu;
    if (nextMenu) {
      left = Math.max(8, Math.min(nextMenu.x, window.innerWidth - 188));
      top = Math.max(8, Math.min(nextMenu.y, window.innerHeight - 328));
    }
  }));

  $effect(() => {
    if (!menu || !element) return;
    const activeMenu = menu;
    requestAnimationFrame(() => {
      if (menu !== activeMenu || !element) return;
      const rect = element.getBoundingClientRect();
      left = Math.max(8, Math.min(activeMenu.x, window.innerWidth - rect.width - 8));
      top = Math.max(8, Math.min(activeMenu.y, window.innerHeight - rect.height - 8));
    });
  });

  function handleWindowClick(event: MouseEvent) {
    if (menu && event.target instanceof Node && !element?.contains(event.target)) {
      closeContextMenu();
    }
  }
</script>

<svelte:window onclick={handleWindowClick} />

{#if menu}
  <div
    bind:this={element}
    id="ctx-menu"
    class="ctx-menu fluent-flyout"
    role="menu"
    tabindex="-1"
    style="left:{left}px;top:{top}px"
  >
    {#each menu.actions as action, index (`${index}:${typeof action === "string" ? action : action.id}`)}
      {#if action === "separator"}
        <div class="flyout-sep"></div>
      {:else}
        <button
          type="button"
          class="flyout-item"
          class:danger={action.danger}
          role="menuitem"
          onclick={() => selectContextAction(action.id)}
        >
          <span class="flyout-icon">{@html renderIcon(action.icon)}</span>
          <span class="flyout-label">{action.label}</span>
        </button>
      {/if}
    {/each}
  </div>
{/if}
