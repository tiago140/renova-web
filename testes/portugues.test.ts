import { test } from "node:test";
import assert from "node:assert/strict";
import { palavrasParaConferir, revisarRegras } from "../src/dados/portugues.ts";

const sug = (t: string) => revisarRegras(t).map((p) => `${p.achado}→${p.sugestao}`);
const tem = (t: string, esperado: string) => assert.ok(sug(t).includes(esperado), `${t}\n  esperava ${esperado}\n  veio ${JSON.stringify(sug(t))}`);
const limpo = (t: string) => assert.deepEqual(revisarRegras(t).filter((p) => p.tipo !== "pontuacao" || !/ponto final/.test(p.motivo)), [], t);

test("textos bons do laudo não apontam nada", () => {
  for (const t of [
    "Alvenaria com pintura em bom estado na cor branca; área de tanque com revestimento cerâmico em bom estado; tanque na cor verde com trincas na parte interna da cuba; uma torneira comum funcionando; armário aéreo de madeira em bom estado, com duas portas e puxadores de plástico; um interruptor e três tomadas com espelho completo de plástico em bom estado, funcionando.",
    "Madeira na cor branca em bom estado; maçaneta e fechadura completas, com chave; batente no mesmo padrão da porta.",
    "Porcelanato em bom estado na cor cinza; rodapé no mesmo padrão do piso.",
    "Piso de madeira danificado próximo à porta.",
    "Porta com maçaneta e fechadura funciona normalmente.",
    "As portas do armário estão em bom estado.",
    "A porta dos armários está empenada.",
    "Duas chaves tetra em bom estado, funcionando.",
    "Tomada 220 V em bom estado, funcionando.",
    "Fotografe de cima a baixo.",
    "Vire para a direita; porta à esquerda.",
    "Chuveiro elétrico na cor branca em bom estado, sem teste devido à falta de energia.",
    "Teto com pintura nova; um plafon de plástico em mau estado.",
  ]) limpo(t);
});

test("concordância nominal: numeral, artigo e substantivo", () => {
  tem("Parede com duas tomada em bom estado.", "duas tomada→duas tomadas");
  tem("Parede com dois tomadas em bom estado.", "dois tomadas→duas tomadas");
  tem("Parede com uma interruptor.", "uma interruptor→um interruptor");
  tem("Três janela de alumínio.", "Três janela→Três janelas");
  tem("Com 2 tomada.", "2 tomada→2 tomadas");
  tem("Os portas estão boas.", "Os portas→As portas");
});

test("concordância nominal: substantivo e adjetivo", () => {
  tem("Porta danificado na parte de baixo.", "danificado→danificada");
  tem("Tomadas danificada.", "danificada→danificadas");
  tem("Piso novos.", "novos→novo");
  tem("Parede na cor branco.", "branco→branca");
  tem("Maçaneta e fechadura completa, com chave.", "completa→completas");
  tem("Piso e rodapé danificado.", "danificado→danificados");
});

test("concordância verbal", () => {
  tem("As tomadas não funciona.", "funciona→funcionam");
  tem("As portas está em bom estado.", "está→estão");
  tem("Maçaneta e fechadura funciona.", "funciona→funcionam");
  tem("A porta estão empenada.", "estão→está");
  tem("As portas tem fechadura.", "tem→têm");
  tem("Haviam trincas na parede.", "Haviam→Havia");
  tem("Existe trincas na parede.", "Existe→Existem");
  tem("Falta duas chaves.", "Falta→Faltam");
  assert.deepEqual(sug("Eles haviam sido avisados."), []);
});

test("mau × mal, palavras parecidas e crase", () => {
  tem("Piso em mal estado.", "mal estado→mau estado");
  tem("Rodapé mau fixado.", "mau fixado→mal fixado");
  tem("Vaso com acento sanitário.", "acento sanitário→assento sanitário");
  tem("Precisa de concerto.", "concerto→conserto");
  tem("Válido à partir de hoje.", "à partir→a partir");
  tem("Tomada encima da pia.", "encima da→em cima da");
  tem("Porta a direita da janela.", "a direita→à direita");
});

test("Acordo Ortográfico", () => {
  tem("A porta não pára aberta.", "pára→para");
  tem("Uma idéia.", "idéia→ideia");
  tem("Uso freqüente.", "freqüente→frequente");
  tem("Teste do vôo.", "vôo→voo");
});

test("pontuação e espaços", () => {
  tem("Porta  de madeira.", "  → ");
  tem("Porta de madeira , com chave.", " ,→,");
  tem("Porta,maçaneta e fechadura.", ",→, ");
  tem("porta de madeira.", "p→P");
  tem("Porta de de madeira.", "de de→de");
  tem("Porta de madeira", "madeira→madeira.");
  assert.deepEqual(sug("Área de 2,5 m."), []);
});

test("palavras para o dicionário: sem sigla, número e marca", () => {
  const ws = palavrasParaConferir("Torneira Deca em bom estado. Tomada 220V com LED; Porta da marca Pado.").map((x) => x.w);
  assert.deepEqual(ws, ["Torneira", "em", "bom", "estado", "Tomada", "com", "da", "marca"]);
});
