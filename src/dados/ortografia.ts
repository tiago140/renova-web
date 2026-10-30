// Ponte com o corretor ortográfico (ortografia.worker.ts): o Worker só nasce quando a aba Português abre.
let worker: Worker | null = null;
let seq = 0;
const espera = new Map<number, { ok: (r: Record<string, string[]>) => void; erro: (e: Error) => void }>();

function oWorker(): Worker {
  if (worker) return worker;
  worker = new Worker(new URL('./ortografia.worker.ts', import.meta.url), { type: 'module' });
  worker.onmessage = (e: MessageEvent<{ id: number; erradas?: Record<string, string[]>; erro?: string }>) => {
    const p = espera.get(e.data.id);
    if (!p) return;
    espera.delete(e.data.id);
    if (e.data.erro) p.erro(new Error(`Não foi possível carregar o dicionário de português (${e.data.erro}).`));
    else p.ok(e.data.erradas ?? {});
  };
  worker.onerror = () => {
    for (const p of espera.values()) p.erro(new Error('Não foi possível carregar o dicionário de português.'));
    espera.clear();
    worker?.terminate();
    worker = null;
  };
  return worker;
}

/** Das palavras dadas, as que o dicionário pt-BR não conhece, com as sugestões (até 4). */
export function conferirPalavras(palavras: string[]): Promise<Record<string, string[]>> {
  if (!palavras.length) return Promise.resolve({});
  const id = ++seq;
  const base = new URL(import.meta.env.BASE_URL, window.location.origin).href;
  return new Promise((ok, erro) => {
    espera.set(id, { ok, erro });
    oWorker().postMessage({ tipo: 'conferir', id, base, palavras });
  });
}
