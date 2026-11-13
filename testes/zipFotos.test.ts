import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ZipSimples, crc32 } from "../src/dados/zip.ts";
import { nomeSeguro, planoZipFotos } from "../src/dados/zipFotos.ts";
import type { FotoLaudo, ItemLaudo, Laudo } from "../src/dados/tipos.ts";

const foto = (id: string, o: Partial<FotoLaudo> = {}): FotoLaudo => ({ id, caminho: `v1/${id}.jpg`, midia: "foto", confirmada: true, ...o });
const item = (nome: string, numero: string, fotos: FotoLaudo[], o: Partial<ItemLaudo> = {}): ItemLaudo =>
  ({ id: numero, numero, nome, texto: "", sugestoes: [], subitem: false, fotos, ...o });
const laudo = (o: Partial<Laudo> = {}): Laudo => ({
  cabecalho: { id: "v1", tipo: "saida", endereco: "Rua Tal, 10 / apto 4: bloco B", data: null, vistoriador: "" },
  ambientes: [], totalFotos: 0, fotosFaltando: 0, ...o,
});

test("crc32 confere com o valor conhecido", () => {
  assert.equal(crc32(new TextEncoder().encode("123456789")), 0xcbf43926);
});

test("nome seguro: sem caractere proibido, sem ponto no fim, nunca vazio", () => {
  assert.equal(nomeSeguro('Sala: "estar" / jantar?'), "Sala estar jantar");
  assert.equal(nomeSeguro("Banheiro. "), "Banheiro");
  assert.equal(nomeSeguro("  ///  "), "sem nome");
  assert.equal(nomeSeguro("Cozinha ação"), "Cozinha ação");
});

test("pastas: ambiente > item > subitem, numeradas na ordem do laudo", () => {
  const p = planoZipFotos(laudo({
    ambientes: [
      { id: "a1", numero: 1, nome: "Sala", itens: [
        item("Piso", "1.1", [foto("f1"), foto("f2")]),
        item("Porta", "1.2", [foto("f3")], { entrada: { texto: "", fotos: [foto("e1")] } }),
        item("Fechadura", "1.2.1", [foto("f4")], { subitem: true }),
        item("Maçaneta", "1.2.2", [foto("f5", { midia: "video", caminho: "v1/f5.mp4" })], { subitem: true }),
        item("Janela", "1.3", [foto("f6")]),
      ] },
      { id: "a2", numero: 2, nome: "Cozinha", itens: [item("Pia", "2.1", [foto("f7")])] },
    ],
  }), "REVIST-2026-00019");
  assert.equal(p.raiz, "Fotos REVIST-2026-00019 - Rua Tal, 10 apto 4 bloco B");
  assert.deepEqual(p.arquivos.map((a) => a.caminho.slice(p.raiz.length + 1)), [
    "01 - Sala/01 - Piso/Sala - Piso - 01.jpg",
    "01 - Sala/01 - Piso/Sala - Piso - 02.jpg",
    "01 - Sala/02 - Porta/Sala - Porta - 01.jpg",
    "01 - Sala/02 - Porta/Fotos da entrada/Sala - Porta - entrada - 01.jpg",
    "01 - Sala/02 - Porta/01 - Fechadura/Sala - Porta - Fechadura - 01.jpg",
    "01 - Sala/02 - Porta/02 - Maçaneta/Sala - Porta - Maçaneta - 01.mp4",
    "01 - Sala/03 - Janela/Sala - Janela - 01.jpg",
    "02 - Cozinha/01 - Pia/Cozinha - Pia - 01.jpg",
  ]);
});

test("medidores e chaves vêm antes; foto que não chegou fica fora e é contada", () => {
  const p = planoZipFotos(laudo({
    medidores: [
      { tipo: "energia", rotulo: "Energia", itemId: "m1", naoPossui: false, ligado: true, numero: "", leitura: "", fotos: [foto("m1")] },
      { tipo: "agua", rotulo: "Água", itemId: "m2", naoPossui: true, ligado: null, numero: "", leitura: "", fotos: [] },
    ] as Laudo["medidores"],
    fotosChaves: [foto("c1"), foto("c2", { confirmada: false })],
    ambientes: [{ id: "a1", numero: 1, nome: "Sala", itens: [item("Piso", "1.1", [foto("f1", { confirmada: false })])] }],
  }), null);
  assert.deepEqual(p.arquivos.map((a) => a.caminho.slice(p.raiz.length + 1)), [
    "00 - Medidores/01 - Energia/Medidor de energia - 01.jpg",
    "00 - Chaves/Chaves - 01.jpg",
  ]);
  assert.equal(p.naoChegaram, 2);
});

test("dois itens com o mesmo nome no ambiente não se sobrepõem", () => {
  const p = planoZipFotos(laudo({
    ambientes: [{ id: "a1", numero: 1, nome: "Sala", itens: [item("Parede", "1.1", [foto("f1")]), item("Parede", "1.2", [foto("f2")])] }],
  }), "X");
  const c = p.arquivos.map((a) => a.caminho);
  assert.equal(new Set(c).size, 2);
  assert.match(c[0], /01 - Parede\/Sala - Parede - 01\.jpg$/);
  assert.match(c[1], /02 - Parede\/Sala - Parede - 01\.jpg$/);
});

test("o ZIP gerado abre e confere (python zipfile)", () => {
  const z = new ZipSimples();
  const a = new Uint8Array(70000).map((_, i) => (i * 7) % 251);
  z.adicionar("Fotos X/01 - Sala/01 - Piso/Sala - Piso - 01.jpg", a, new Date(2026, 10, 13, 16, 0, 0));
  z.adicionar("Fotos X/02 - Cozinha ação/Maçaneta - 01.jpg", new TextEncoder().encode("olá"));
  assert.throws(() => z.adicionar("Fotos X/02 - Cozinha ação/Maçaneta - 01.jpg", a), /repetido/);
  const dir = mkdtempSync(join(tmpdir(), "zip-"));
  const arq = join(dir, "t.zip");
  writeFileSync(arq, Buffer.concat(z.fechar()));
  const saida = execFileSync("python3", ["-c", `
import zipfile, sys, json
z = zipfile.ZipFile(sys.argv[1])
assert z.testzip() is None
print(json.dumps([[i.filename, i.file_size, list(i.date_time)] for i in z.infolist()] + [z.read(z.namelist()[1]).decode()]))
`, arq], { encoding: "utf8" });
  assert.deepEqual(JSON.parse(saida), [
    ["Fotos X/01 - Sala/01 - Piso/Sala - Piso - 01.jpg", 70000, [2026, 11, 13, 16, 0, 0]],
    ["Fotos X/02 - Cozinha ação/Maçaneta - 01.jpg", 4, JSON.parse(saida)[1][2]],
    "olá",
  ]);
});
