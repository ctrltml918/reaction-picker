<script lang="ts">
  import { onMount } from "svelte";
  import {
    closeModal,
    getDialog,
    removeDraftTag,
    shortcutRows,
    submitDialog,
    subscribeToDialog,
    type DialogState,
  } from "./dialog";
  import { renderIcon } from "../icons";

  let dialog = $state<DialogState | null>(getDialog());
  let value = $state("");
  let input = $state<HTMLInputElement>();
  let textarea = $state<HTMLTextAreaElement>();
  let closeButton = $state<HTMLButtonElement>();

  onMount(() => subscribeToDialog((nextDialog) => {
    if (nextDialog?.id !== dialog?.id) value = nextDialog?.initialValue ?? "";
    dialog = nextDialog;
  }));

  $effect(() => {
    if (!dialog) return;
    const activeDialog = dialog;
    queueMicrotask(() => {
      if (dialog !== activeDialog) return;
      if (activeDialog.mode === "shortcuts") closeButton?.focus();
      else if (activeDialog.mode === "json") textarea?.focus();
      else {
        input?.focus();
        if (activeDialog.selectAll) input?.select();
      }
    });
  });

  function handleSubmit(event: SubmitEvent) {
    event.preventDefault();
    void submitDialog(value);
  }
</script>

{#if dialog}
  <div
    id="modal-backdrop"
    class="modal-backdrop"
    role="presentation"
    tabindex="-1"
    onclick={(event) => {
      if (event.target === event.currentTarget) closeModal();
    }}
    onkeydown={(event) => {
      if (event.key === "Escape") closeModal();
    }}
  >
    <form
      id="modal-form"
      class="modal-card"
      onsubmit={handleSubmit}
    >
      <h3 id="modal-title">{dialog.title}</h3>
      <p id="modal-desc">{dialog.description}</p>
      {#if dialog.mode === "tags" && dialog.draftTags.length > 0}
        <div id="modal-tags-list" class="modal-tags">
          {#each dialog.draftTags as tag, index (`${index}:${tag}`)}
            <span class="modal-tag">
              #{tag}
              <button type="button" aria-label="Remove {tag}" onclick={() => removeDraftTag(index)}>
                {@html renderIcon("x")}
              </button>
            </span>
          {/each}
        </div>
      {/if}
      {#if dialog.mode === "input" || dialog.mode === "tags"}
        <input
          bind:this={input}
          id="modal-input"
          bind:value
          placeholder={dialog.placeholder}
          autocomplete="off"
          spellcheck="false"
        />
      {:else if dialog.mode === "json"}
        <textarea
          bind:this={textarea}
          id="modal-textarea"
          bind:value
          rows="6"
          spellcheck="false"
          placeholder={dialog.placeholder}
        ></textarea>
      {:else}
        <div id="modal-body-slot" class="shortcut-sheet">
          {#each shortcutRows as [key, description]}
            <div class="shortcut-row"><span>{description}</span><kbd>{key}</kbd></div>
          {/each}
        </div>
      {/if}
      <div id="modal-err" class="msg err" role="alert">{dialog.error}</div>
      <div class="modal-actions">
        <button bind:this={closeButton} id="modal-cancel" type="button" onclick={closeModal}>
          {dialog.cancelLabel}
        </button>
        {#if dialog.mode !== "shortcuts"}
          <button id="modal-save" type="submit" class="primary-btn">{dialog.saveLabel}</button>
        {/if}
      </div>
    </form>
  </div>
{/if}
