# Vistoria em equipe (até 3 vistoriadores na mesma vistoria)

Até 3 vistoriadores fazem **a mesma vistoria ao mesmo tempo**, cada um no seu
celular, cada um enviando a sua parte; o servidor **junta tudo numa vistoria só**
e daí em diante segue o fluxo normal (rv_revisoes → Nova → painel).

Regra do dono: **o sistema comanda**. Quem monta a equipe é o gestor/master no
painel (Agenda → agendamento → "Equipe"). O app nunca cria equipe. Ninguém é
travado por divergência: o que diverge vira aviso no relatório da junção.

## Modelo

| Objeto | O que guarda |
|---|---|
| `rv_equipe_vistoria` | Uma por agendamento: `agenda_id` (único), `vistoria_id` (uuid compartilhado — é o id da vistoria em todos os celulares e em `app_vistorias`), `lider_email`, `membros[]` (líder + até 2), `estrutura` (lista de ambientes combinada), `situacao` (`ativa`/`cancelada`), `relatorio` e `juntada_em` da última junção. |
| `rv_equipe_divisao` | Divisão por ambiente: (`vistoria_id`, `ambiente_chave`) → `responsavel_email`, `situacao` `livre`/`em_andamento`/`concluido`, `pego_em`, `atualizado_em`. |
| `app_vistorias_partes` | A parte de cada membro: (`vistoria_id`, `membro_email`) → `snapshot_parcial` (mesmo formato do snapshot do app), `hash`, `concluida`, `total_fotos`, `atualizado_em`. RLS: cada um grava só a sua; a equipe e os gestores leem. |
| Fotos | Storage `vistorias/{vistoria_id}/{membro}/{foto}.jpg` (`membro` = e-mail com `[^a-z0-9]`→`_`). `app_fotos` igual ao de sempre (cada linha com o e-mail de quem tirou). |

`vistoria_id` da equipe: se o app já tinha enviado uma vistoria com aquele
`agenda_id`, a equipe usa o mesmo id; senão um uuid novo. Todos os celulares
criam a vistoria local **com esse id**, então as fotos dos medidores
(`medidor:{vistoria}:{tipo}`) e das chaves (`chaves:{vistoria}`) também batem.

### Divisão por ambientes

- `ambiente_chave` = id (uuid) do ambiente. A estrutura combinada fica em
  `rv_equipe_vistoria.estrutura` (`[{chave, nome, complemento, tipo, ordem, criado_por}]`).
  Qualquer membro pode **acrescentar** ambientes (união, nunca apaga); a ordem e
  os nomes são do líder. Cada celular cria, com o mesmo id, os ambientes que
  ainda não tem (com os itens iniciais do modelo do painel).
- "Pegar este ambiente" = `rv_equipe_pegar` (linha travada com `FOR UPDATE`; dois
  pedidos ao mesmo tempo: o primeiro leva). Pode pegar se está livre, se já é
  seu, ou se o responsável abandonou (sem sinal há 90 min: nem a divisão nem a
  parte dele mudaram). Líder e gestor podem passar por cima (`p_forcar`).
  Ambiente criado no celular é pego automaticamente por quem criou.
- "Liberar" = `rv_equipe_liberar` (o responsável, o líder ou o gestor).
- **Medidores, chaves e a aba Geral são do líder.** Os outros membros não passam
  pela trava dos medidores para começar os ambientes.
- Sem internet: o pedido de pegar/liberar fica guardado no celular e o ambiente já
  fica editável (otimista). Ao voltar a internet, os pedidos sobem; se outro membro
  levou o ambiente, nada se perde: o celular avisa e a junção registra o conflito.

### Envio

O celular de um membro **não grava em `app_vistorias`** quando a vistoria é de
equipe: a fila de dados manda o snapshot dele para `rv_equipe_enviar_parte`
(que também renova o "sinal de vida" dos ambientes dele). Fotos e miniaturas sobem
como sempre, só que na subpasta do membro.

Storage: novas políticas (aditivas, as antigas não mudam) usam
`rv_pode_gravar_pasta_equipe(pasta)` = a pasta é de uma equipe e eu sou membro (ou
gestor) → inserir, regravar (só o próprio arquivo) e ler. Isso é necessário porque
`app_pode_gravar_pasta` só deixa gravar quem é o único dono da pasta; para quem
não é de equipe nada muda.

### Junção — `rv_juntar_vistoria(vistoria_id)`

Função `security definer` (internamente `rv_equipe_juntar_interno`):

1. Base (vistoria, medidores, chaves) = parte do líder (se ainda não chegou, a mais
   recente, com aviso).
2. Ambientes na ordem da estrutura (depois os que só existem nas partes).
3. Para cada ambiente: versão do **responsável**. Se o responsável não tem
   conteúdo e outro membro tem, usa a do outro (aviso). Sem responsável, usa a
   versão com mais conteúdo. Toda outra versão **com conteúdo** (texto, situação
   ou foto) vira **conflito** no relatório (membro, itens, textos, fotos) — nada é
   apagado: a parte continua em `app_vistorias_partes` e as fotos no Storage.
4. Itens e fotos levam `autor_email` (ranking por vistoriador). Fotos fora de item
   (medidor, chaves) entram de todos os membros.
5. Grava `app_vistorias` (dono = líder, mesmo id), o que dispara o fluxo normal
   (`rv_app_vistorias_revisao` quando o status é de concluída). Relatório em
   `rv_equipe_vistoria.relatorio`.

Roda sozinha (gatilho em `app_vistorias_partes`) quando: o líder concluiu a
vistoria, ou todos os membros concluíram as suas partes, ou ela já foi juntada uma
vez (as partes que chegam depois entram de novo). "Juntar agora": líder (app) ou
gestor (painel).

## App

- Agenda: o agendamento chega a todos os membros (`agenda-app` inclui as equipes
  em que o vistoriador está e manda `equipe: {vistoria_id, lider, membros}`).
  "Iniciar" cria a vistoria com o id da equipe.
- Ambientes: faixa "Vistoria em equipe · 3 vistoriadores" com o progresso de cada
  um (iniciais em cores), e em cada ambiente o dono (bolinha com iniciais),
  "Pegar" ou "Liberar". Ambientes de outro membro ficam só para ver (travados) e o
  progresso deles é atualizado do servidor a cada 30 s com internet.
- Concluir: o líder conclui a vistoria inteira (fluxo normal: pendências, chaves,
  GPS); os outros têm "Concluir minha parte".

Arquivos: `app/lib/dominio/divisao.dart` (regras puras, testadas),
`app/lib/dados/equipe_vistoria.dart` (tabela local, RPCs, preparação da parte),
`app/lib/telas/equipe_ambientes.dart` (faixa, dono, Pegar/Liberar). Ganchos
pequenos em `sincronizacao.dart`, `snapshot_vistoria.dart`, `banco.dart`
(`criarVistoria(id:)`), `agenda_remota.dart`, `agenda_painel_view.dart`,
`vistoria_page.dart`, `vistoria_ambientes.dart`, `vistoria_concluir.dart`.

## Painel

`painel/src/telas/EquipeVistoria.tsx`: no agendamento, "Equipe" (o vistoriador do
agendamento é o líder; + até 2) e, na revisão, a equipe, a divisão, o relatório da
junção (conflitos e avisos) e "Juntar agora".

## SQL

`backend/supabase/sql/equipe_vistoria.sql` (aplicado como migrações
`rv_equipe_vistoria` e `rv_equipe_vistoria_permissoes`). Testes:
`backend/supabase/sql/equipe_vistoria_teste.sql` (transação com `rollback`, 3
membros simulados: pegar, conflito de pegar, partes, junção, conflito de conteúdo).

## Limites

- O conteúdo dos ambientes dos outros não é copiado para o celular (só dono e
  progresso); a vistoria inteira aparece no painel depois da junção.
- Se o líder começou a vistoria sozinho, offline, antes de a equipe existir (id
  local diferente do da equipe), aquele celular continua sozinho; o painel mostra
  a equipe sem a parte dele.
- Itens são da versão escolhida por ambiente; não há junção item a item dentro do
  mesmo ambiente (o outro lado fica no relatório como conflito).
- Equipe de no máximo 3 (líder + 2).
