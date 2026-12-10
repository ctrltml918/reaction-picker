<script lang="ts">
  import { onMount, tick } from "svelte";
  import {
    closeDropdown,
    selectDropdownItem,
    subscribeToDropdown,
    type DropdownState,
  } from "./dropdown";
  import { renderIcon } from "../icons";

  let dropdown = $state<DropdownState | null>(null);
  let flyoutElement = $state<HTMLDivElement | undefined>();

  onMount(() => {
    const unsubscribe = subscribeToDropdown((value) => {
      dropdown = value;
      if (value) void positionFlyout(value.id);
    });
    const closeOnOutsideClick = (event: MouseEvent) => {
      if (!dropdown || !(event.target instanceof Node)) return;
      if (
        !flyoutElement?.contains(event.target) &&
        !dropdown.anchor.contains(event.target)
      ) {
        closeDropdown();
      }
    };
    const reposition = () => {
      if (dropdown) void positionFlyout(dropdown.id);
    };
    document.addEventListener("click", closeOnOutsideClick);
    window.addEventListener("resize", reposition);
    return () => {
      unsubscribe();
      document.removeEventListener("click", closeOnOutsideClick);
      window.removeEventListener("resize", reposition);
    };
  });

  async function positionFlyout(id: number) {
    await tick();
    const current = dropdown;
    if (!current || current.id !== id || !flyoutElement) return;

    const anchorRect = current.anchor.getBoundingClientRect();
    const flyoutRect = flyoutElement.getBoundingClientRect();
    const margin = 8;
    const desiredLeft =
      current.options.align === "right"
        ? anchorRect.right - flyoutRect.width
        : anchorRect.left;
    const left = Math.max(
      margin,
      Math.min(desiredLeft, window.innerWidth - flyoutRect.width - margin),
    );
    let top = anchorRect.bottom + 4;
    if (top + flyoutRect.height > window.innerHeight - margin) {
      top = Math.max(margin, anchorRect.top - flyoutRect.height - 4);
    }
    current.left = Math.round(left);
    current.top = Math.round(top);
    dropdown = { ...current };
  }
</script>

{#if dropdown}
  <div
    bind:this={flyoutElement}
    class="fluent-flyout"
    role="menu"
    style={`left: ${dropdown.left}px; top: ${dropdown.top}px; min-width: ${dropdown.options.minWidth ?? 180}px; max-height: ${dropdown.options.maxHeight ?? 320}px`}
  >
    {#each dropdown.items as entry}
      {#if entry.type === "separator"}
        <div class="flyout-sep" aria-hidden="true"></div>
      {:else if entry.type === "header"}
        <div class="flyout-header">{entry.label}</div>
      {:else}
        <button
          type="button"
          class="flyout-item"
          class:active={entry.checked}
          class:indented={entry.indent}
          class:danger={entry.danger}
          role="menuitemradio"
          aria-checked={Boolean(entry.checked)}
          onclick={(event) => {
            event.stopPropagation();
            selectDropdownItem(entry.id);
          }}
        >
          <span class="flyout-check">
            {#if entry.checked}{@html renderIcon("checkmark", false)}{/if}
          </span>
          {#if entry.icon}
            <span class="flyout-icon">{@html renderIcon(entry.icon, Boolean(entry.checked))}</span>
          {/if}
          <span class="flyout-label">{entry.label}</span>
          {#if entry.count !== undefined}
            <span class="flyout-meta">{entry.count}</span>
          {:else if entry.shortcut}
            <span class="flyout-meta">{entry.shortcut}</span>
          {/if}
        </button>
      {/if}
    {/each}
  </div>
{/if}
