// Corretor ortográfico do português do Brasil (Hunspell + dicionário VERO, o mesmo do LibreOffice), num Worker para
// a tela não travar: carrega uma vez (~1,4 MB comprimido, só quando a aba Português abre) e responde quais palavras
// não existem, com até 4 sugestões cada.
// O módulo WASM do hunspell-asm é carregado direto (o loadModule do pacote quebra no empacotamento do Vite).
import fabricaHunspell from 'hunspell-asm/dist/esm/lib/browser/hunspell.js';

type Pedido = { tipo: 'conferir'; id: number; base: string; palavras: string[] };
type Hunspell = { spell: (w: string) => boolean; suggest: (w: string) => string[] };

let pronto: Promise<Hunspell> | null = null;
const cache = new Map<string, string[] | null>(); // null = palavra certa

type Modulo = {
  cwrap: (nome: string, ret: string | null, args: string[]) => (...a: number[]) => number;
  FS: { mkdir: (p: string) => void; writeFile: (p: string, d: Uint8Array, o: { encoding: string }) => void };
  _malloc: (n: number) => number; _free: (p: number) => void; allocateUTF8: (s: string) => number;
  getValue: (p: number, t: string) => number; UTF8ToString: (p: number) => string;
};

function iniciarModulo(): Promise<Modulo> {
  return new Promise((ok, erro) => {
    const t = setTimeout(() => erro(new Error('tempo esgotado')), 30_000);
    const cfg: Record<string, unknown> = {
      // o módulo antigo do emscripten tem um "then" próprio: resolver a promessa com ele entra em laço infinito
      onRuntimeInitialized: () => { clearTimeout(t); delete cfg.then; ok(cfg as unknown as Modulo); },
      onAbort: (r: unknown) => { clearTimeout(t); erro(new Error(String(r))); },
    };
    fabricaHunspell(cfg);
  });
}

async function carregar(base: string): Promise<Hunspell> {
  const baixar = (arq: string) => fetch(`${base}dic/${arq}`).then((r) => { if (!r.ok) throw new Error('dicionário'); return r.arrayBuffer(); });
  const [m, aff, dic] = await Promise.all([iniciarModulo(), baixar('pt_BR.aff'), baixar('pt_BR.dic')]);
  m.FS.mkdir('/rv');
  m.FS.writeFile('/rv/pt_BR.aff', new Uint8Array(aff), { encoding: 'binary' });
  m.FS.writeFile('/rv/pt_BR.dic', new Uint8Array(dic), { encoding: 'binary' });
  const criar = m.cwrap('Hunspell_create', 'number', ['number', 'number']);
  const fSpell = m.cwrap('Hunspell_spell', 'number', ['number', 'number']);
  const fSuggest = m.cwrap('Hunspell_suggest', 'number', ['number', 'number', 'number']);
  const fFree = m.cwrap('Hunspell_free_list', null, ['number', 'number', 'number']);
  const h = criar(m.allocateUTF8('/rv/pt_BR.aff'), m.allocateUTF8('/rv/pt_BR.dic'));
  const com = <T,>(w: string, f: (p: number) => T) => { const p = m.allocateUTF8(w.normalize()); try { return f(p); } finally { m._free(p); } };
  return {
    spell: (w) => !!com(w, (p) => fSpell(h, p)),
    suggest: (w) => {
      const lista = m._malloc(4);
      const n = com(w, (p) => fSuggest(h, lista, p));
      const v = m.getValue(lista, '*');
      const out = n > 0 ? Array.from({ length: n }, (_, k) => m.UTF8ToString(m.getValue(v + k * 4, '*'))) : [];
      fFree(h, lista, n);
      m._free(lista);
      return out;
    },
  };
}

function conferir(h: Hunspell, w: string): string[] | null {
  if (cache.has(w)) return cache.get(w)!;
  let r: string[] | null = null;
  if (!h.spell(w) && !h.spell(w.toLowerCase())) {
    if (w.includes('-')) {
      const junto = w.replace(/-/g, '');
      // "semi-novo" → "seminovo"; composto com partes certas ("porta-toalha") passa
      if (h.spell(junto) || h.spell(junto.toLowerCase())) r = [junto];
      else if (w.split('-').every((p) => !p || h.spell(p) || h.spell(p.toLowerCase()))) r = null;
      else r = h.suggest(w).slice(0, 4);
    } else {
      r = h.suggest(w).slice(0, 4);
    }
  }
  cache.set(w, r);
  return r;
}

self.onmessage = async (e: MessageEvent<Pedido>) => {
  const p = e.data;
  if (p?.tipo !== 'conferir') return;
  try {
    pronto ??= carregar(p.base);
    const h = await pronto;
    const erradas: Record<string, string[]> = {};
    for (const w of p.palavras) {
      const s = conferir(h, w);
      if (s) erradas[w] = s;
    }
    (self as unknown as Worker).postMessage({ id: p.id, erradas });
  } catch (err) {
    pronto = null;
    (self as unknown as Worker).postMessage({ id: p.id, erro: err instanceof Error ? err.message : String(err) });
  }
};
