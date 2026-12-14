<script lang="ts">
  import Morph from './Morph.svelte';

  // Selo de poucas palavras (GlassBadge da biblioteca): o texto troca fluindo (sai subindo, entra de baixo) em vez de piscar.
  let { text }: { text: string } = $props();
</script>

<span class="tag"><Morph {text} /></span>

<style>
  .tag { display: inline-block; padding: 5px 12px; border-radius: 14px; font-size: 13px; font-weight: 500; color: var(--ink2); box-shadow: inset 0 0 0 1px rgb(var(--w) / 0.19); }
</style>
