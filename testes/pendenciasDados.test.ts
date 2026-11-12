import { test } from "node:test";
import assert from "node:assert/strict";
import { montarLaudo } from "../src/dados/snapshot.ts";
import { defeitosNoTexto, nomeCurto, pendenciasDados, pinturaBoa, reparosDoItem, temEstado } from "../src/dados/pendenciasDados.ts";

// Só dados fictícios.
type L = Record<string, unknown>;
const V = "11111111-1111-1111-1111-111111111111";
const BOM = "Alvenaria com pintura em bom estado na cor branca; duas tomadas em bom estado, funcionando.";

function snap(o: { vistoria?: L; ambientes?: L[]; itens?: L[]; medidores?: L[]; fotos?: L[] } = {}) {
  return {
    versao: 1,
    vistoria: { id: V, tipo: "entrada", endereco: "Rua Fictícia, 1", inicio: "2026-11-09T16:50:00.000Z", fim: "2026-11-09T18:05:00.000Z", metragem: 68.5, com_chaves: false, motivo_sem_chaves: "Com a imobiliária", ...o.vistoria },
    ambientes: o.ambientes ?? [{ id: "a1", nome: "Sala", ordem: 1 }],
    itens: o.itens ?? [{ id: "i1", ambiente_id: "a1", nome: "Paredes", descricao: BOM, ordem: 1 }],
    medidores: o.medidores ?? [],
    fotos: o.fotos ?? [],
  };
}
const pend = (s: unknown, m2?: number | null) => pendenciasDados(montarLaudo(V, s), m2);
const codigos = (s: unknown, m2?: number | null) => pend(s, m2).map((p) => p.codigo);
const msg = (s: unknown, m2?: number | null) => pend(s, m2).map((p) => p.mensagem).join("\n");

test("vistoria sem problema não aponta nada", () => {
  assert.deepEqual(pend(snap(), 68), []);
  assert.deepEqual(pend(snap(), undefined), []);
});

test("horário: concluída em outro dia", () => {
  const s = snap({ vistoria: { inicio: "2026-11-09T16:50:00Z", fim: "2026-11-10T12:06:00Z" } });
  assert.deepEqual(codigos(s), ["horario"]);
  assert.equal(msg(s), "A vistoria começou em 09/11/2026 às 13:50 e só foi concluída no app em 10/11/2026 às 09:06 (outro dia): o laudo vai mostrar só o horário de início.");
});

test("horário: mais de 5 horas no mesmo dia; 5 horas exatas passam", () => {
  const s = snap({ vistoria: { inicio: "2026-11-09T11:00:00Z", fim: "2026-11-09T19:01:00Z" } });
  assert.equal(msg(s), "Entre o início (08:00) e a conclusão no app (16:01) passaram 8h01min, mais de 5 horas: o laudo vai mostrar só o horário de início.");
  assert.deepEqual(codigos(snap({ vistoria: { inicio: "2026-11-09T11:00:00Z", fim: "2026-11-09T16:00:00Z" } })), []);
});

test("horário: o dia é o de Brasília, não o UTC", () => {
  // 23:30 → 00:30 UTC = 20:30 → 21:30 em Brasília (mesmo dia)
  assert.deepEqual(codigos(snap({ vistoria: { inicio: "2026-11-09T23:30:00Z", fim: "2026-11-10T00:30:00Z" } })), []);
  // 02:30 → 03:30 UTC = 23:30 → 00:30 em Brasília (virou o dia)
  assert.deepEqual(codigos(snap({ vistoria: { inicio: "2026-11-10T02:30:00Z", fim: "2026-11-10T03:30:00Z" } })), ["horario"]);
  // sem fuso no texto = UTC, como no conversor do laudo
  assert.deepEqual(codigos(snap({ vistoria: { inicio: "2026-11-09T16:50:00.000", fim: "2026-11-09T18:05:00.000" } })), []);
});

test("horário: sem fim (ou fim antes do início) ", () => {
  assert.deepEqual(codigos(snap({ vistoria: { fim: null } })), []);
  assert.match(msg(snap({ vistoria: { inicio: "2026-11-09T16:50:00Z", fim: "2026-11-09T16:00:00Z" } })), /está antes do início/);
});

test("metragem: só aponta quando falta na vistoria e no agendamento", () => {
  const s = snap({ vistoria: { metragem: null } });
  assert.deepEqual(codigos(s, null), ["metragem"]);
  assert.deepEqual(codigos(s, 0), ["metragem"]);
  assert.deepEqual(codigos(s, 70), []);
  assert.deepEqual(codigos(s, undefined), []); // agendamento não lido: não aponta
  assert.deepEqual(codigos(snap(), null), []);
});

test("medidores: os três como não possui, em entrada e saída", () => {
  const tres = [{ tipo: "agua", nao_possui: 1 }, { tipo: "energia", nao_possui: 1 }, { tipo: "gas", nao_possui: true }];
  assert.deepEqual(codigos(snap({ medidores: tres })), ["medidores"]);
  assert.deepEqual(codigos(snap({ vistoria: { tipo: "saida" }, medidores: tres, itens: [] })), ["medidores"]);
  assert.deepEqual(codigos(snap({ vistoria: { tipo: "revistoria" }, medidores: tres, itens: [] })), []);
  assert.deepEqual(codigos(snap({ medidores: [tres[0], tres[1], { tipo: "gas", nao_possui: 0, leitura: "12" }] })), []);
  assert.deepEqual(codigos(snap({ medidores: [tres[0], tres[1]] })), []);
});

test("nome do ambiente com menos de 3 letras", () => {
  const s = snap({ ambientes: [{ id: "a1", nome: "Ha", ordem: 1 }] });
  assert.equal(msg(s), 'Ambiente 1 com nome muito curto: "Ha". Confira se o nome está completo.');
  assert.equal(nomeCurto("Ha 2"), true);
  assert.equal(nomeCurto("Bar"), false);
  assert.equal(nomeCurto("WC"), false);
  assert.equal(nomeCurto("WC 2"), false);
  assert.equal(nomeCurto("Suíte 1"), false);
});

test("item sem palavra de estado", () => {
  const s = snap({ itens: [{ id: "i1", ambiente_id: "a1", nome: "Paredes", descricao: "Alvenaria na cor branca; duas tomadas.", ordem: 1 }] });
  assert.equal(msg(s), "Sala › 1.1 Paredes: o texto não diz o estado (novo, em bom estado, com desgastes, danificado, funcionando…).");
  for (const t of [BOM, "Porcelanato novo na cor cinza.", "Piso com desgastes.", "Vidro danificado, com trinca.", "Teto com pintura nova.", "Laje com pintura velha.", "Torneira funcionando."]) assert.equal(temEstado(t), true, t);
  // item sem texto fica para o aviso "sem texto" que já existe
  assert.deepEqual(codigos(snap({ itens: [{ id: "i1", ambiente_id: "a1", nome: "Paredes", descricao: "", ordem: 1 }] })), []);
});

test("saída: item igual à entrada não precisa de estado; item alterado precisa", () => {
  const item = (o: L) => ({ id: "i1", ambiente_id: "a1", nome: "Paredes", ordem: 1, entrada_texto: BOM, ...o });
  assert.deepEqual(codigos(snap({ vistoria: { tipo: "saida" }, itens: [item({ descricao: "Sem divergências.", situacao: "igual" })] })), []);
  assert.deepEqual(codigos(snap({ vistoria: { tipo: "saida" }, itens: [item({ descricao: "Pintura com manchas e furos de bucha, fazer pintura na mesma cor.", situacao: "alterado", reparo: "Fazer pintura" })] })), []);
  assert.deepEqual(codigos(snap({ vistoria: { tipo: "saida" }, itens: [item({ descricao: "Parede diferente da entrada.", situacao: "alterado" })] })), ["sem_estado"]);
});

test("sugestão de reparos pede pintura e o texto diz que a pintura é nova", () => {
  const item = (descricao: string, ficha?: unknown) => snap({ itens: [{ id: "i1", ambiente_id: "a1", nome: "Paredes", descricao, ordem: 1, ficha }] });
  // defeito no texto: mancha em parede pintada vira "Fazer pintura"
  const s = item("Alvenaria com pintura em bom estado na cor branca, com manchas próximas ao rodapé.");
  // "em bom estado, com manchas" pedindo pintura é a regra normal do laudo: não aponta
  assert.deepEqual(codigos(s), []);
  // defeito apontado pela IA (ficha em JSON, como o app grava)
  const ia = item("Alvenaria com pintura acrílica nova na cor branca.", JSON.stringify({ _defeitos: [{ descricao: "marcas na parede", reparo: "Fazer pintura" }] }));
  assert.equal(msg(ia), 'Sala › 1.1 Paredes: a sugestão de reparos pede "Fazer pintura", mas o texto diz que a pintura é nova.');
  // reparo que o vistoriador removeu no app não vai ao laudo: não aponta
  const removido = item("Alvenaria com pintura em bom estado na cor branca, com manchas próximas ao rodapé.", { _reparos: { "texto:com manchas próximas ao rodapé": { removido: true } } });
  assert.deepEqual(codigos(removido), []);
  // pintura velha com mancha: o reparo faz sentido
  assert.deepEqual(codigos(item("Alvenaria com pintura velha na cor branca, com manchas.")), []);
  // pintura boa e defeito que não é de pintura
  assert.deepEqual(codigos(item("Alvenaria com pintura em bom estado na cor branca; uma tomada danificada.")), []);
});

test("regras do reparo iguais às do laudo (tools/snapshot_para_laudo.py)", () => {
  assert.deepEqual(defeitosNoTexto("Parede sem manchas, com furos de bucha."), ["furo"]);
  const r = (nome: string, texto: string) => reparosDoItem({ nome, texto, fotos: [] }).map((x) => `${x.defeito} => ${x.reparo}`);
  assert.deepEqual(r("Janela", "De correr em alumínio; vidro ondulado com trinca no canto."), ["vidro ondulado com trinca no canto => Trocar o vidro"]);
  assert.deepEqual(r("Teto", "Laje com pintura em bom estado; um ventilador de teto com três pás, não funciona."), ["um ventilador de teto com três pás, não funciona => Fazer reparo"]);
  assert.deepEqual(r("Paredes", "Alvenaria com pintura descascando perto da janela."), ["Alvenaria com pintura descascando perto da janela => Fazer pintura"]);
});

test("pintura boa: formas aceitas", () => {
  assert.equal(pinturaBoa("Laje com pintura em bom estado na cor branca"), "em bom estado");
  assert.equal(pinturaBoa("Porta de madeira com pintura esmalte nova"), "nova");
  assert.equal(pinturaBoa("Alvenaria com pintura velha"), null);
  assert.equal(pinturaBoa("Porcelanato em bom estado"), null);
});

test("revistoria: aprovado sem foto", () => {
  const itens = [
    { id: "i1", ambiente_id: "a1", nome: "Paredes", descricao: "", ordem: 1, situacao: "aprovado" },
    { id: "i2", ambiente_id: "a1", nome: "Piso", descricao: "", ordem: 2, situacao: "aprovado" },
    { id: "i3", ambiente_id: "a1", nome: "Teto", descricao: "Continua manchado.", ordem: 3, situacao: "reprovado" },
  ];
  const fotos = [{ id: "f1", item_id: "i2", midia: "foto", oculta: 0 }, { id: "f2", item_id: "i1", midia: "foto", oculta: 1 }];
  const s = snap({ vistoria: { tipo: "revistoria" }, itens, fotos });
  assert.equal(msg(s), "Sala › 1.1 Paredes: aprovado sem nenhuma foto do reparo feito.");
  assert.deepEqual(pend(s)[0].itemId, "i1");
});

test("chaves: o que faltou vira aviso (o app não trava mais)", () => {
  assert.deepEqual(codigos(snap({ vistoria: { com_chaves: null } })), ["chaves"]);
  assert.match(msg(snap({ vistoria: { com_chaves: true, qtd_chaves: 0, local_chaves: "" } })), /falta a quantidade, a foto, com quem estão/);
  assert.match(msg(snap({ vistoria: { com_chaves: false, motivo_sem_chaves: "" } })), /o motivo de estar sem chaves/);
  const completo = snap({ vistoria: { com_chaves: 1, qtd_chaves: 3, local_chaves: "Com o locador" }, fotos: [{ id: "f1", item_id: `chaves:${V}`, storage_path: "x.jpg" }] });
  assert.deepEqual(codigos(completo), []);
  assert.deepEqual(codigos(snap({ vistoria: { tipo: "revistoria", com_chaves: null } })), []);
});
