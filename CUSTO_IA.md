# Custo da IA (Nova) — auditoria, funil e orçamento

Estado: a parte 1 está **aplicada em produção** (projeto Supabase `xzpgufkdhtsyfiljvosi`): SQL `backend/supabase/sql/ia_custos.sql`
(tabelas, funções, ajustes padrão, segredo do Vault), Edge Functions `descrever-item` v11, `ler-laudo` v4, `nova-api` v4
(núcleo `nucleo.js` `2f2f56dc…` em `rv_api_recursos`) e `painel-ia` v2. Painel: Ajustes → **Custo da IA**
(`painel/src/telas/AjustesCustoIa.tsx`, dados em `painel/src/dados/custoIa.ts`, com modo demonstração).

**Parte 2 ("tudo se reduz sem perder qualidade") — escrita, testada localmente e commitada, AINDA NÃO PUBLICADA** (o dono exige
confirmação antes de qualquer migration/deploy/push): SQL `backend/supabase/sql/ia_custos_2.sql`, `_compartilhado/{custos,anthropic,vistoria}.ts`,
`painel-ia/index.ts`, `nova-api/recursos.ts` (núcleo reempacotado) e o painel (Revisão, Ajustes → Custo da IA). Ver a seção 8. Nada em `app/` foi
alterado (o dono pediu para não mexer no APK por enquanto): as reduções que dependem do app estão na seção 9, como pendentes.

Regra do dono: **os achados da IA nunca travam o vistoriador no app** — o app continua com os seus avisos ("Concluir mesmo
assim" sempre disponível) e o que a IA encontra só orienta a revisão no painel. Os bloqueios de liberação do painel
(`rv_bloqueios_liberacao`) continuam como estão configurados.

## 1. Onde a IA é chamada (todos os caminhos)

| Caminho | Quem chama | Rota (`rv_ia_custos.rota`) | Antes (tudo Opus 5.5) | Agora, modo econômico (padrão) |
|---|---|---|---|---|
| Correção automática ao sair de cada item (`corrigirEmSegundoPlano`, texto ≥ 12 letras e mudado) | app → `descrever-item` | `corrigir` | Opus, esforço medium, sem fotos | **Haiku**, esforço low; texto < 12 letras sem foto volta sem IA; pedido repetido (mesmo texto/campos) volta da memória da instância (30 min) |
| ✨ Corrigir no item (até 8 fotos de ~1024 px) | app → `descrever-item` | `corrigir` | Opus, medium, até 8 fotos | **Haiku**, low, **até 3 fotos** (as demais são ignoradas no servidor) |
| ✨ Descrever pelas fotos | app → `descrever-item` | `descrever` | Opus, low, até 8 fotos | parte 1: Sonnet, low, até 8 fotos. **Parte 2: Haiku, low, até 4 fotos** (o servidor ignora as demais; Sonnet/Opus continuam no modo completo) |
| Copiloto da saída (comparar entrada × saída, 4+4 fotos) e "Revisão da Nova" ao concluir | app → `descrever-item` | `comparar` (com fotos) e **`comparar_texto`** (sem fotos, parte 2) | Opus, medium | **Sonnet**, medium, com fallback no servidor; sem fotos no pedido o servidor usa a rota `comparar_texto` (**Haiku**, low). Pedido com `chave` (hash do app) volta do cache `rv_ia_comparar_cache` sem pagar |
| "Revisão da Nova" ao concluir a ENTRADA (corrigir com 3 fotos por item) | app → `descrever-item` | `corrigir` | Opus, medium | **Haiku**, low |
| Ler laudo (PDF da entrada de outra empresa) | app → `ler-laudo` | `ler_laudo` | Opus, medium | **Sonnet**, medium |
| API pública da Nova (`/v1/descrever`, `/v1/corrigir`, `/v1/comparar`, `/v1/ler-laudo`) | parceiro → `nova-api` | as mesmas, origem `api` | Opus | mesma política do app (mesmo núcleo), origem `api` |
| Revisão de item no painel (parte 2: **em lote** para vistoria recém-concluída; "Revisar agora" = caminho síncrono de sempre) | painel → `painel-ia revisar_item` / pg_cron → `lote_rodar` | `painel_texto` (n1), `painel_foto` (n2), `painel_critico` (n3) | Opus com TODAS as fotos originais (até 6 + 4 da entrada, ~2.100×1.600 px ≈ 4.500 tokens cada), medium | funil (abaixo) |
| Revisão geral no painel | painel → `painel-ia revisar_geral` | `painel_geral` + `painel_foto`/`painel_critico` (medidores, chaves) | Opus, low, fotos originais | **Haiku** no texto; medidores/chaves pelo funil de fotos |

Em todas as rotas o system prompt é fixo e vai com `cache_control` (mínimo de 512 tokens nos modelos 5.5; os nossos têm
700–7.700 tokens), então ~95% da entrada repetida é cobrada ao preço de leitura de cache. Modelos Sonnet/Opus vão com
`server-side-fallback-2026-07-01` + `fallbacks: "default"` (recusa por engano → outro modelo); Haiku 5.5 não tem fallback
(recusa vira "suspeito" no painel ou erro amigável no app). Nível 2 roda Haiku com `thinking: disabled` (300 tokens de saída).

Tamanhos dos prompts fixos (caracteres → ~tokens): SYSTEM descrever/corrigir 25.300 → ~7.000; SYSTEM_COMPARAR 11.500 → ~3.200;
ler-laudo 5.000 → ~1.400; painel texto 27.800 → ~7.700; REGRAS_FOTO 2.400 → ~700; REGRAS_CRITICO ~950; SYSTEM_GERAL ~1.200.
Imagem ≈ largura×altura/750 tokens: 1024×768 ≈ 1.050; 512×384 ≈ 260; original do app 2.133×1.600 ≈ 4.500.

## 2. Funil do painel (`painel-ia`)

Modo em `rv_ajustes.ia_modo`: `economico` (padrão) | `completo`; vira `minimo` sozinho quando o orçamento estoura.

| Nível | O que faz | Modelo (econômico) | Quando roda |
|---|---|---|---|
| 0/1 (app) | nitidez e brilho medidos no celular (`app_fotos.nitidez/brilho`, limiares em `rv_ajustes.ia_foto_limiares`) | — | sempre; foto que falhou obriga a IA a olhar |
| 1 texto | corrige escrita (igual ao `rv_correcoes`: escrita aplicada, fato sugerido), achados de texto e lista "conferir na foto" | Haiku | 100% dos itens; resultado em cache (`rv_ia_texto_cache`) por SHA-256 do pedido |
| 2 foto | `{status ok/suspeito/ilegivel, confianca, motivo}` por foto a ~512 px, sem pensamento | Haiku | só se há algo a conferir na foto, ou a foto falhou no app, ou é item crítico, ou o copiloto do app não cobriu; veredito em cache por SHA-256 da foto (`rv_ia_foto_veredito`) — **a mesma foto nunca é paga duas vezes** |
| 3 crítico | segunda opinião a ~1024 px, com até 2 fotos da ENTRADA na saída (responde `mudanca`) | Sonnet (fallback) | item crítico (estrutura, infiltração, umidade, trinca, medidor, chaves; na saída: alteração/reparo ou foto suspeita) cuja foto saiu do nível 2 com status ≠ ok ou confiança < 0,8 |
| 4 humano | achado `outro`/alta com `evidencia.revisao_humana = true` | — | crítico com status ≠ ok e confiança < 0,6, ou ilegível, ou sem foto avaliável |
| mínimo | só regras + texto (Haiku); críticos com foto ganham "revisão humana" (média) | Haiku | orçamento do mês/dia estourado e nenhum gestor liberou |

Pula a IA nas fotos quando: nada a conferir na foto **e** as fotos passaram no app **e** (na saída) o copiloto do app já comparou
o item sem aviso ignorado (`reaproveitado_app`). O campo `funil` da resposta mostra o que rodou (`nivel2`, `nivel3`, `cache`,
`sem_ia`, `revisao_humana`, `chamadas`, `custo_brl`); o contrato anterior (`ok, achados, correcao_id, sugestoes, liberada…`) não mudou.

## 3. Orçamento, log e alertas

- `rv_ia_custos`: uma linha por chamada paga (origem app/painel/api, rota, modelo, nível, modo efetivo, tokens de entrada,
  saída, leitura e gravação de cache, custo USD e BRL, vistoria_id, item_id, ms). **Só metadados.** Gravada por
  `rv_ia_registrar_custo(jsonb)` (service_role), que calcula o custo com os preços de `rv_ajustes.ia_precos` (USD/MTok por
  modelo + câmbio `usd_brl`, padrão 5,60).
- `rv_ajustes.ia_orcamento` = `{mensal_brl: 200, diario_brl: 20, alerta_pct: 80, forcar_ate, forcado_por}`. Períodos no fuso
  de Brasília. `rv_ia_politica()` devolve o modo efetivo: ao passar de 100% do mês ou do dia → `minimo` até o próximo
  período, salvo liberação de gestor (`forcar_horas` em `rv_ia_salvar_config`, até 72 h).
- Alertas: `rv_alertas_calc` ganhou o ramo 9 (`tipo 'ia_orcamento'`): 80% (média) e 100% (alta, "modo mínimo ligado"),
  com chaves distintas para o "visto" de 80% não esconder o de 100%. Aparecem em Operação, link `/ajustes`.
- As funções lêem a política com cache de 30 s por instância; se o banco falhar, usam o econômico (nunca o caro).
- Com o volume de ~80 vistorias/mês (≈30% saídas) o gasto estimado fica em **R$ 850–1.000/mês** — o padrão de R$ 500 é
  propositalmente conservador; o gestor ajusta em Ajustes → Custo da IA conforme o volume real.

## 4. Custo por vistoria típica — antes × depois (estimativa, câmbio 5,60)

Premissas: entrada com 10 ambientes, 60 itens, 150 fotos; preços de 2026-10-06 (Haiku 0,10/0,50; Sonnet 2/10; Opus 4/20
US$ por milhão de tokens; leitura de cache 0,01/0,20/0,20); vistoriador usa ✨ Descrever em ~15 itens e roda a "Revisão da
Nova" ao concluir; ~10% dos itens críticos.

**ENTRADA**

| Caminho | Antes (Opus) | Depois (econômico) |
|---|---|---|
| Correção automática (60) | 60 × US$ 0,033 = US$ 1,98 | 60 × US$ 0,0005 = US$ 0,03 |
| ✨ Descrever (15 × 4 fotos) | US$ 0,66 | US$ 0,34 (Sonnet) |
| Revisão da Nova no app (60 × 3 fotos) | US$ 2,74 | US$ 0,05 (Haiku) |
| Painel: revisar_item (60, fotos originais → funil) | US$ 5,40 | texto US$ 0,04 + 150 fotos n2 US$ 0,01 + ~25 fotos n3 US$ 0,21 |
| Painel: revisar_geral + medidores/chaves | US$ 0,12 | US$ 0,04 |
| **Total** | **US$ 10,9 ≈ R$ 61** | **US$ 0,72 ≈ R$ 4,0** (−93%) |

**SAÍDA** (mesmo imóvel; copiloto compara 4+4 fotos por item; revisão final do copiloto ao concluir)

| Caminho | Antes (Opus) | Depois (econômico) |
|---|---|---|
| Copiloto comparar (60) + revisão final (60) | US$ 9,4 | US$ 4,1 (Sonnet) |
| Painel: revisar_item (60, 2,5 fotos + 4 da entrada originais) | US$ 9,6 | texto US$ 0,04 + 80% reaproveitado do app + n2 US$ 0,003 + ~38 fotos n3 com 2 da entrada US$ 0,49 |
| Painel: geral + medidores/chaves | US$ 0,12 | US$ 0,04 |
| **Total** | **US$ 19 ≈ R$ 107** | **US$ 4,7 ≈ R$ 26** (−75%) |

**Antes → econômico (parte 1) → agora (parte 2, só o que depende do servidor)** — por vistoria típica, câmbio 5,60:

| | Antes (tudo Opus) | Econômico (parte 1, em produção) | Agora (parte 2, quando publicada) |
|---|---|---|---|
| ENTRADA | US$ 10,9 ≈ **R$ 61** | US$ 0,72 ≈ **R$ 4,0** | US$ 0,25 ≈ **R$ 1,4** |
| SAÍDA | US$ 19 ≈ **R$ 107** | US$ 4,7 ≈ **R$ 26** | US$ 4,4 ≈ **R$ 24,6** |

Como a parte 2 chega a esses números sem mexer no app: ✨ Descrever vira Haiku (15 itens: US$ 0,34 → ~0,02; os preços do Haiku são 1/20 dos do
Sonnet em todos os componentes) e a revisão do painel inteira (texto, fotos n2/n3 e geral) passa a ir em lote, 50% mais barata (entrada: US$ 0,30 →
0,15; saída: US$ 0,57 → 0,29). Estimativa de tokens, não medição: o desconto de lote é de 50% sobre todos os tokens, mas o cache de prompt dentro de
um lote é "melhor esforço" (os pedidos de um item, que repetem o mesmo system, costumam acertar). Os números reais saem em Ajustes → Custo da IA
(bloco "Revisão em lote": chamadas, pago e economia). A saída quase não cai sem o app, porque ~87% dela é o copiloto/Revisão da Nova no celular.

Ler laudo (PDF de 30 páginas): Opus ≈ US$ 0,46 (R$ 2,6) → Sonnet ≈ US$ 0,23 (R$ 1,3).
Modo completo (Sonnet no texto, Opus nas fotos/comparação, todos os críticos no nível 3): ~5–10× o econômico. Modo mínimo:
entrada ≈ R$ 0,20 (só texto Haiku), saída ≈ R$ 2 (comparar por texto, sem fotos).

Os números reais aparecem em Ajustes → Custo da IA (por origem, modelo, rota, média por vistoria, top 10, taxa de cache).

## 5. Contratos (inalterados) e o que mudou por dentro

- `descrever-item`: mesmo pedido e mesma resposta (`texto, alteracoes, citados, avisos, defeitos, contagem, modelo`); no modo
  mínimo entra o aviso "Orçamento da IA atingido: a IA não olhou as fotos agora…". `modelo` agora diz o modelo usado
  (`claude-haiku-5-5`/`claude-sonnet-5-5`) ou `sem_ia` quando o texto curto voltou sem chamada.
- `ler-laudo` e `nova-api`: mesmos contratos; `meta.modelo` reflete o modelo da política. `GET /v1/saude` continua com
  `versaoPadrao ebb2729385c1.df28724f0e9d.…` (os prompts não mudaram).
- `painel-ia`: contrato igual + campo opcional `funil`. Aceita também o header `x-ia-segredo` (segredo `rv_ia_segredo` do
  Vault, hash em `privado.rv_segredos_servico` nome `ia`) para chamadas servidor→servidor (pg_net/pg_cron/testes).
- App (Flutter): **nenhuma mudança** — tudo fica no servidor (modelos, cortes de foto, orçamento). Para reduzir ainda mais
  no futuro (fora deste escopo): o app podia mandar 3 fotos no corrigir e ~768 px no comparar.

## 6. Funções e permissões (`ia_custos.sql`)

| Função | Quem | O que |
|---|---|---|
| `rv_ia_politica()` | authenticated (gestor) e service_role | modo, modo efetivo, motivo, modelos da rota, limiares, orçamento |
| `rv_ia_registrar_custo(jsonb)` | service_role | grava uma chamada em `rv_ia_custos` |
| `rv_ia_custo_usd(...)`, `rv_ia_gasto_brl(timestamptz)`, `rv_ia_orcamento_alertas()` | service_role (internas) | preço, gasto no período, alertas |
| `rv_ia_custo_painel(p_dias)` | gestor | tudo que a tela Custo da IA mostra |
| `rv_ia_salvar_config(jsonb)` | gestor | `{modo, modelos:{economico|completo:{rota: modelo}}, mensal_brl, diario_brl, alerta_pct, forcar_horas, usd_brl}` → política |

Tabelas: `rv_ia_custos`, `rv_ia_foto_veredito` (cache por SHA-256 da foto + nível + versão do prompt + contexto),
`rv_ia_texto_cache` (só o painel; resposta JSON do nível 1). RLS: leitura só gestor; escrita só servidor. Mudou um prompt?
Suba `VERSAO_FOTO`/`VERSAO_TEXTO` em `painel-ia/index.ts` para o cache antigo não ser reaproveitado.

## 7. Testes feitos (26/10/2026)

- Orçamento, em transação desfeita: registrar R$ 0,0022 (Haiku) e R$ 145,60 (Sonnet, 3 M tokens) → `modo_efetivo` passou de
  `economico` a `minimo`, motivo "Orçamento do dia da IA atingido…", `rv_ia_orcamento_alertas` e `rv_alertas_calc` devolveram
  "Orçamento da IA do dia: 364%". Nada ficou gravado (`rv_ia_custos` segue vazia).
- `nova-api /v1/saude` via pg_net: 200, `versaoPadrao ebb2729385c1.df28724f0e9d.15fe1574ba2f` (igual ao bundle local).
- `descrever-item` e `ler-laudo` via pg_net com a chave anon: 401 com a mensagem de sempre (login exigido) — funções sobem e
  mantêm o contrato de erro.
- `painel-ia {acao:"pendentes"}` via pg_net com `x-ia-segredo`: 200 com a situação da vistoria (nenhum dado novo).
- `rv_ia_custo_painel(30)` com JWT de gestor simulado: devolve a estrutura completa (mês zerado).
- `npm run build` do painel: ok.

## 8. Parte 2 — o que foi implementado no servidor/painel (não publicado)

Decisão do dono: "faça com que tudo se reduza, mas sem perder a qualidade". Itens críticos (medidor, chaves, estrutura/infiltração/umidade/trinca,
itens com alteração/reparo) continuam com Sonnet no nível 3 do painel e com a revisão humana; **nada trava o vistoriador no app**.

**Revisão do painel em lote (Message Batches API, −50%).** `backend/supabase/sql/ia_custos_2.sql` cria `rv_ia_lote` (vistoria_id, item_id, `pedido`
jsonb só com metadados — custom_id/chave de cache, nível, modelo, nunca texto nem foto —, batch_id, situacao `fila|enviado|concluido|erro|cancelado`,
criado_em, concluido_em) e o job `renova-ia-lote` (pg_cron, a cada 10 min → `rv_ia_lote_disparar()` → pg_net → `painel-ia {acao:"lote_rodar"}` com o
segredo do Vault `rv_ia_segredo`; só chama se `rv_ia_lote_ha_trabalho()`). `lote_rodar` = **colher** (lotes `ended`: grava as respostas em
`rv_ia_texto_cache`/`rv_ia_foto_veredito`, o custo em `rv_ia_custos` com `lote = true` a preço de lote, e devolve as linhas à fila) + **enviar**
(`rv_ia_lote_enfileirar` põe na fila o que falta nas vistorias concluídas, em revisão, dos últimos 14 dias, com as fotos já no servidor ou concluídas
há mais de 30 min; roda o MESMO funil em "modo lote", onde cada chamada vira um pedido do lote em vez de uma chamada; manda um lote). Como o nível 3
depende do nível 2, um item leva até 3 rodadas (texto+n2 → n3 → gravação). Na rodada final tudo vem do cache e o resultado cai em `rv_ia_gravar`
exatamente como na revisão síncrona (`rv_ia_achados`, `rv_correcoes`, `rv_ia_execucoes`, liberação automática, achados "revisão humana"). A Batches API
não aceita `fallbacks`: no lote uma recusa vira o mesmo "suspeito/recusado" do Haiku (e um crítico recusado cai na revisão humana). Item que o gestor
revisou na hora ("Revisar agora") depois de entrar na fila é cancelado do lote. O estado `rv_ia_lote` também aparece em `rv_ia_situacao` →
`lote {ativo, fila, enviado, desde, ultimo_erro}`; o painel mostra "Revisão da Nova em andamento (lote) · na fila desde …" e o botão vira
**Revisar agora** (caminho síncrono, preço normal). Com o lote ligado, a revisão automática ao abrir a vistoria não dispara mais. Liga/desliga em
Ajustes → Custo da IA → Revisão em lote (`rv_ajustes.ia_lote.ativo`; `dias` e `espera_fotos_min` ajustáveis no banco). Os preços ficam em
`rv_ajustes.ia_precos` (`lote_desconto` 0,5).

**✨ Descrever com Haiku.** `rv_ajustes.ia_modelos.economico.descrever` = Haiku (o servidor corta em 4 fotos; Sonnet no modo `completo`, Opus lá só se
o gestor escolher). Contrato igual.

**Copiloto da saída: rota `comparar_texto` e cache.** O servidor aceita pedidos de comparação sem fotos (rota `comparar_texto`, Haiku no econômico e
Sonnet no completo) e um campo opcional `chave` (hex de SHA-256): com ele a resposta é guardada em `rv_ia_comparar_cache` e o mesmo item sem mudança
volta de lá (`reaproveitado: true` na resposta; só origem app). O registro do copiloto v2 (`fotos_ia`, `reaproveitado`, `hash`) já é lido pelo painel:
a comparação só por texto, a resposta de cache e o "sem alteração" **não** contam como "fotos já conferidas" e o painel olha as fotos no nível 2;
registros v1 continuam valendo como antes.

**Cache por foto/texto.** A chave de cache de foto passa a usar o id da foto quando não há SHA-256 (app antigo) — a mesma foto nunca é paga duas vezes.

**Observabilidade.** Todos os caminhos continuam gravando `rv_ia_custos`. `rv_ia_custo_painel` ganhou `lote` e `comparar_cache`; `rv_ia_salvar_config`
aceita `lote_ativo` e a rota `comparar_texto`; `rv_ia_politica` devolve `lote`.

**Contratos.** App e `nova-api` iguais: `GET /v1/saude` `versaoPadrao` continua `ebb2729385c1.df28724f0e9d.15fe1574ba2f` (os prompts não mudaram); só o
hash do núcleo empacotado (`recursos.ts`, `nucleo.js`) muda, porque o código mudou — ver "Como publicar".

**Pode reduzir a qualidade (a conferir):** (1) o Haiku no ✨ Descrever escreve com um pouco menos de finura que o Sonnet em fotos difíceis — o texto
sempre passa pelo vistoriador e pelo corretor de termos; (2) o lote atrasa a revisão em até ~1 h (o gestor pode adiantar); (3) sem `fallbacks` no
lote, uma recusa por engano do Sonnet vira revisão humana em vez de tentar outro modelo; (4) o cache cego da comparação só vale quando o app manda a
`chave` (seção 9).

**Como publicar (depois da confirmação do dono), nesta ordem:** (a) aplicar `ia_custos_2.sql` (migration aditiva) e depois os `revoke/grant` do fim do
arquivo e o `cron.schedule('renova-ia-lote', '*/10 * * * *', ...)`; (b) `python3 tools/publicar_recursos_nova.py` e rodar os SQL gerados (grava o novo
núcleo em `rv_api_recursos`, só aditivo); (c) publicar `painel-ia` (com `_compartilhado`), `descrever-item`, `ler-laudo` e `nova-api` (`--no-verify-jwt`);
(d) publicar o painel. Teste do lote sem deixar dados: com uma vistoria de teste marcada, `painel-ia {acao:"lote_enviar"}` e `{acao:"lote_colher"}`
via pg_net com `x-ia-segredo`; ao fim marcar as linhas `rv_ia_lote` como `cancelado` (nunca DELETE).

## 9. Pendente no app (APK) — não alterado por decisão do dono

O trabalho já está pronto e testado (analyze limpo, 380+ testes) mas foi retirado do repositório; fica guardado como patch e não foi commitado.
Quando o dono liberar mexer no `app/`, as reduções 1, 2 e 3 do pedido valem assim:

1. **Copiloto por TEXTO primeiro** (`item_saida.dart`): rota `comparar_texto` (Haiku, sem fotos); as fotos só vão se o vistoriador marcou
   alteração/reparo, o item é crítico, o texto da saída difere da entrada, o item não foi marcado, ou a passada por texto levantou suspeita.
   "Sem alteração" + mesmo texto → nenhuma foto, registrado em `item.copiloto` (v2: `fotos_ia`, `reaproveitado`) para o painel saber o que foi e o que
   não foi conferido (já lido pelo servidor).
2. **Revisão da Nova ao concluir sem pagar de novo** (`vistoria_concluir.dart`): hash por item (textos + ids das fotos + decisão) guardado no registro
   local; igual → reaproveita; o mesmo hash vai como `chave` para o cache do servidor.
3. **Fotos menores**: no máximo 2 + 2 a ~768 px (4 + 4 a 1024 px nos críticos), preferindo defeito/detalhe e as marcadas; Descrever 4 e Corrigir 3 fotos
   a 768 px. O que fica guardado e vai para a nuvem não muda — só o que vai à IA.
Estimativa de efeito (não medida, premissas da seção 4): copiloto + revisão final da saída de US$ 4,1 para ~US$ 1,0–1,5 (≈ R$ 6–8), levando a SAÍDA de
≈ R$ 24,6 para ≈ R$ 8–10 e a ENTRADA (revisão de 3 fotos a 768 px) de ≈ R$ 1,4 para ≈ R$ 1,2.

