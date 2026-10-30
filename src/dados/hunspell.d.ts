// Módulo WASM (emscripten, MODULARIZE) do hunspell-asm: recebe o objeto do módulo e o preenche.
declare module 'hunspell-asm/dist/esm/lib/browser/hunspell.js' {
  const fabrica: (modulo: Record<string, unknown>) => unknown;
  export default fabrica;
}
