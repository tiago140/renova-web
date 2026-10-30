// deno test --allow-read painel/testes/   (fora de src: o build do painel não inclui)
import { test } from "node:test";
import assert from "node:assert/strict";
import { acharNoTexto, ajustarCaixa, montarBusca, substituirNoTexto, type OpcoesBusca } from "../src/dados/substituir.ts";

const O: OpcoesBusca = { palavraInteira: true, maiusculas: false, semAcento: false };
const trocar = (texto: string, de: string, para: string, o: Partial<OpcoesBusca> = {}) => {
  const op = { ...O, ...o };
  return substituirNoTexto(texto, acharNoTexto(texto, montarBusca(de, op)), para, op);
};

test("palavra inteira não pega portão nem portas", () => {
  assert.equal(acharNoTexto("Porta e portão; portas e porta.", montarBusca("porta", O)).length, 2);
  assert.equal(acharNoTexto("Porta e portão; portas e porta.", montarBusca("porta", { ...O, palavraInteira: false })).length, 3);
});

test("acento: rodapé com palavra inteira e sem acento", () => {
  assert.equal(acharNoTexto("rodapé no mesmo padrão", montarBusca("rodapé", O)).length, 1);
  assert.equal(acharNoTexto("macaneta e maçaneta", montarBusca("macaneta", { ...O, semAcento: true })).length, 2);
  assert.equal(acharNoTexto("macaneta e maçaneta", montarBusca("macaneta", O)).length, 1);
});

test("caixa segue o achado", () => {
  assert.equal(ajustarCaixa("Porta", "janela"), "Janela");
  assert.equal(ajustarCaixa("PORTA", "janela"), "JANELA");
  assert.equal(ajustarCaixa("porta", "LED"), "LED");
  assert.equal(trocar("Porta de madeira; porta de vidro.", "porta", "janela"), "Janela de madeira; janela de vidro.");
  assert.equal(trocar("Porta de madeira; porta de vidro.", "porta", "janela", { maiusculas: true }), "Porta de madeira; janela de vidro.");
});

test("frase com espaços e pontuação", () => {
  assert.equal(trocar("Maçaneta e fechadura completa, com chave.", "fechadura completa", "fechadura completa funcionando"),
    "Maçaneta e fechadura completa funcionando, com chave.");
  assert.equal(trocar("um  plafon\nde plástico", "plafon de", "plafom de"), "um  plafom de plástico");
});

test("apagar não deixa espaço dobrado nem vírgula solta", () => {
  assert.equal(trocar("Porta de madeira em bom estado, maçaneta, fechadura.", "maçaneta", ""), "Porta de madeira em bom estado, fechadura.");
  assert.equal(trocar("Porta de madeira em bom estado.", "em bom estado", ""), "Porta de madeira.");
  assert.equal(trocar("Uma porta de madeira.", "uma", ""), "Porta de madeira.");
  assert.equal(trocar("Porta de madeira nova", "nova", ""), "Porta de madeira");
  assert.equal(trocar("Porta de de madeira.", "de de", "de"), "Porta de madeira.");
});

test("ponto e caracteres especiais escapados", () => {
  assert.equal(trocar("Tomada 220 V. Outra 220 V.", "220 V.", "220 V,", { palavraInteira: false }), "Tomada 220 V, Outra 220 V,");
  assert.equal(montarBusca("   ", O), null);
  assert.equal(acharNoTexto("(x) [y]", montarBusca("(x)", O)).length, 1);
});

test("troca própria por trecho (aba Português)", () => {
  const t = "Duas tomada e uma tomadas.";
  assert.equal(substituirNoTexto(t, [{ inicio: 5, fim: 11, achado: "tomada", novo: "tomadas" }, { inicio: 18, fim: 25, achado: "tomadas", novo: "tomada" }], "", O),
    "Duas tomadas e uma tomada.");
});
