<script lang="ts">
  import Notice, { type Note } from '../Notice.svelte';

  // Pilha de avisos (GlassToaster da biblioteca): o mais novo na frente, os de trás menores, como as notificações do iOS.
  // Quem avisa chama `say` no App; aqui só se desenha a pilha e se fecha um por um.
  let { notes, onclose }: { notes: Note[]; onclose: (id: number) => void } = $props();
</script>

{#each notes as n, i (n.id)}
  <Notice note={n} depth={notes.length - 1 - i} onclose={() => onclose(n.id)} />
{/each}
