# Painel Renova (novo) — especificação do MVP

Painel web **separado** do painel atual (projeto Vercel "renova-vistoria", que NÃO deve ser alterado).
Mesmo projeto Supabase (`xzpgufkdhtsyfiljvosi`). Só **acrescentar**: tabelas novas com prefixo `rv_`,
colunas novas com `add column if not exists`, funções novas. Nunca apagar ou renomear nada que exista
(`portal_*` é do painel atual; `app_*` é do app de vistoria).

Decisões do dono:
- Assinatura **própria** (aceite por link, com data, hora, IP, navegador e hash do laudo).
- Contestação: até **4 fotos** por apontamento, **compactadas no navegador** antes de subir (lado maior 1600 px, JPEG 0,8).
- Links externos: validade **máxima de 10 dias** (padrão 10). O administrador pode cancelar e refazer.

## Stack

- `painel/`: Vite + React + TypeScript + react-router + `@supabase/supabase-js` (sem framework de UI pesado; CSS próprio).
- Identidade visual Renova: marinho `#0B1650`, laranja `#F26B1D`, azul `#255EC9`, fundo `#F4F5F9`, fonte Poppins (títulos) + Source Sans 3 (texto).
- Deploy: projeto Vercel novo **`renova-painel`** (SPA estática, rewrite de tudo para `index.html`).
- Variáveis de build: `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` (a chave pública do app, a mesma de `app/lib/dados/sessao.dart`).

## Acesso

- **Interno (com login)**: Supabase Auth e-mail + senha. Entra quem `public.app_eh_gestor()` = true
  (e-mail `@renovavistoria.com.br` ou cadastrado em `public.gestores`). Demais usuários: tela "sem acesso".
- **Externo (sem login)**: páginas `/l/:token` atendidas pela Edge Function `painel-publico`.

## Banco (novo)

Todas com RLS ligada. Política: gestor (`app_eh_gestor()`) lê e escreve tudo; `anon` não tem acesso
(o acesso externo passa só pela Edge Function com service role).

- `rv_imoveis`: id uuid pk, chave_endereco text unique (normalizada: sem acento, minúscula, CEP+número+complemento,
  ou logradouro+número+complemento+cidade quando sem CEP), cep, logradouro, numero, complemento, bairro, cidade, uf,
  tipo (casa/apartamento/sobrado/comercial/terreno/outro), m2 numeric, mobilia text check in ('sem','semi','mobiliado'),
  planejados bool, imob_id text (= portal_imobiliarias.id), codigo_imobiliaria, lat, lng, obs, criado_em, atualizado_em.
  Função `rv_chave_endereco(cep, logradouro, numero, complemento, cidade) returns text` (immutable).
- `rv_pessoas`: id, nome, documento (CPF/CNPJ só dígitos), email, whats, criado_em.
- `rv_locacoes`: id, imovel_id → rv_imoveis, imob_id, inquilino_id → rv_pessoas, locador_id → rv_pessoas,
  inicio date, fim date, contrato text, ativo bool, criado_em.
- `portal_agenda` (existente) — **só acrescentar colunas**: imovel_id uuid, mobilia text, planejados bool,
  chaves_local text (imobiliaria/portaria/inquilino/cofre/outro), chaves_contato text, locacao_id uuid.
  O painel novo cria agendamentos inserindo em `portal_agenda` (o app já lê de lá pela função `agenda-app`).
  Ao criar, preencher também as colunas antigas usadas pelo painel atual e pelo app
  (id text, dia, inicio, tipo, empresa, imovel = endereço em texto, bairro, cidade, m2, mobiliado, vist_email, vist_nome, obs).
- `rv_revisoes`: vistoria_id uuid pk (= app_vistorias.id), imovel_id, situacao text check in
  ('em_revisao','liberada','em_contestacao','encerrada') default 'em_revisao', revisor_email, liberada_em, obs, atualizado_em.
- `rv_correcoes`: id, vistoria_id, item_id text, ambiente text, item text, texto_original, texto_corrigido, por, em.
  (O snapshot do app NÃO é alterado; o painel mostra o texto corrigido por cima.)
- `rv_refazer`: id, vistoria_id, ambiente_id text, item_id text (null = ambiente inteiro), motivo, situacao ('pendente','feito','cancelado'), por, em.
- `rv_links`: id uuid, token text unique (32+ caracteres aleatórios, url-safe), tipo text check in
  ('fotos','contestacao','assinatura'), papel text check in ('inquilino','locador','imobiliaria','outro'),
  vistoria_id uuid, pessoa_id uuid null, expira_em timestamptz **check (expira_em <= criado_em + interval '10 days')**,
  cancelado_em, criado_por, criado_em default now(), acessos int default 0, ultimo_acesso.
- `rv_link_acessos`: id bigserial, link_id, em, ip, agente.
- `rv_contestacoes`: id, link_id, vistoria_id, papel, nome, enviada_em, situacao ('aberta','respondida','encerrada').
- `rv_apontamentos`: id, contestacao_id, ambiente_id, ambiente, item_id, item, texto,
  fotos text[] **check (coalesce(array_length(fotos,1),0) <= 4)**, resposta, resposta_situacao
  ('mantido','corrigido','revistoria'), respondido_por, respondido_em.
- `rv_assinaturas`: id, link_id, vistoria_id, pessoa_id, nome, documento, papel, aceite_em, ip, agente, hash_snapshot.
- Storage: bucket privado **`contestacoes`** (image/jpeg, até 2 MB por arquivo). Caminho `{contestacao_id}/{uuid}.jpg`.

## Edge Function `painel-publico` (verify_jwt = false; usa service role internamente)

Todas as rotas recebem o token; validam: existe, não cancelado, `now() < expira_em`. Registram acesso (ip, agente).
Erros em JSON `{erro: "mensagem em pt-BR"}` (404 link inexistente, 410 expirado/cancelado, 400 dados inválidos).

- `GET  ?token=…` → `{link:{tipo,papel,expira_em}, imobiliaria:{nome}, vistoria:{id,tipo,endereco,data,vistoriador},
  ambientes:[{id,numero,nome,itens:[{id,numero,nome,texto,fotos:[{url,legenda}]}]}],
  contestacao?:{id,situacao,apontamentos:[…]}, assinatura?:{aceite_em,nome}}`.
  Montado a partir de `app_vistorias.snapshot` (ver `app/lib/dados/snapshot_vistoria.dart` para o formato),
  aplicando `rv_correcoes`. Fotos: URLs assinadas do bucket `vistorias` válidas por 1 h (`storage_path` em `app_fotos`).
- `POST {acao:"preparar_fotos", token, quantidade}` (só tipo contestacao) → `{contestacao_id, uploads:[{caminho, url_assinada_upload}]}` (máx. 4 por apontamento).
- `POST {acao:"contestar", token, nome, apontamentos:[{ambiente_id, item_id, texto, fotos:[caminhos]}]}` → cria/atualiza a contestação, situação 'aberta'; marca `rv_revisoes.situacao='em_contestacao'`.
- `POST {acao:"assinar", token, nome, documento}` (só tipo assinatura) → grava `rv_assinaturas` com hash sha256 do snapshot.

## Telas (painel/)

Internas (menu lateral; no celular vira menu de baixo):
1. **Agenda master** — semana/dia por vistoriador (a partir de `portal_agenda`), filtros (vistoriador, imobiliária, tipo), botão "Novo agendamento".
2. **Novo/editar agendamento** — escolhe ou cria imóvel (busca no cadastro único por endereço/CEP; ViaCEP opcional), tipo, data/hora, vistoriador (`portal_membros` ativos), imobiliária (`portal_imobiliarias`), m², mobília (sem/semi/mobiliado), planejados, chaves (local + contato), inquilino/locador (rv_pessoas), obs.
3. **Imóveis** — lista com busca; ficha do imóvel com dados, locações e **linha do tempo** (agendamentos + vistorias do app ligadas pelo imovel_id ou pelo endereço).
4. **Vistorias** — lista de `app_vistorias` (tipo, endereço, vistoriador, data, fotos confirmadas/total, situação da revisão), filtros.
5. **Revisão da vistoria** — ambientes → itens com texto e fotos (URLs assinadas do bucket `vistorias`), visualizador de fotos em tela cheia; ações por item: **Corrigir texto** (grava rv_correcoes), **Pedir para refazer** (rv_refazer); ações da vistoria: **Liberar**, **Gerar link** (fotos / contestação inquilino / contestação locador / assinatura, validade 1–10 dias), lista de links com **Cancelar** e **Refazer** (cancela e cria outro), contagem de acessos.
6. **Contestações** — lista; abre e mostra apontamentos com fotos; responder cada um (mantido/corrigido/revistoria).
7. **Pessoas** — inquilinos e locadores (CRUD simples). **Imobiliárias** — leitura de `portal_imobiliarias` (nome, cidade).

Externas (sem login, leves para celular):
- `/l/:token` → conforme o tipo: **Fotos** (ambiente → item → fotos, igual à vistoria), **Contestação** (mesma navegação +
  "Contestar este item": texto + até 4 fotos compactadas + enviar tudo; mostra prazo restante), **Assinatura**
  (resumo da vistoria + nome + CPF + "Li e concordo" → assina). Página de link expirado/cancelado com mensagem clara.

## Fora do MVP (próximas fases)
- O app de vistoria ler `rv_refazer` e mostrar como pendência; mandar `imovel_id` no snapshot.
- PDF do laudo pelo painel; logo e cores da imobiliária; acesso da imobiliária; API pública e avisos (webhooks).

## Requisitos adicionais (decisões do dono, valem sobre o que estiver acima)

Atenção: já existem no banco tabelas `rv_docs`, `rv_membros`, `rv_convites`, `rv_config` e funções `rv_entrar`,
`rv_convidar`, `rv_membro`, `rv_gestor`, `rv_master_email`, `rv_pode_escrever`, `rv_set_membro`, `rv_docs_fill`,
`rv_novo_codigo`, `rv_cancelar_convite` que são de OUTRO sistema. Não tocar nelas e não reutilizar esses nomes.

### A. IA embarcada na revisão (padrão Renova, olhando as fotos)
- Edge Function `painel-ia` (verify_jwt true; só gestor). Usa o mesmo caminho de chamada, segredo e regras do padrão
  Renova de `backend/supabase/functions/descrever-item/index.ts` (sem mudar o comportamento dela; a chave da IA nunca sai do servidor).
- `POST {acao:"revisar_item", vistoria_id, item_id}`: lê o item do snapshot (com rv_correcoes aplicadas), baixa até 6 fotos
  do item do bucket `vistorias` com service role e pede: texto corrigido no padrão Renova (escrita × fato separados) e
  `achados` [{tipo: foto_sem_texto|texto_sem_foto|divergencia|faltou_descrever|estado|quantidade|padrao|mudanca_nao_descrita|reparo_ausente,
  gravidade: alta|media|baixa, descricao, evidencia}]. Em SAÍDA/REVISTORIA compara com o item da ENTRADA (texto e fotos da
  vistoria de entrada via `app_vistorias.entrada_id`): diferença nas fotos não descrita = `mudanca_nao_descrita` (alta); apontamento sem reparo = `reparo_ausente`.
- `POST {acao:"revisar_geral", vistoria_id}`: checagens por REGRA em código (itens/ambientes faltando; na saída todo item da
  entrada precisa existir e estar verificado; item sem texto; item sem foto; fotos em X; medidores; chaves saída × entrada)
  + uma passada da IA no texto inteiro (contradições, termos fora do padrão).
- Persistência: `rv_ia_achados` (id, vistoria_id, ambiente_id, item_id, origem 'ia'|'regra', tipo, gravidade, descricao,
  evidencia jsonb, situacao 'aberto'|'resolvido'|'ignorado', justificativa, resolvido_por, resolvido_em, criado_em) e
  `rv_ia_execucoes` (id, vistoria_id, item_id null=geral, iniciado_em, concluido_em, erro, modelo).
  `rv_correcoes` ganha origem ('manual'|'ia'), situacao ('aplicada'|'sugerida'|'rejeitada'), tipo ('escrita'|'fato').
  Escrita da IA entra 'aplicada' (com Desfazer); fato entra 'sugerida' (revisor aceita/rejeita).
- Um item por chamada (limite de tempo da função); o painel orquestra com 3 em paralelo, barra de progresso, retoma de onde parou.

### B. Liberação
- Toda vistoria concluída no app entra sozinha em `rv_revisoes` como 'em_revisao' (gatilho novo `rv_*` em `app_vistorias`; backfill das já concluídas).
- `rv_liberar(vistoria_id)` (gestor) recusa enquanto houver: achado alta/média 'aberto', item sem execução da IA concluída,
  correção 'sugerida' pendente, `rv_refazer` pendente. 'ignorado' exige justificativa.
- **Liberação automática pela IA**: quando a revisão da IA termina (todas as execuções concluídas) e não sobra nenhum desses
  bloqueios, a vistoria é liberada automaticamente (revisor_email = 'IA', liberada_em = now()) e aparece como "Liberada pela IA".
  Configuração `rv_ajustes` (chave/valor) com `liberacao_automatica` = true por padrão; gestor pode desligar.
- Impressão/PDF e todos os links externos (fotos, contestação, assinatura) só com situação 'liberada' ou posterior —
  validado no banco (`rv_criar_link`) e na `painel-publico`, não só na tela.
- Laudo para imprimir: página `/vistorias/:id/laudo` no padrão Renova com "Imprimir / Salvar PDF" (window.print), só se liberada.

### C. Multiempresa
- Usuários de imobiliária = `portal_imob_acessos` (user_id → imob_id). Helpers `rv_minhas_imobs()` (setof text) e `rv_eh_imob()`.
- Imobiliária só LÊ os dados dela: imóveis, locações, pessoas ligadas, agendamentos dela, vistorias **liberadas** (conteúdo,
  fotos com URL assinada, laudo, situação de links/contestações). Nenhum insert/update/delete.
- A ÚNICA coisa que a imobiliária cria é agendamento: RPC security definer `rv_imob_agendar(p_imob_id, p_dados jsonb)`
  (confere `p_imob_id` em `rv_minhas_imobs()`, faz o cadastro único do imóvel e insere em `portal_agenda` com empresa = nome da imobiliária, sem vistoriador).
- `rv_revisoes.imob_id` preenchido a partir do agendamento/imóvel.
- Cada imobiliária com seu acesso: RPCs gestor `rv_criar_acesso_imob(p_imob_id, p_email, p_nome, p_senha)` (cria usuário
  como `app_definir_acesso` faz, ou troca a senha; liga em `portal_imob_acessos`), `rv_listar_acessos_imob(p_imob_id)`,
  `rv_remover_acesso_imob(p_user_id, p_imob_id)` (apaga só a linha de vínculo). Senha mínima 8.
- Tela de login única; depois do login: gestor → painel completo; imobiliária → painel reduzido (Agenda dela + Novo agendamento,
  Imóveis, Vistorias liberadas com laudo); nenhum dos dois → "sem acesso". Nome da imobiliária no topo; seletor se tiver mais de uma.

### A2. Reaproveitar o copiloto do app (saída/revistoria)
- O app (APK novo) manda em `app_vistorias.snapshot.itens[].copiloto` um JSON (string, pode ser null) com
  `{versao:1, em, resultado, texto_saida, situacao, fotos_saida:[ids], fotos_entrada:[ids], texto_sugerido,
  pendencias:[{descricao,reparo,classificacao,certeza,regra,decisao}], revisao_final?}` (ver `app/lib/dados/registro_copiloto.dart`).
- `painel-ia revisar_item` em SAÍDA/REVISTORIA: se o copiloto existe e ainda vale (texto atual = `texto_saida` e as fotos
  atuais do item = `fotos_saida`, como conjunto) e nenhuma pendência alta/média foi **ignorada** → não refaz a comparação
  com fotos (execução com `modelo = 'reaproveitado_app'`); roda só a correção de escrita (barata, sem fotos).
- Pendência alta/média ignorada (ou `revisao_final` com 'apontada' que o texto não cobre) → achado
  `mudanca_nao_descrita` ("Copiloto no app apontou e o vistoriador ignorou: …"; alta se certeza alta, senão média) e a
  comparação completa roda mesmo assim. Sem copiloto ou desatualizado → comparação completa. `revisar_geral` roda sempre.

### D. Agendamento: horários, períodos e capacidade
- **Acompanhada** (saída sempre, ou marcada `acompanhada`): horários fixos 09:00, 10:30, 12:00, 13:00, 14:30, 16:00;
  `portal_agenda.inicio = "AAAA-MM-DDTHH:MM"` (formato que o painel atual e o app já usam).
- **Não acompanhada** (chaves normalmente na imobiliária): período **Manhã** (9:00–11:30) ou **Tarde** (13:00–16:00);
  `inicio = "Manhã"` ou `"Tarde"` (texto puro — o app mostra como está, `horarioDe()` em `agenda_remota.dart`).
  Coluna nova `portal_agenda.acompanhada boolean`.
- **Capacidade**: no máximo `rv_ajustes.limite_por_horario` (padrão 5) agendamentos por horário, por dia e **região**,
  somando todas as imobiliárias e os dois painéis. Região = `portal_agenda.grupo` (a que o painel atual usa:
  PIRACICABA, SOROCABA, LIMEIRAPAULINIA, CERQUILHO E TIETÊ), derivada de `portal_imobiliarias.regiao` nos agendamentos novos.
  Períodos: `limite_por_periodo` (null = sem limite). Conferido em toda inclusão do painel novo e no gatilho
  `rv_portal_agenda_antes`, que só age em linhas `origem_painel = 'rv'` (o painel atual nunca é bloqueado).
  Trava `pg_advisory_xact_lock` por (dia, região, horário). Mensagem: "Horário 10:30 de 12/11 já tem 5 vistorias na região X. Escolha outro horário."
- `rv_vagas(p_dia, p_regiao)` mostra ocupação dos 6 horários + Manhã/Tarde.
- **Rescisão** (módulo do portal atual): `rv_agendar_da_rescisao` cria a saída (acompanhada), faz o cadastro único do imóvel,
  das pessoas e da locação, e devolve para a rescisão só `agenda_id` e `vistoria_em`, com evento no formato do painel atual.

### E. Código de acompanhamento e retorno ao portal
- Todo agendamento do painel novo (gestor, imobiliária, rescisão) recebe `portal_agenda.codigo_rv` único "RV-AAAA-NNNNN"
  (sequência `rv_codigo_seq`; ano do dia). Vai para `rv_revisoes.codigo_rv`, todas as listas, `painel-publico`, laudo e `agenda-app` (campo `codigo`).
- Entrada: o vistoriador vê o agendamento no app pela `agenda-app` (filtra `vist_email`); sem vistoriador, o gestor atribui
  com `rv_atribuir_vistoriador`.
- Saída: ao liberar (manual ou IA), se o agendamento veio de uma rescisão, atualiza só `portal_rescisoes.laudo_liberado_em` e
  `laudo_url` (= `rv_ajustes.painel_url` + `/vistorias/{id}/laudo`) e grava evento "Laudo de saída liberado · RV-…".
- O painel novo é servido em **https://portal.renovavistoria.com.br/painel** (links externos `/painel/l/:token`,
  laudo `/painel/vistorias/:id/laudo`); `rv_ajustes.painel_url` guarda essa base.

### F. App do vistoriador e PDF
- App: `rv_app_situacoes`, `rv_app_refazer`, `rv_app_refazer_feito` (ver BACKEND.md). Zerando os pedidos para refazer,
  a revisão volta para 'em_revisao' e a IA revisa de novo os itens refeitos.
- PDF: bucket privado `laudos` (PDF até 60 MB), tabela `rv_laudos_pdf` e `rv_registrar_laudo_pdf` (só servidor). O PDF é
  gerado fora (função Python na Vercel, com service role). Link externo do laudo web = link tipo `fotos`
  (mostra todos os ambientes, itens, textos e fotos), porque a checagem de `rv_links.tipo` não pode ser alterada sem DROP.
- Usuário de imobiliária: **uma imobiliária por usuário** (chave de `portal_imob_acessos` é `user_id`); sem seletor.

### G. Personalização do laudo (white-label) e cores dos tipos
Regras: `docs/WHITE_LABEL.md`. Banco: BACKEND.md "Personalização do laudo".
- Base fixa = laudo Renova atual. Por imobiliária (só o gestor Renova edita; a imobiliária só vê): logo (cabeçalho e cartão),
  nome de exibição, cor principal e de destaque (contraste AA ≥ 4,5:1 com branco — validado na tela, no banco e no gerador),
  considerações iniciais e finais por tipo (texto com marcadores; padrão = textos Renova), mostrar/ocultar a SUGESTÃO DE
  REPAROS (entrada/constatação; PDF e web; padrão: mostrar) e linha de contato no rodapé.
- Sempre fixos: estrutura e ordem do laudo, parágrafos legais (prazo de contestação e Lei 8.245/91, acrescentados depois do
  texto da imobiliária), cores dos tipos e semânticas, numeração das fotos, QR codes, glossário, "Cuide como se fosse seu" e a
  atribuição discreta "Vistoria realizada por Renova" (cabeçalho com logo e rodapé).
- Cores FIXAS dos tipos em todo lugar (título, selo, filete do cartão, número dos ambientes, legenda das fotos; PDF e web):
  ENTRADA #137A45, SAÍDA #B42318, CONSTATAÇÃO #255EC9, REVISTORIA #F26B1D.
- Cartão do laudo: 1ª faixa IMOBILIÁRIA (logo + nome, maior que os demais campos) com o código do laudo; o imóvel logo abaixo.
- Versões: cada gravação cria uma versão; cada PDF registra a versão usada; mudar a personalização só gera PDF novo quando o
  laudo é pedido de novo.
