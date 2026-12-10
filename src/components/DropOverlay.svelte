<script lang="ts">
  import { onMount } from "svelte";
  import { getDropOverlayVisible, subscribeToDropOverlay } from "../core/dropOverlay";
  import { renderIcon } from "../icons";

  let visible = $state(getDropOverlayVisible());

  onMount(() => subscribeToDropOverlay((nextVisible) => {
    visible = nextVisible;
  }));
</script>

<div id="drop-overlay" class="drop-overlay" hidden={!visible}>
  <div class="drop-box">
    <span>{@html renderIcon("upload")}</span>
    <strong>Drop images to add</strong>
    <span>PNG, JPG, WebP, and GIF supported</span>
  </div>
</div>
