# Painel Renova (novo) — contrato do backend

Estado: **aplicado em produção** (Supabase `xzpgufkdhtsyfiljvosi`), exceto o que está marcado ⏳.
SQL de referência: `backend/supabase/sql/painel_rv.sql` (seções 1–13). Edge Functions: `painel-publico` (v1),
`painel-ia` (v1), `agenda-app` (v3, ganhou `codigo`).

Endereço do painel: **https://portal.renovavistoria.com.br/painel** (links externos `/painel/l/:token`, laudo
`/painel/vistorias/:id/laudo`). A base fica em `rv_ajustes.painel_url` e é usada nas URLs geradas pelo banco.

## Convenções
- RPCs `public.rv_*` via `sb().rpc('nome', { parametros })` — nomes de parâmetro **exatos** abaixo.
- Erros: mensagem pt-BR em `error.message`; `code`: `P0001` regra, `22023` dado inválido, `42501` sem acesso, `P0002` não encontrado.
  `rv_liberar` põe a lista de bloqueios (JSON) em `error.details`.
- "Gestor" = `app_eh_gestor()`. "Imobiliária" = `rv_eh_imob()` (vínculo em `portal_imob_acessos`, ou link antigo `imob_links`).
  **Uma imobiliária por usuário** (a chave de `portal_imob_acessos` é `user_id`): não há seletor de imobiliária.
- Situação da revisão: `em_revisao` → `liberada` → (`em_contestacao`) → `encerrada`. "Liberada ou posterior" = os três últimos.
  `situacao = null` nas listas = vistoria ainda não concluída no app.
- Vistoria concluída no app = `app_vistorias.status in ('finalizadaAguardandoEnvio','enviada')` → gatilho cria `rv_revisoes` (`em_revisao`).
- Nada é apagado: remoções viram marcações. Filtre sempre: `rv_ia_achados.substituido_em is null`,
  `rv_apontamentos.substituido_em is null`, `rv_ia_execucoes.substituido_em is null`.

## Perfil (login único)
| RPC | Retorno |
|---|---|
| `app_eh_gestor()` | boolean → painel completo |
| `rv_eh_imob()` | boolean → painel reduzido |
| `rv_minhas_imobiliarias()` | `[{imob_id, nome, cidade}]` (0 ou 1 linha) — use este no front |
| `rv_minhas_imobs()` | `setof text` (ids; usado nas políticas RLS) |

## Cadastros
- `rv_vistoriadores()` (gestor) → `[{email, nome, regiao}]` (portal_membros ativos).
- `rv_imobiliarias()` → `[{id, nome, cidade, regiao}]` (gestor: todas; imobiliária: a dela).
- `rv_regioes()` → `[{regiao}]` (valores de `portal_agenda.grupo`).
- Pessoas: tabela `rv_pessoas` direto (gestor). Locações: `rv_locacoes` direto (gestor), com `garantia` (abaixo).
- **Garantia locatícia** (`portal_agenda.garantia` e `rv_locacoes.garantia`, text, null = não informada; check
  `portal_agenda_garantia_codigo` / `rv_locacoes_garantia_codigo`): `fianca` (Seguro fiança), `caucao` (Caução), `fiador`
  (Fiador), `titulo` (Título de capitalização), `sem` (Sem garantia). `rv_garantia_codigo(text)` normaliza ('' → null) e
  recusa código fora da lista (22023). Rótulos no painel: `src/ui/Garantia.tsx`; no laudo: "GARANTIA: Seguro fiança".

## Imóveis (cadastro único por endereço)
- `rv_buscar_imoveis(busca text)` (gestor) → `rv_imoveis[]` (até 50; vazio = mais recentes; CEP com 5+ dígitos; palavras do endereço/código).
- `rv_imob_imoveis(p_imob_id text, busca text = '')` → idem, só imóveis ligados à imobiliária.
- `rv_upsert_imovel(dados jsonb)` (gestor) → `uuid`. Com `dados.id`: atualiza só as chaves enviadas. Sem id: se a chave de
  endereço (CEP+número+complemento, ou logradouro+número+complemento+cidade) já existe, mescla os valores não vazios e devolve
  o id existente; senão cria. Chaves: `cep, logradouro, numero, complemento, bairro, cidade, uf, tipo
  (casa|apartamento|sobrado|comercial|terreno|outro), m2, mobilia (sem|semi|mobiliado), planejados, imob_id, codigo_imobiliaria, lat, lng, obs`.
- `rv_imoveis` direto (select): gestor tudo; imobiliária os ligados a ela.
- `rv_linha_do_tempo(imovel_id uuid)` (gestor) / `rv_imob_linha_do_tempo(p_imob_id text, imovel_id uuid)` →
  `[{quando, fonte:'agenda'|'vistoria', id, tipo, situacao, vistoriador, endereco, imobiliaria, vistoria_id, codigo_rv}]`
  (por `imovel_id` ou pelo endereço; agenda `situacao` = `agendada|realizada`; vistoria = situação da revisão ou `em_andamento`;
  a imobiliária só vê agendamentos dela e vistorias liberadas dela).

## Agenda (`portal_agenda`)
- `rv_agenda(de date, ate date)` (gestor, máx. 92 dias) / `rv_imob_agenda(p_imob_id text, de date, ate date)` → linhas de
  `portal_agenda` (todas as colunas, incl. `imovel_id, mobilia, planejados, chaves_local, chaves_contato, locacao_id, imob_id,
  acompanhada, origem_painel, codigo_rv`).
- `rv_agendamento(agenda_id text)` → 0/1 linha (use em vez de ler `portal_agenda` direto: gestor só por `app_eh_gestor()` não
  passa na política antiga da tabela).
- **Regras de horário**: `hora` = um dos horários fixos `09:00, 10:30, 12:00, 13:00, 14:30, 16:00` quando **acompanhada**
  (SAIDA é sempre acompanhada) → `inicio = "AAAA-MM-DDTHH:MM"`; senão `hora = "Manhã"` (9:00–11:30) ou `"Tarde"` (13:00–16:00)
  → `inicio = "Manhã"`/`"Tarde"` (texto). `acompanhada` (bool) vai no payload.
- **Capacidade**: máx. `rv_ajustes.limite_por_horario` (5) por horário/dia/região (`grupo`), todas as imobiliárias e os dois
  painéis; períodos: `limite_por_periodo` (null = sem limite). Erro P0001: "Horário 10:30 de 15/03 já tem 5 vistorias na região PIRACICABA. Escolha outro horário."
- `rv_vagas(p_dia date, p_regiao text)` → `[{slot, tipo:'horario'|'periodo', ocupadas, limite, livre}]` (6 horários + Manhã + Tarde; `limite/livre` null = sem limite).
- `rv_salvar_agendamento(dados jsonb)` (gestor) → `id` (text). `dados`: `{id?, imovel_id (obrig.), dia 'AAAA-MM-DD', hora,
  tipo 'ENTRADA'|'SAIDA'|'REVISTORIA'|'CONSTATACAO', acompanhada?, imob_id?, vist_email?, m2?, mobilia?, planejados?,
  chaves_local? (imobiliaria|portaria|inquilino|cofre|outro), chaves_contato?, locacao_id?, garantia?, obs?, origem_id?, grupo?}`.
  `garantia` (código acima): novo agendamento sem ela herda a da locação; na edição, só muda se a chave vier no `dados`;
  vindo com `locacao_id`, também grava em `rv_locacoes.garantia` (a garantia é do contrato).
  Preenche as colunas antigas (`imovel` = "logradouro, número - complemento", `bairro, cidade, empresa` = nome da imobiliária,
  `vist_nome, mobiliado = mobilia<>'sem', geo_lat/lng` do imóvel, `grupo` pela região da imobiliária), `origem_painel='rv'`
  e `codigo_rv`. id novo `rv-` + 24 hex.
- `rv_imob_agendar(p_imob_id text, p_dados jsonb)` (imobiliária; **dois parâmetros**) → `id`. `p_dados`: `{tipo, dia, hora,
  acompanhada?, imovel_id? | imovel:{cep, logradouro, numero, complemento, bairro, cidade, uf, tipo}, m2?, mobilia?, planejados?,
  chaves_local?, chaves_contato?, inquilino? (texto), locador? (texto), garantia?, obs?}`. Sem vistoriador; data não pode ter passado;
  completa no imóvel só o que estiver vazio. `obs` recebe inquilino/locador e "Pedido pela imobiliária (e-mail)".
- `rv_atribuir_vistoriador(agenda_id text, email text|null)` (gestor) → void (null tira o vistoriador). O app recebe pela `agenda-app`.
- **Atribuição automática** (`backend/supabase/sql/atribuicao_auto.sql`; ajuste `rv_ajustes.atribuicao`
  `{ativa, modo: automatica|sugerida|manual, criterio: regiao+carga+horario[+historico][+qualidade], aplicar_em_portal, ...}`):
  gatilho `rv_portal_agenda_atrib` (AFTER INSERT/UPDATE de vist_email em `portal_agenda`, só `origem_painel='rv'`) chama
  `rv_atribuir_auto`. Andamento em `rv_agenda_atribuicoes` (sugestão em `sugerido_email/sugerido_nome`) e `rv_agenda_eventos`.
  - `rv_sugerir_vistoriador(agenda_id text)` (gestor) → `[{posicao, email, nome, pontos, disponivel, motivo, detalhes}]`.
  - `rv_atribuir_auto(agenda_id text, p_modo text = null)` (gestor) → `{ok, situacao, vist_email, vist_nome, motivo, candidatos}`.
  - `rv_agenda_atribuicao_info(p_ids text[])` (gestor: tudo; imobiliária: só as dela e só o andamento) →
    `[{agenda_id, recebida_em, situacao, modo, vist_nome, atribuida_em, automatica, app_visto_em, (gestor:) motivo, candidatos, sugerido_*}]`.
  - `rv_atribuicao_config()` / `rv_salvar_atribuicao(p jsonb)` (gestor). `fila_email_ok=false` → nenhum e-mail para a imobiliária.
  - Aviso da equipe: `portal_notificacoes` (`para='equipe'`, `tab='agenda'`, `ref=agenda_id`) + Operação › Alertas (`sem_vistoriador`, `atribuicao`).
- **Aceite/recusa pelo vistoriador** (`backend/supabase/sql/aceite_vistoria.sql`): a atribuição nasce `aceite='pendente'` com
  `aceite_prazo` (ajuste `exigir_aceite` padrão true, `prazo_aceite_min` padrão 120). App: `rv_app_aceitar(agenda_id text)` e
  `rv_app_recusar(agenda_id text, motivo text)` (só o vistoriador atribuído; idempotentes). Recusa tira o vistoriador do
  agendamento, grava em `rv_agenda_atribuicoes.recusas`, situação `recusada`, aviso `portal_notificacoes` "Vistoria recusada por X —
  atribuir outro vistoriador" e alerta `recusada` em Operação; modo `automatica` já oferece ao próximo (quem recusou não volta a ser
  candidato). `rv_aceite_vencidos()` (pg_cron `renova-aceite-vencidos`, 10 min): prazo vencido avisa a equipe (alerta `aceite_vencido`)
  e, no modo automático, reatribui. `rv_agenda_atribuicao_info` traz `aceite`, `aceite_em` e (gestor) `recusas`, `aceite_prazo`,
  `aceite_motivo`. Gestor/master que atribui a si mesmo e atribuições anteriores ao aceite contam como aceitas. `agenda-app` (v6)
  devolve `aceite: 'pendente' | 'aceita'` em cada item (só para o próprio vist_email; membro de equipe vem como aceita).
- **Permissões (regra do dono)** (`backend/supabase/sql/masters_permissoes.sql`): `rv_masters(email, nome, ativo)` (só o banco
  edita), `rv_eh_master()`, e `app_eh_gestor()` = equipe interna (@renovavistoria.com.br) + `gestores` + masters. Escrita no
  painel só por gestor/master; imobiliária só pede agendamento. `rv_app_perfil()` → `{email, master, gestor, pode_criar_vistoria}`:
  o app só mostra "Nova vistoria" para master; o resto vem da agenda do sistema.
- `rv_codigo_para_agenda(agenda_id text)` (gestor) → código (cria para agendamento antigo, sob demanda).

## Rescisão (módulo do portal atual)
- `rv_listar_rescisoes(p_situacao text = null)` → `[{id, numero, imob_id, imobiliaria, imovel, cidade, contrato, inq_nome,
  inq_whats, inq_email, loc_nome, loc_whats, loc_email, data_aviso, data_limite, data_desocupacao, vistoria_em, agenda_id,
  codigo_rv, vist_email, etapa, status ('ativa'|'cancelada'…), laudo_liberado_em, laudo_url, criado_em}]` (sem tokens/CPF; imobiliária só as dela).
- `rv_agendar_da_rescisao(p_rescisao_id uuid, p_dia date, p_inicio text, p_vistoriador_email text = null, p_obs text = null)`
  (gestor, ou a imobiliária dona; vistoriador só gestor) → `{agenda_id, codigo_rv, imovel_id, locacao_id, inicio}`.
  SAIDA acompanhada (`p_inicio` = horário fixo), capacidade, cadastro único do imóvel, pessoas e locação; grava em
  `portal_rescisoes` só `agenda_id` e `vistoria_em`, e um evento "Vistoria de saída agendada para DD/MM/AAAA, HH:MM… Código RV-…".
- `rv_agendar_da_rescisao(p_rescisao_id, p_dia, p_inicio, p_vistoriador_email, p_obs, p_garantia text)` (sobrecarga com os
  6 parâmetros, todos obrigatórios — passe null nos opcionais): o mesmo + grava a garantia no agendamento e na locação;
  devolve também `garantia`. A de 5 parâmetros continua igual.
- Ao liberar a vistoria desse agendamento: `portal_rescisoes.laudo_liberado_em` e `laudo_url` (= painel_url + `/vistorias/{id}/laudo`)
  + evento "Laudo de saída liberado · RV-…".

## Vistorias
- `rv_vistorias(busca text = '', filtro_tipo text = null, filtro_situacao text = null, limite int = 300)` (gestor) /
  `rv_imob_vistorias(p_imob_id text, busca text = '', limite int = 300)` (só liberadas dela) →
  `[{id, codigo_rv, tipo, status, endereco, data, vistoriador, vistoriador_email, total_fotos, fotos_confirmadas, situacao,
  concluida, imovel_id, agenda_id, imob_id, imobiliaria, revisor_email, liberada_em, liberada_pela_ia, ia_em,
  contestacoes_abertas, achados_abertos (0 para imobiliária), atualizado_em}]`. `filtro_situacao` aceita também `em_andamento`.
- Leitura direta (RLS): `app_vistorias`, `app_fotos`, `rv_revisoes`, `rv_correcoes` (imobiliária: só aplicada/aceita),
  `rv_contestacoes`, `rv_apontamentos`, `rv_assinaturas` → gestor tudo; imobiliária só vistorias liberadas dela.
  Fotos: `storage.from('vistorias').createSignedUrls(...)` funciona para gestor e para a imobiliária (pasta da vistoria liberada).
- `rv_links` direto: só gestor. Imobiliária: `rv_imob_links(vistoria_id uuid)` → `[{id, tipo, papel, criado_em, expira_em,
  cancelado_em, acessos, ultimo_acesso, ativo}]` (sem token).

## Revisão, IA e liberação
Tabelas (gestor): `rv_correcoes`, `rv_refazer`, `rv_ia_achados`, `rv_ia_execucoes`, `rv_ajustes`.
- **Texto vigente do item** = correção mais recente (`em desc`) com `situacao in ('aplicada','aceita')`; sem ela, o do app.
- `rv_correcoes`: `origem 'manual'|'ia'`, `situacao 'aplicada'|'sugerida'|'aceita'|'rejeitada'|'desfeita'|'substituida'`,
  `tipo 'escrita'|'fato'`, `alteracoes jsonb [{de,para,motivo,tipo}]`, `avisos jsonb`, `decidido_por/em` (gatilho).
  Manual: insert `{vistoria_id, item_id, ambiente, item, texto_original, texto_corrigido, origem:'manual', situacao:'aplicada', tipo:'escrita'}`.
  Desfazer: `update situacao='desfeita'`. Aceitar sugestão de fato: `'aceita'` (vira a vigente). Rejeitar: `'rejeitada'`.
- `rv_ia_achados` (filtre `substituido_em is null`): `escopo 'item'|'geral', origem 'ia'|'regra', tipo, gravidade
  'alta'|'media'|'baixa', descricao, evidencia jsonb {texto?, fotos?:[i], fotos_entrada?:[i], copiloto?}, foto_indice,
  situacao 'aberto'|'resolvido'|'ignorado', justificativa, resolvido_por/em, criado_em, em`. `ignorado` exige justificativa (≥3; erro 23514).
  Tipos: `foto_sem_texto, texto_sem_foto, divergencia, faltou_descrever, estado, quantidade, padrao, mudanca_nao_descrita,
  reparo_ausente, item_faltando, ambiente_vazio, nao_verificado, sem_texto, sem_foto, fotos_em_x, medidor, chaves, contradicao, outro`.
- `rv_ia_execucoes`: `item_id` (null = geral), `situacao` gerada `'rodando'|'concluida'|'erro'`, `em`, `erro`, `modelo`
  (`'reaproveitado_app'` quando usou o copiloto do app), `avisos`, `substituido_em`.
- `rv_ia_pendentes(vistoria_id uuid)` → `{itens_total, itens_pendentes:[item_id], rodando:[item_id|''], geral_concluida, ia_em}`.
- `rv_bloqueios_liberacao(vistoria_id uuid)` → `{pode, bloqueios:[{codigo, quantidade, mensagem, itens?}]}`;
  códigos `nao_concluida, achados (alta/média abertos), ia_pendente, ia_geral_pendente, sugestoes, refazer`.
- `rv_liberar(vistoria_id uuid)` → `{ok, ja_liberada, situacao, codigo_rv, liberada_em, revisor_email}` ou erro P0001 com os bloqueios.
- `rv_definir_situacao(vistoria_id uuid, situacao text)` → `{ok, situacao}` (`liberada` passa por `rv_liberar`; `em_revisao`
  reabre e os links param; `encerrada`/`em_contestacao` só depois de liberada).
- **Liberação automática**: ao fim de cada execução da IA, se `rv_ajustes.liberacao_automatica` (padrão true), `em_revisao`,
  nada rodando e sem bloqueios → `liberada`, `revisor_email='IA'` ("Liberada pela IA"). Desligar:
  `from('rv_ajustes').update({valor:false}).eq('chave','liberacao_automatica')`.
- `rv_ajustes` (chave → valor jsonb): `liberacao_automatica` (true), `limite_por_horario` (5), `limite_por_periodo` (null),
  `painel_url` ("https://portal.renovavistoria.com.br/painel").

### Edge Function `painel-ia` (verify_jwt; só gestor) — `POST {SUPABASE_URL}/functions/v1/painel-ia`
Headers: `apikey: <anon>`, `Authorization: Bearer <jwt do usuário>`. Erros `{erro}` (401/403/400/404/5xx).
- `{acao:"revisar_item", vistoria_id, item_id}` → `{ok, item_id, reaproveitado_app, execucao_id, achados, correcao_id, sugestoes, liberada}`.
  Lê o item (texto vigente), até 6 fotos do item (+ até 4 da entrada na SAÍDA/REVISTORIA via `entrada_id`/`entrada_item_id`),
  corrige a escrita no padrão Renova (aplicada, com Desfazer), propõe fatos (sugerida) e grava achados.
  Copiloto do app ainda válido e sem pendência alta/média ignorada → não compara fotos de novo (`reaproveitado_app: true`).
  Um item por chamada (o painel roda 3 em paralelo; ~20–90 s por item).
- `{acao:"revisar_geral", vistoria_id}` → `{ok, regras, execucao_id, achados, liberada}` (regras em código: ambiente sem item,
  item sem texto/foto, não verificado na saída, item da entrada faltando na saída, fotos em X, medidores, chaves saída×entrada,
  fotos não enviadas; + uma passada da IA no texto inteiro: contradições e padrão).
- `{acao:"pendentes", vistoria_id}` → igual a `rv_ia_pendentes`.
Chave da IA: secret `ANTHROPIC_API_KEY` ou Vault via `chave_ia_vistoria()` (a do Vault existe).
- **Custo** (v2, `painel/CUSTO_IA.md`): funil Haiku → Sonnet com cache por SHA-256 da foto; a resposta ganha o campo opcional
  `funil`. Header alternativo `x-ia-segredo` (Vault `rv_ia_segredo`) para servidor→servidor. Política e orçamento em
  `rv_ajustes` (`ia_modo`, `ia_modelos`, `ia_orcamento`, `ia_precos`, `ia_foto_limiares`); log em `rv_ia_custos`;
  RPCs do gestor `rv_ia_politica()`, `rv_ia_custo_painel(p_dias)`, `rv_ia_salvar_config(p jsonb)` (tela Ajustes → Custo da IA).

## Links externos e contestação
- `rv_criar_link(tipo text, papel text, vistoria_id uuid, pessoa_id uuid = null, dias int = 10)` (gestor) → linha de `rv_links`
  `{id, token, tipo, papel, vistoria_id, pessoa_id, criado_em, expira_em, cancelado_em, criado_por, acessos, ultimo_acesso}`.
  `tipo 'fotos'|'contestacao'|'assinatura'`; `papel 'inquilino'|'locador'|'imobiliaria'|'outro'`; `dias` 1–10; só com vistoria
  liberada ou posterior (contestação não em `encerrada`). URL: `{painel_url}/l/{token}`.
  **Laudo web externo** = link `fotos` (mostra ambientes, itens, textos e fotos); não existe tipo `laudo` (a checagem não muda sem DROP).
- `rv_cancelar_link(link_id uuid)`; `rv_refazer_link(link_id uuid, dias int = 10)` → novo link (o antigo é cancelado).
- `rv_responder_apontamento(apontamento_id uuid, resposta_situacao 'mantido'|'corrigido'|'revistoria', resposta text)` →
  quando todos os apontamentos vigentes têm resposta, a contestação vira `respondida`; sem contestações abertas, a revisão volta de `em_contestacao` para `liberada`.

### Edge Function `painel-publico` (sem login) — `{SUPABASE_URL}/functions/v1/painel-publico`
- `GET ?token=…` (ou `POST {acao:"abrir", token}`) → `{link:{tipo,papel,expira_em}, situacao_revisao, imobiliaria:{nome},
  vistoria:{id,tipo,endereco,data,vistoriador,codigo_rv}, ambientes:[{id,numero,nome,itens:[{id,numero,nome,texto,corrigido,
  estado?,situacao?,classificacao?,reparo?,fotos:[{url,legenda,midia}]}]}], contestacao?:{id,situacao,nome,enviada_em,
  apontamentos:[{…, fotos:[{caminho,url}]}]}, limites?, assinatura?:{aceite_em,nome}}` (medidores viram o último ambiente "Medidores"; URLs valem 1 h).
- `POST {acao:"preparar_fotos", token, quantidade 1–4}` → `{contestacao_id, uploads:[{caminho, url_assinada_upload, token_upload}]}`
  (enviar com `PUT url_assinada_upload`, `Content-Type: image/jpeg`).
- `POST {acao:"contestar", token, nome, apontamentos:[{ambiente_id, item_id, texto, fotos:[caminhos]}]}` → `{ok, contestacao, enviada_em}`;
  reenviar substitui os apontamentos ainda sem resposta; revisão vira `em_contestacao`.
- `POST {acao:"assinar", token, nome, documento}` → `{ok, ja_assinado, assinatura:{aceite_em, nome, hash_snapshot}}` (CPF/CNPJ válido; hash sha256 do snapshot + correções vigentes).
- Erros `{erro}`: 404 link inexistente, 410 expirado/cancelado, 403 vistoria voltou para revisão, 400 dados inválidos.

## Acessos das imobiliárias (gestor)
- `rv_criar_acesso_imob(p_imob_id text, p_email text, p_nome text, p_senha text)` → `{user_id, email, resultado}`;
  `resultado`: `criado` | `senha trocada` (conta já ligada a esta imobiliária ou criada pelo painel) | `vinculado` (conta de outro
  sistema: liga sem trocar a senha). Senha ≥ 8. Recusa e-mail da equipe Renova e e-mail ligado a outra imobiliária.
- `rv_listar_acessos_imob(p_imob_id text)` → `[{user_id, email, nome, papel, criado_em, ultimo_login}]`.
- ⏳ `rv_remover_acesso_imob(p_user_id uuid, p_imob_id text)` → **pendente de aprovação do dono** (o Supabase pede confirmação
  por causa do DELETE em `portal_imob_acessos`; o SQL está na seção 12 de `painel_rv.sql`). Até lá, esconda o botão ou trate o erro 42883/PGRST202.

## App do vistoriador
- `agenda-app` devolve também `codigo` (código RV ou null) em cada item.
- `rv_app_situacoes(p_ids uuid[])` → `[{vistoria_id, codigo_rv, situacao, liberada_em, liberada_pela_ia, refazer_pendentes}]` (só as dele).
- `rv_app_refazer(p_vistoria_id uuid)` → `[{id, ambiente_id, item_id (null = ambiente inteiro), motivo, em}]` pendentes.
- `rv_app_refazer_feito(p_refazer_id uuid)` → `{ok, pendentes}`. Zerando os pendentes, a revisão volta a `em_revisao` e as
  execuções da IA dos itens refeitos (e a geral) ficam substituídas, para a IA revisar de novo.

## PDF do laudo
- Título (PDF, faixa do topo e web): "VISTORIA DE ENTRADA", "VISTORIA DE SAÍDA", "VISTORIA DE CONSTATAÇÃO" e "REVISTORIA"
  (sem "LAUDO DE"), centralizado na cor do tipo (`laudo_pdf.titulo_exibicao` / `tituloExibicao` no LaudoWeb). O cartão sempre
  mostra Metragem ("—" sem dado) e, na entrada e na saída, Garantia ("—" sem dado; nos demais tipos só quando houver).
- Bucket privado `laudos` (`application/pdf`, até 60 MB). Caminho: `{vistoria_id}/v{versao}.pdf`. Gestor lê/grava; imobiliária
  lê os das vistorias liberadas dela.
- Tabela `rv_laudos_pdf (id, vistoria_id, versao, caminho, gerado_em, gerado_por, bytes, hash)` (gestor; imobiliária lê as dela).
- `rv_registrar_laudo_pdf(p_vistoria_id uuid, p_caminho text, p_bytes bigint, p_hash text, p_gerado_por text)` (só service role)
  → `{id, versao, caminho}` (versão = última + 1).
- O gerador NÃO tem a service role: lê tudo pela Edge Function `painel-laudo-dados` (abaixo), que usa a service role
  dentro do Supabase: `app_vistorias (id, tipo, agenda_id, entrada_id, snapshot, snapshot_hash, vistoriador_email)`,
  `app_fotos (id, vistoria_id, item_id, storage_path, confirmada)` (bucket `vistorias`, só `confirmada`; o conversor pula
  `snapshot.fotos[].oculta = 1`), `rv_correcoes` (vigente = mais recente aplicada/aceita), `rv_revisoes (situacao,
  codigo_rv, liberada_em, revisor_email, imob_id)`, `portal_agenda (codigo_rv, empresa, imob_id, garantia, m2, locacao_id)`,
  `rv_locacoes.garantia` (quando o agendamento não tem), `portal_imobiliarias (nome)`,
  `portal_membros (email, nome)`, `rv_ajustes.painel_url` (base dos QR), `rv_links` ativos (QR "Visualização externa" = link
  `fotos`; "Contestação" = link `contestacao`, inquilino primeiro) e `rv_personalizacao`. Só gera se liberada ou posterior.

### Edge Function `painel-laudo-dados` (verify_jwt desligado; segredo + usuário) — `{SUPABASE_URL}/functions/v1/painel-laudo-dados`
Só para a função Python (servidor → servidor). Toda chamada leva:
- `x-laudo-segredo`: segredo compartilhado (env `LAUDO_SEGREDO` na Vercel). Conferido pela env `LAUDO_SEGREDO` da
  Edge Function, se existir (tempo constante), ou pelo SHA-256 em `privado.rv_segredos_servico` (rpc
  `rv_segredo_servico_confere(p_nome, p_hash_sha256)`, só service role — `painel_rv.sql` seção 15). Sem → 401; errado → 403.
- e quem pediu: `x-usuario-jwt: <JWT da sessão>` (validado com `auth.getUser`; gestor por `app_eh_gestor`, ou imobiliária
  por `rv_eh_imob` + `rv_minhas_imobs` + leitura de `rv_revisoes` com o JWT dela) **ou** `token` no corpo (link `fotos`/`laudo`
  de `rv_links` válido: 404 inexistente, 410 expirado/cancelado). Sempre revisão `liberada` ou posterior (403).
- `POST {acao:"dados", vistoria_id|token, finalidade:"pdf"|"web"}` → `{vistoria_id, usuario:{email,papel}, linha, revisao
  (+revisor_nome), correcoes, fotos, codigo_rv, imobiliaria:{nome}, nomes, entrada:{snapshot, codigo_rv, fotos_servidor,
  correcoes}|null, agendamento:{garantia, m2} (o snapshot não traz a garantia: do agendamento, senão da locação dele,
  senão — saída/revistoria — do agendamento da vistoria de origem; m2 = metragem quando o app não informou), painel_url, links_tokens:{externo?, contestacao?}, links, personalizacao|null, personalizacao_versao,
  ultimo_pdf (linha de rv_laudos_pdf + url assinada 1 h)|null, urls_fotos:{storage_path: url}, logo_url}` — URLs das fotos
  confirmadas (e das da entrada de origem) e do logo: 10 min (`pdf`) ou 1 h com as miniaturas `.mini.jpg` (`web`).
- `POST {acao:"upload_url", vistoria_id|token, versao}` → `{caminho: "{vistoria_id}/v{n}.pdf", url_assinada, token}` (enviar com
  `PUT url_assinada`, `Content-Type: application/pdf`; upsert).
- `POST {acao:"registrar", vistoria_id|token, versao, caminho, bytes, hash, personalizacao_versao}` → rpc
  `rv_registrar_laudo_pdf` (service; `p_gerado_por` = e-mail de quem pediu, ou `link`) + `rv_laudos_pdf.personalizacao_versao`
  → `{registro:{id, versao, caminho, bytes, gerado_em, personalizacao_versao}, url (1 h), aviso_personalizacao?}`.
- `POST {acao:"baixar", vistoria_id|token, versao?}` → `{registro, url (1 h)}` do último PDF (ou da versão); 404 sem PDF.
- Erros `{erro}`: 400, 401, 403, 404, 410, 500.

### Função `POST /api/laudo_pdf` (Python/Vercel) — `painel/api/laudo_pdf.py`
- Servida pelo portal (projeto Vercel `plataforma-escolar-gestao`, raiz `gestao/`): `https://portal.renovavistoria.com.br/api/laudo_pdf`,
  mesmo domínio do painel (`/painel/`). Cópia sincronizada por `painel/scripts/publicar-api-no-portal.sh`.
- `{vistoria_id}` + `Authorization: Bearer <JWT da sessão>` → `{url, versao, caminho, bytes, gerado_em, reaproveitado, registrado?, aviso?}`
  (URL assinada 1 h, baixa como "Laudo RV-….pdf"). O JWT é repassado à Edge Function (`x-usuario-jwt`), que confere o acesso.
  Mesmo hash (snapshot + correções + revisão + código + links + personalização + garantia/m² do agendamento) do último `rv_laudos_pdf` → devolve o PDF
  existente (`reaproveitado: true`); senão baixa as fotos pelas URLs assinadas, gera, envia pela URL de upload e registra.
- `{vistoria_id, acao:"web"}` (mesmo login) → `{laudo: <JSON da versão web>, pdf: {…}|null}` — tela `/vistorias/:id/laudo`.
- `{token, acao:"web"|"pdf"}` sem login → link `fotos` (ou `laudo`) válido; é a página externa `/l/:token` (laudo web + Baixar PDF).
- Erros `{erro}`: 400 pedido inválido, 401 sem sessão, 403 sem acesso / não liberada, 404 link, 410 link expirado, 500.
- Variáveis de ambiente (só nomes): `SUPABASE_URL` (ou `VITE_SUPABASE_URL`), `LAUDO_SEGREDO` (sensível); opcionais
  `SUPABASE_ANON_KEY` (vai como `apikey`), `LAUDO_DADOS_URL` (padrão `{SUPABASE_URL}/functions/v1/painel-laudo-dados`),
  `PAINEL_URL` (substitui `rv_ajustes.painel_url`) e `CORS_ORIGENS` (só se a função ficar em outro domínio que o painel).
  **Sem `SUPABASE_SERVICE_ROLE_KEY`** na Vercel. No front (build): opcional `VITE_LAUDO_PDF_URL` (padrão `/api/laudo_pdf`).
- Trocar o segredo: novo valor (ex. `python3 -c "import secrets;print(secrets.token_urlsafe(48))"`) na env `LAUDO_SEGREDO`
  da Vercel (sensível) + o SHA-256 dele em `privado.rv_segredos_servico` (ou a mesma env na Edge Function); redeploy da Vercel.
- Gerador = `tools/snapshot_para_laudo.py` + `tools/laudo_pdf.py` / `tools/saida_pdf.py`, copiados para `painel/api/_laudo/` por
  `tools/sync_laudo_vercel.sh` (a Vercel só empacota o que está sob a raiz do projeto); `painel/requirements.txt`;
  `vercel.json` (`maxDuration` 300 s, `includeFiles: api/_laudo/**`) — em `painel/` e no `gestao/vercel.json` do portal.

## Personalização do laudo
Regras completas (o que é editável, o que é fixo e por quê, limites, marcadores, contraste, versões): `docs/WHITE_LABEL.md`.
SQL: `backend/supabase/sql/painel_rv.sql`, seção 14 (só aditivo).
- Tabela `rv_personalizacao (imob_id text pk — portal_imobiliarias.id, vínculo lógico; versao int; nome_exibicao ≤ 60;
  logo_path; cor_primaria; cor_destaque; consideracoes_iniciais jsonb {entrada,saida,constatacao,revistoria};
  consideracoes_finais jsonb; mostrar_sugestao_reparos bool (padrão true); rodape ≤ 140; atualizado_em; atualizado_por)`.
  CHECKs: cor `#RRGGBB` com contraste ≥ 4,5:1 com o branco, tamanhos. RLS: gestor tudo; imobiliária lê a sua.
- Histórico `rv_personalizacao_versoes (imob_id, versao, dados jsonb, salvo_em, salvo_por)` (gestor; imobiliária lê a sua).
- `rv_laudos_pdf.personalizacao_versao int` (nova coluna): versão da personalização usada em cada PDF (0 = padrão Renova).
- Bucket privado `marcas` (PNG/JPEG até 1 MB; caminho `{imob_id}/logo-<aaaammddhhmmss>.png`): gestor lê/grava/altera; imobiliária
  lê a pasta dela. O painel reduz o logo para ≤ 600 px e converte SVG para PNG antes de enviar.
- `rv_personalizacao(p_imob_id text) → jsonb` — vigente MESCLADA com o padrão: `{imob_id, nome_cadastro, versao (0 = nunca
  personalizada), personalizada, nome_exibicao (próprio ou o do cadastro), nome_exibicao_proprio, logo_path, cor_primaria,
  cor_destaque, consideracoes_iniciais{4 tipos}, consideracoes_finais{4 tipos}, mostrar_sugestao_reparos, rodape, atualizado_em,
  atualizado_por, padrao}`. Gestor: qualquer; imobiliária: só a sua (42501 nas outras); service role: qualquer.
- `rv_salvar_personalizacao(p_imob_id text, p_dados jsonb) → jsonb` (só gestor) — substitui a personalização inteira
  (`null`/`""` = padrão; texto por tipo ausente/null = padrão), valida de novo no servidor (tamanhos, `#RRGGBB`, contraste AA,
  tipos, marcadores `{imobiliaria} {prazo_contestacao} {tipo} {endereco} {codigo}`, `logo_path` dentro de `{imob_id}/`) — erros
  em português, código 22023 —, incrementa `versao`, grava o histórico e devolve `rv_personalizacao(p_imob_id)`.
- `rv_personalizacao_padrao() → jsonb` (cores, textos editáveis e legais fixos, limites, marcadores, cores dos tipos),
  `rv_contraste(a, b default '#FFFFFF')` e `rv_luminancia(cor)` (WCAG 2.x, imutáveis).
- Função `/api/laudo_pdf`: recebe da Edge Function `painel-laudo-dados` a `rv_personalizacao` da imobiliária da vistoria e
  a URL assinada do logo de `marcas`;
  a versão da personalização entra no hash → mudou a personalização, o próximo pedido gera `v{n+1}` (os PDFs antigos não
  mudam); grava `rv_laudos_pdf.personalizacao_versao`; resposta ganha `personalizacao_versao`. Na `acao:"web"`, o JSON traz
  `marca {versao, nome_exibicao, cores, rodape, mostrar_sugestao_reparos, logo_url (assinada 1 h)}`, `mostrar_reparos`,
  `contexto` (valores dos marcadores) e `texto_legal_html`. Sem a função no banco ou com erro: laudo no padrão Renova.
- Painel: `painel/src/dados/personalizacao.ts` (mesmas regras do servidor + modo demonstração) e a tela
  `telas/PersonalizacaoLaudo.tsx` (seção da ficha da imobiliária).
- Permissões: `grant execute` das 5 funções a `authenticated, service_role` (na migração). Seguindo a seção 13, falta
  aplicar fora da migração o `revoke … from public, anon` destas funções (todas já recusam anon por dentro).

## Operação
SQL: `backend/supabase/sql/operacao.sql`, `operacao_2.sql` e `visao_geral.sql` (aplicados em 26/10/2026). Definições e pesquisa: `painel/OPERACAO.md`.
Todas `security definer`; as de gestor começam com `rv_exigir_gestor()` (42501 "Sem acesso ao painel Renova.").
Período máx. 92 dias (ranking de imobiliárias/detalhe: 184) → 22023. Horários em `timestamptz`; dia em `America/Sao_Paulo`.

**Base interna** `rv_operacao_base(p_de, p_ate, p_regiao)` (sem `execute` para anon/authenticated): uma linha por agendamento
do período (+ vistorias do app sem agendamento). `previsto` = `rv_inicio_ts(dia, inicio)`; início/fim reais =
`snapshot.vistoria.inicio/fim` ou 1ª chegada/última saída de `portal_checkins` (sem `teste`); `concluida` = app
`finalizadaAguardandoEnvio|enviada` ou check-in de saída; `em_andamento` = app `emAndamento` ou chegada sem saída;
`atrasada` = sem início depois de horário + 30 min (Manhã: 11h30, Tarde: 16h); `dist_m` = chegada → `distancia_conclusao`
→ saída; `fora` = check-in `conferir`, `distancia_conclusao` preenchida ou > 300 m; lat/lng = `portal_agenda.geo_*` →
`rv_imoveis` → snapshot. Status nas listas: `agendada | em_andamento | concluida | atrasada` (hoje) `| sem_registro`
(dia passado sem app nem check-in, ex.: agenda do sistema antigo).

| RPC (gestor) | Retorno |
|---|---|
| `rv_operacao_resumo(p_de date, p_ate date, p_regiao text = null)` | jsonb `{de, ate, regiao, gerado_em, agendadas, em_andamento, concluidas, atrasadas, sem_registro, sem_vistoriador, frustradas, em_revisao (agora), liberadas (liberada_em no período), tempo_medio_min, agendamento_liberacao_h, hoje:{dia, agendadas, em_andamento, concluidas, atrasadas}, por_tipo:[{tipo, qtd, tempo_medio_min}], por_vistoriador:[{email, nome, agendadas, concluidas, em_andamento, atrasadas, sem_registro, tempo_medio_min, atraso_medio_min, com_local, fora, pct_fora, nota, frustradas}]}` |
| `rv_operacao_mapa(p_dia date)` | jsonb `{dia, gerado_em, vistoriadores:[{email, nome, paradas:[{ordem, agenda_id, vistoria_id, codigo_rv, tipo, inicio, previsto, empresa, endereco, bairro, cidade, lat, lng, status, inicio_real, fim_real, chegada_em, saida_em, duracao_min, dist_m, fora, situacao}], ultima:{lat, lng, acc, em, bateria, tipo, status(=fonte)} \| null, rastro:[[lat, lng, em]]}]}` (paradas na ordem do horário; "Sem vistoriador" por último; GPS = check-ins + `rv_posicoes`) |
| `rv_operacao_tempos(p_de, p_ate, p_regiao = null)` | linhas `{agenda_id, vistoria_id, codigo_rv, tipo, dia, vistoriador, vistoriador_email, empresa, endereco, regiao, agendada, inicio, fim, duracao_min, atraso_min, distancia_m, fora, m2, ambientes, fotos, status, situacao, liberada_em}` |
| `rv_visao_geral(p_de date, p_ate date, p_regiao text = null, p_tipo text = null)` | Aba **Visão geral** (`backend/supabase/sql/visao_geral.sql`; telas em `telas/operacao/visao/`, contas em `dados/visao.ts`). jsonb `{de, ate, regiao, tipo, gerado_em, horarios (rv_horarios()), limite_por_horario, linhas:[{agenda_id, vistoria_id, codigo_rv, tipo, dia, slot, previsto, regiao, imob_id, empresa, endereco, bairro, vist_email, vist_nome, inicio, fim, duracao_min, atraso_min, situacao, liberada_em, contestada, atrasada, sem_registro, etapa}], frustradas:[{dia, imob_id, empresa, vistoriador, tipo, regiao}], capacidade:[{dia, regiao, ocupadas, vagas}]}`. Linhas = `rv_operacao_base` (+ `imob_id` da agenda → revisão). `etapa`: `liberada` (situação `liberada\|em_contestacao\|encerrada`) → `em_revisao` → `concluida` → `em_andamento` → `agendada`; `frustrada` vem só da planilha (`portal_vistorias.frustrada`, região via `portal_imobiliarias.regiao`). `atrasada` = atrasada da base ou início > 15 min depois do previsto; `sem_registro` = atrasada em dia passado; `contestada` = tem `rv_contestacoes` enviada. `p_tipo` sem acento/maiúsculo (`ENTRADA`, `SAIDA`…). Capacidade: por dia × região (regiões de `portal_agenda.grupo` dos últimos 180 dias); `ocupadas` = agendamentos do dia na região (todos os tipos), `vagas` = `limite_por_horario × nº de horários` (domingo 0). Período até 92 dias (22023). `execute` só `authenticated, service_role`. |
| `rv_posicoes_agora()` | jsonb `[{email, nome, lat, lng, acc, bateria, velocidade, em, fonte:'app'\|'campo', tipo, agenda_id, idade_min}]` — última posição de cada um nas últimas 12 h |
| `rv_trilha(p_email text, p_dia date)` | jsonb `{email, dia, pontos:[{lat, lng, em, acc, fonte, tipo, bateria}]}` (até 3000, em ordem) |
| `rv_ranking_vistoriadores(p_de, p_ate, p_tipo = null, p_regiao = null, p_imob_id = null)` | jsonb `{de, ate, pesos, min_vistorias, vistoriadores:[{email, nome, vistorias, poucos_dados, score, notas:{qualidade, pontualidade, velocidade, volume}, qualidade:{achados_alta, achados_media, achados_baixa, achados_por_vistoria, correcoes_escrita, correcoes_fato, correcoes_por_vistoria, refazer, refazer_por_vistoria, copiloto_ignorados, copiloto_por_vistoria, contestacoes_procedentes, pct_liberada_nova, fotos_por_item, pct_itens_sem_foto}, tempo:{duracao_media_min, por_tipo, min_por_10m2, min_por_ambiente, min_por_item, pct_pontual, atrasos, atraso_medio_min, conclusao_envio_min, pct_fora}, volume:{concluidas, frustradas}, semanas:[{semana, score}]}]}` |
| `rv_ranking_vistoriador_detalhe(p_email, p_de, p_ate)` | jsonb `{email, nome, semanas:[{semana, metricas}], piores:[{ambiente, item, total, achados_graves, achados, correcoes, refazer}], piores_ambientes:[{ambiente, total}], recentes:[{vistoria_id, codigo_rv, dia, tipo, endereco, duracao_min, fora, dist_m, situacao, achados, correcoes, refazer}]}` |
| `rv_ranking_imobiliarias(p_de, p_ate, p_regiao = null)` | jsonb `{imobiliarias:[{imob_id, nome, cidade, regiao, agendadas, vistorias_app, faturadas, frustradas, pct_frustradas, agendamento_liberacao_h, liberadas, pct_contestadas, pct_procedentes, pct_saidas_reparo}]}` |
| `rv_operacao_quadro()` | jsonb `{gerado_em, limites:{revisao_h, enviando_h}, cartoes:[{etapa:'agendada'\|'no_app'\|'enviando'\|'refazer'\|'em_revisao'\|'contestacao'\|'liberada'\|'encerrada', agenda_id, vistoria_id, codigo_rv, tipo, dia, previsto, endereco, bairro, vistoriador, imobiliaria, desde, horas, fotos, fotos_confirmadas, alerta}]}` |
| `rv_alertas()` | jsonb `[{chave, tipo:'atrasada'\|'sem_gps'\|'fora'\|'fotos'\|'revisao'\|'contestacao'\|'lotado'\|'frustrada', gravidade:'alta'\|'media'\|'baixa', titulo, texto, link (rota do painel), em, visto, visto_em}]` |
| `rv_alerta_visto(p_chave text, p_visto boolean = true)` | `{ok}` (por gestor; `false` reabre) |
| `rv_metas_semana(p_semana date = null)` | jsonb `{semana (segunda), padrao:{vistorias, score_min}, vistoriadores:[{email, nome, meta_vistorias, meta_score, personalizada, feitas, agendadas, score}]}` |
| `rv_salvar_meta(p_email text, p_vistorias int, p_score_min int)` | metas (`p_email` `'padrao'` = meta padrão; os dois null = volta ao padrão) |
| `rv_resumo_diario(p_dia date = null)` | jsonb `{dia, numeros, atrasos, alertas, melhores, atencao, assunto, texto}` |
| `rv_enviar_resumo_diario(p_dia date = null)` | `{ok, enfileirados}` — põe o resumo em `portal_emails` para cada e-mail da tabela `gestores` |

| RPC (app do vistoriador) | |
|---|---|
| `rv_app_checkin(p_agenda_id text, p_tipo 'inicio'\|'fim', p_lat, p_lng, p_acc = null, p_bateria = null)` | Só o vistoriador do agendamento (`lower(vist_email) = e-mail do login`, senão 42501; agendamento inexistente P0002). Grava em `portal_checkins` como `chegada`/`saida` (formato do Renova Campo): `dist_m` ao imóvel (agenda → `rv_imoveis` → `portal_geo_fix`), `status` `ok` / `conferir` (> 300 m + até 200 m de precisão; avisa a equipe) / `sem_endereco`. Um de cada tipo por agendamento: repetido devolve o existente com `duplicado: true`. → `{id, agenda_id, tipo, dist_m, status, em, duplicado}` |
| `rv_app_posicoes(p_pontos jsonb)` | Lote (até 500) `[{lat, lng, acc?, bateria?, velocidade?, em?, agenda_id?, vistoria_id?}]` → `rv_posicoes`. Só vistoriador (membro ativo ou com agenda recente). Ignora inválidas, `em` > 48 h ou no futuro, e duplicadas (±50 s). → `{ok, gravadas, ignoradas}` |
| `rv_app_posicao(p_lat, p_lng, p_acc, p_bateria, p_velocidade, p_agenda_id, p_vistoria_id)` | Uma posição (agora). |

Tabelas novas: `rv_posicoes` (RLS: só gestor lê; escrita só pela RPC), `rv_alertas_vistos` (gestor lê os próprios).
`rv_ajustes` novas chaves: `ranking_pesos`, `ranking_min_vistorias`, `alertas_limites`, `metas_semana`, `resumo_diario`.
Internas sem acesso direto: `rv_operacao_base`, `rv_ranking_calc`, `rv_alertas_calc`, `rv_pontos_gps`,
`rv_resumo_diario_calc`, `rv_resumo_diario_enfileirar`, `rv_ajuste_json`.
`pg_cron`: `renova-operacao-resumo` `0 22 * * *` (19h BRT) → `rv_resumo_diario_enfileirar(hoje)`.
