<script lang="ts">
  import { onMount } from "svelte";
  import { resolveAssetUrl } from "../../core/tauri";
  import { getPreview, subscribeToPreview, type PreviewState } from "./preview";

  let preview = $state<PreviewState | null>(getPreview());

  const meta = $derived.by(() => {
    if (!preview) return "";
    const reaction = preview.reaction;
    const parts: string[] = [];
    const directory = [reaction.root_name, reaction.rel_dir].filter(Boolean).join(" / ");
    if (directory) parts.push(directory);
    if (reaction.width > 1 && reaction.height > 1) parts.push(`${reaction.width}×${reaction.height}`);
    if (reaction.is_gif) parts.push("GIF");
    if (reaction.use_count > 0) parts.push(`${reaction.use_count}× used`);
    if (reaction.tags.length > 0) parts.push(reaction.tags.map((tag) => `#${tag}`).join(" "));
    return parts.join(" · ");
  });

  onMount(() => subscribeToPreview((nextPreview) => {
    preview = nextPreview;
  }));
</script>

{#if preview}
  <div
    id="preview-overlay"
    class="preview-overlay"
    style="left:{preview.left}px;top:{preview.top}px"
    role="status"
  >
    <img id="preview-img" src={resolveAssetUrl(preview.reaction.path)} alt={preview.reaction.name} />
    <div class="preview-meta">
      <div id="preview-title" class="preview-title">{preview.reaction.name}</div>
      <div id="preview-sub" class="preview-sub">{meta}</div>
    </div>
  </div>
{/if}
