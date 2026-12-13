<script lang="ts">
  // Sticker 3D redondinho. `gray` = ainda não conquistado (apagado, sem cor).
  let { name, size = 48, gray = false }: { name: string; size?: number; gray?: boolean } = $props();
</script>

<img class="sticker" class:gray src="/stickers/{name}.svg" alt="" width={size} height={size} draggable="false" decoding="async" loading="lazy" />

<style>
  .sticker { display: block; flex: none; object-fit: contain; -webkit-user-drag: none; user-select: none; }
  .gray { filter: grayscale(1) brightness(.55); opacity: .7; }
</style>
