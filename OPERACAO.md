# Operação — controle geral do campo (painel Renova)

Tela do gestor em **/painel/operacao** (primeiro item do menu). Código: `painel/src/telas/operacao/`
(dados em `painel/src/dados/operacao.ts` + `operacaoDemo.ts`). Backend: `backend/supabase/sql/operacao.sql` e
`operacao_2.sql` (contrato em `painel/BACKEND.md` › "Operação"). Demonstração: `/painel/operacao?demo=1`.

---

## 1. O que o portal atual já faz (pesquisa)

Arquivos lidos: `plataforma-escolar/gestao/app.js` (≈950 KB), `gestao/campo.html` ("Renova Campo") e a Edge Function
`campo` (só existe no Supabase, v4 — lida pelo MCP).

### 1.1 Check-in por GPS (`portal_checkins`)
| Onde | O quê |
|---|---|
| `campo.html` `api()` l.74, `gps()` l.75, `bateria()` l.76 (`navigator.getBattery`) | Página do celular do vistoriador por link com token (`portal_membros.extras.token_campo`), sem senha. |
| `campo.html` `tela()` l.102, `estado()` l.101 | Agenda de hoje/amanhã; botões **📍 Cheguei** / **✓ Terminei** (um de cada por agendamento). |
| `campo.html` `marcar()` l.126, `pedirMotivo()` l.135 | Envia `{acao:'marcar', agenda_id, tipo:'chegada'|'saida', lat, lng, acc, bateria}`. Longe do imóvel → pede motivo ("endereço errado", "GPS impreciso", "a caminho"). |
| `campo.html` `enviarPos()` l.148, `ligarAoVivo()` l.154 | "Localização ao vivo" opcional (switch): `watchPosition`, no máx. 1 envio/min (ou 2 min se andou < 150 m), `{acao:'posicao', lat, lng, acc, bateria}`. Só com o app aberto. Termo LGPD no cadastro. |
| `app.js` `tMeuDia()` l.968, `mdMarcar()` l.999, `mdMotivo()` l.1008, `mdEnviar()` l.1019, `mdMapa()` l.1027, `campoApi()` l.964 | O mesmo "Meu dia" dentro do portal para o vistoriador logado (Leaflet com os imóveis do dia e "Você"). |
| Edge Function `campo` | `marcar`: geocodifica o imóvel (`geo_lat/geo_lng` da agenda → `portal_geo_fix` → Nominatim, 1 req/s, `geo_tentado`), calcula `dist_m` (haversine). **`LIMITE_M = 300`** (+ até 200 m da precisão) → `status` `ok` / `conferir` / `sem_endereco`; `conferir` notifica a equipe (`portal_notificar`, tab `localizacao`). `posicao`: 1 a cada 50 s. `aprovar` (equipe): `status='aprovado'`, `aprovado_por/em`; motivo "endereço errado" com precisão ≤ 100 m grava a posição certa em **`portal_geo_fix`** (chave = endereço normalizado) e corrige a agenda. `geo`: geocodifica até 4 imóveis do dia. `link`: gera/reenvia o token do celular. |

Formato de `portal_checkins`: `membro_email, agenda_id, tipo ('chegada'|'saida'|'posicao'), lat, lng, acc, dist_m,
status ('ok'|'conferir'|'sem_endereco'|'aprovado'), motivo, obs, bateria, teste, em, aprovado_por, aprovado_em`.
Em produção hoje: 18 linhas (5 chegadas, 5 saídas, 8 posições; todas `sem_endereco`/`ok`).

### 1.2 Localização dos vistoriadores (gestor)
`app.js` `carregarCheckins()` l.1174 (check-ins + agenda do dia), `carregarLeaflet()` l.1180 (Leaflet 1.9.4 do cdnjs),
`locResumo()` l.1187 (por vistoriador: itens do dia com chegada/saída, **atrasada = sem chegada 20 min depois do horário**,
"a conferir", última posição), `tLocalizacao()` l.1205 (KPIs: na agenda / comprovadas / a conferir / atrasadas; cartões
por vistoriador com horários, distância, bateria, WhatsApp, link do celular, aprovar), `desenharMapa()` l.1225 (imóveis em
cinza, caminho do dia tracejado, última posição colorida ok/warn/bad), `ligarLocalizacao()` l.1241, `dlgLinkCampo()` l.1251.

### 1.3 Rotas, mapa e agenda
- `agRua()` l.943 / `agPerto()` l.944: agrupa a agenda por proximidade (GPS ≤ 1,5 km, mesma rua ou bairro).
- `roteiros()` l.1265, `msgRoteiro()` l.1271, `cardRoteiros()` l.1288: roteiro do dia por vistoriador (ordem por horário e
  bairro) para mandar no WhatsApp; `rotaAg()` l.1287 = **Google Maps `/maps/dir/` com até 10 endereços**; `mapaAg()` l.1263.
- `geo_lat/geo_lng` em `portal_agenda` (preenchidos pela Edge `campo`; o painel novo também grava do `rv_imoveis`).
- `agenda-push` (Edge Function): sincroniza a agenda com a planilha AGENDA SEMANAL; chamada em `app.js` l.4946, 4960,
  5609, 5615, 5623, 5638 depois de salvar/editar agenda e rescisão. `recarregarAgenda()` l.1300 / `vigiarAgenda()` l.1307
  (a cada 10 s na aba Agenda).

### 1.4 Painéis, desempenho e repasse
- `tPainel()` l.473: Painel da operação (vistorias realizadas, faturado, a receber, repasse, por região/imobiliária, alertas
  de fechamento). Base: `portal_vistorias` (planilhas das imobiliárias, `mes`, `vist` = nome em texto, `frustrada`, `nota_imob`).
- `porVistoriador()` l.328, `listaVistoriadores()` l.1764, `tVistoriadores()` l.1775, `perfilVist()` l.1793: **Desempenho**
  (quem faz mais, faturou/repasse/lucro, erros do Comparativo, ocorrências, nota das imobiliárias, prazo do laudo, cursos).
- `tRankVist()` l.3470 + `carregarRanking()` l.3469 (`rpc portal_ranking`): ranking da equipe para o vistoriador.
- `repasse()` l.133 / `somaRep()` l.309 / `tRepasses()` l.1623 / `tDemo()` l.1640: repasse por vistoriador (tabela por
  tipo/região/móveis) e demonstrativo mensal.
- `tHoje()` l.1153: lista de tarefas do gestor.

### 1.5 O que o app grava (Flutter)
- `app_vistorias.snapshot.vistoria`: `inicio` (1ª abertura, `banco.iniciar`), `fim` (conclusão), `latitude/longitude`
  **do imóvel** (não do celular), `raio_m` (300), `excecao_local`, `distancia_conclusao` (**só quando concluiu fora do raio**),
  `metragem`, `agenda_id`, `codigo_rv`; `snapshot.itens[].copiloto` (JSON do copiloto, decisões `aplicada/ignorada/apontada`
  com `certeza`), `snapshot.fotos[]` (`item_id`). `status`: `agendada → emAndamento → finalizadaAguardandoEnvio → enviada`.
- GPS na conclusão: `app/lib/dados/localizacao.dart` `posicaoAtual()` + `app/lib/dominio/geofence.dart` `verificarLocal()`
  (haversine, raio 300 m, desconta até 100 m da precisão). **Antes desta entrega o GPS do celular não era guardado** — só a
  distância quando fora do raio.

### 1.6 O que a Operação reaproveita
| Do portal | Na Operação |
|---|---|
| `portal_checkins` (formato, status `ok/conferir/sem_endereco/aprovado`, `dist_m`, bateria, `teste` excluído) | Base de início/fim reais, distância do endereço, última posição e trilha. O app agora grava **no mesmo formato** (`rv_app_checkin`). |
| Regra 300 m + precisão (`LIMITE_M`) e haversine | `rv_app_checkin` e "fora do endereço". |
| `portal_geo_fix` + `geo_lat/geo_lng` | Coordenada do imóvel: agenda → `rv_imoveis.lat/lng` → `portal_geo_fix`. |
| "Atrasada" do `locResumo` (sem chegada após o horário) | Alerta/estado "atrasada" (+30 min; manhã/tarde = fim do período). |
| Rota Google Maps de `rotaAg` | Botão "Abrir rota no Google Maps" (API `dir/?api=1` com origem, destino e até 9 paradas, por coordenada quando houver). |
| Leaflet + OpenStreetMap do `desenharMapa` | Mapa do dia (npm `leaflet@1.9.4`, sem CDN), com fundo liso se as ruas não carregarem. |
| `portal_vistorias.frustrada` e `nota_imob` | Frustradas e nota por vistoriador/imobiliária. |
| Fila `portal_emails` (`portal_emails_pegar/feito`) | Resumo diário por e-mail para os gestores. |

Não reaproveitado (de propósito): valores/repasse (ficam no portal, módulo financeiro), aprovação de check-in "a conferir"
(continua na tela Localização do portal / Edge `campo`), link do celular por token.

---

## 2. A tela

Abas (`?aba=`): **Ao vivo** · **Quadro** · **Tempos** · **Ranking** · **Metas** · **Alertas**, mais **Relatório**
(`/painel/operacao/relatorio?de&ate&regiao`, página limpa para imprimir/salvar PDF). Tudo atualiza a cada 60 s (só com a
aba do navegador visível) e no botão Atualizar. Sino no topo = alertas abertos (ponto vermelho se algum é grave).

- **Ao vivo**: números de hoje (agendadas, em andamento, concluídas, atrasadas, com GPS < 10 min, alertas); "Precisa de
  atenção" (4 alertas); **mapa do dia** — paradas numeradas na ordem da agenda com a cor do vistoriador (vazada = agendada,
  cheia = feita/em andamento, vermelha = atrasada), rota planejada tracejada, **GPS agora** (anel verde < 10 min, âmbar < 60
  min, cinza mais antigo; pulsa quando recente), clique no ponto ou "Caminho do dia" desenha a trilha real (posições do app +
  check-ins); lista lateral com progresso, situação, GPS, bateria e "Abrir rota no Google Maps"; **linha do tempo** por
  vistoriador (contorno = janela agendada; barra = início/fim reais; +min = atraso para começar; linha laranja = agora).
- **Quadro**: kanban Agendada → No app → Concluída·enviando → Em revisão → Refazer → Contestação → Liberada → Encerrada,
  com tempo na etapa (vermelho acima do limite), busca, "só em vermelho" e CSV. Cartão abre a vistoria/agendamento.
- **Tempos**: números do período (agendadas, concluídas, em revisão, liberadas, tempo médio, agendado→liberação,
  frustradas), por vistoriador (qtd, tempo médio, atraso médio, % fora, nota) + tempo médio por tipo, e a tabela de tempos
  por vistoria (código RV, tipo, vistoriador, agendada, início, fim, duração, distância, m², ambientes, fotos, situação) com
  filtros e CSV (`;`, vírgula decimal, BOM — abre certo no Excel).
- **Ranking**: ranking de qualidade (seção 3) com medalhas, colunas ordenáveis, minigráfico do score por semana, dicas em
  cada coluna, CSV e detalhe do vistoriador; ranking das imobiliárias com CSV.
- **Metas**: meta semanal de vistorias e score mínimo por vistoriador (padrão + metas próprias), barras de progresso,
  CSV; **resumo diário** (prévia + "Enviar resumo agora").
- **Alertas**: lista com "Visto" (por gestor) / "Reabrir", regras explicadas, CSV.

Período (De/Até/Região + atalhos Semana/30/90 dias) vale para Tempos e Ranking (Ranking abre em 30 dias). Mapa por dia
(setas e calendário). Celular: KPIs em 2 colunas, mapa 360 px, lista abaixo do mapa, tabelas viram cartões, quadro rola
de lado com encaixe por coluna.

**Mapa sem internet**: o fundo do mapa é um quadriculado liso; se as ruas do OpenStreetMap não carregarem (2 erros de
tile), aparece o aviso "Mapa de ruas indisponível agora… Os pontos continuam certos" e marcadores, rotas e trilhas seguem
desenhados. Atribuição "© OpenStreetMap" sempre visível.

**Paradas sem coordenada**: a maioria dos agendamentos antigos não tem `geo_lat/geo_lng` (só são geocodificados quando o
vistoriador usa o Renova Campo). Elas aparecem na linha do tempo e na lista, entram na rota do Google pelo endereço em
texto, e a tela avisa quantas faltam.
Desde 26/10/2026 a Edge Function `geocodificar` preenche essas coordenadas sozinha (a cada 10 min) e o botão
**"Localizar endereços sem coordenada (N)"** no cabeçalho do mapa roda um lote na hora — ver seção 6.

---

## 3. Ranking de qualidade — definições

Por vistoriador e período (filtros: tipo, imobiliária, região). Considera só **vistorias concluídas no app** no período
(`rv_operacao_base`, `concluida`). Fonte única: `rv_ranking_calc` (SQL) — a demonstração repete a mesma conta.

### Qualidade (peso 50)
| Métrica | Definição | Melhor |
|---|---|---|
| Achados por vistoria | `rv_ia_achados` não substituídos, origem `ia`/`regra`, ponderados **alta 3, média 2, baixa 1**, ÷ vistorias | menor |
| Correções por vistoria | `rv_correcoes` origem `ia`, situação `aplicada`/`aceita` (escrita + fato), ÷ vistorias | menor |
| Refazer por vistoria | `rv_refazer` (não cancelados) ÷ vistorias | menor |
| Copiloto ignorado por vistoria | `snapshot.itens[].copiloto.pendencias[]` com `decisao='ignorada'` e `certeza` alta/média | menor |
| Contestações procedentes por vistoria | `rv_apontamentos` (não substituídos) com `resposta_situacao` `corrigido`/`revistoria` | menor |
| % liberadas pela Nova de primeira | liberadas com `revisor_email='IA'`, sem `rv_refazer` e sem correção manual ÷ liberadas | maior |
| % itens sem foto | itens do snapshot sem nenhuma foto com o `item_id` ÷ itens (também mostra fotos por item) | menor |

### Pontualidade (peso 20)
| Métrica | Definição | Melhor |
|---|---|---|
| % pontual | início real − horário agendado ≤ 15 min (Manhã: até 11h30; Tarde: até 16h) | maior |
| % fora do endereço | concluída com check-in `conferir`, `distancia_conclusao` do app, ou distância > 300 m | menor |
Também mostrados: nº de atrasos (> 15 min) e atraso médio.

### Velocidade (peso 15)
| Métrica | Definição | Melhor |
|---|---|---|
| Min por ambiente | duração ÷ nº de ambientes do snapshot | menor |
| Min por 10 m² | duração × 10 ÷ m² (agenda → snapshot → cadastro) | menor |
| Conclusão → envio | última `app_fotos.confirmada_em` − fim da vistoria | menor |
Também mostrados: duração média, por tipo, min por item.

### Volume (peso 15)
Vistorias concluídas no período (maior é melhor). Frustradas (`portal_vistorias.frustrada`, pelo nome) aparecem, sem peso.

### Nota e score
- Cada métrica vira uma nota 0–100 **contra a mediana da equipe** no período (só quem tem o mínimo de vistorias entra na
  mediana): "menor é melhor" = `50 × (2 − valor/mediana)`; "maior é melhor" = `50 × valor/mediana`; limitadas a 0–100.
  **50 = igual à mediana**. Mediana 0: valor 0 → 100, senão cai a partir de 50.
- Nota do grupo = média das métricas disponíveis. Score = média ponderada dos grupos (grupo sem dado conta 50).
- Pesos em `rv_ajustes.ranking_pesos` (`{"qualidade":50,"pontualidade":20,"velocidade":15,"volume":15}`), mínimo em
  `rv_ajustes.ranking_min_vistorias` (3). Abaixo do mínimo: **"poucos dados"** (sem score e sem posição).
- Minigráfico: score de cada semana do período (na semana, mínimo 1 vistoria).
- Detalhe: métricas semana a semana, **onde mais aparecem problemas** (ambiente · item com achados/correções/refazer, nomes
  vindos do snapshot), por ambiente, e as 20 últimas vistorias com link para a revisão.

### Ranking das imobiliárias
Agendadas (agenda, imobiliária pelo `imob_id` ou nome/apelido), faturadas e frustradas (`portal_vistorias`; o portal não
guarda cancelamento separado), horas do horário agendado até a liberação, % laudos contestados, % itens contestados
procedentes (corrigido/revistoria ÷ respondidos), % saídas com algum item com `reparo`.

---

## 4. Alertas, quadro, metas e resumo diário

Limites em `rv_ajustes.alertas_limites` (`atraso_min 30, sem_gps_min 30, fora_m 300, fotos_h 2, revisao_h 24, enviando_h 2,
contestacao_dias 3`) e `limite_por_horario` (5).

| Alerta | Regra |
|---|---|
| Vistoria atrasada | hoje, sem início e passou do horário + 30 min (Manhã/Tarde: fim do período) |
| Sem GPS | em expediente (vistoria em andamento, ou já começou e ainda tem vistoria a fazer) e sem posição há > 30 min |
| Fora do endereço | concluída (ontem/hoje) a mais de 300 m |
| Fotos não enviadas | concluída há > 2 h (até 14 dias) com `fotos_confirmadas < total_fotos` |
| Revisão parada | `em_revisao` sem mudança há > 24 h |
| Contestação aberta | enviada e `aberta` há > 3 dias |
| Horário lotado | hoje/+2 dias, horário fixo com ≥ limite na região |
| Frustrada | `portal_vistorias.frustrada` nos últimos 2 dias |

"Visto" fica em `rv_alertas_vistos` (por gestor); o alerta some sozinho quando a causa acaba (a chave muda).

**Quadro**: etapa calculada (`rv_operacao_quadro`): agendada (hoje..+2, sem app) → no_app (`emAndamento`) → enviando
(concluída e fotos faltando) → refazer (pedido pendente) → em_revisao → contestação → liberada/encerrada (últimos 7 dias).
Vermelho: agendada atrasada, enviando > 2 h, revisão > 24 h, refazer > 24 h.

**Metas**: `rv_ajustes.metas_semana` = `{padrao:{vistorias, score_min}, por_vistoriador:{email:{…}}}`; editadas pela tela
(`rv_salvar_meta`). Progresso = concluídas na semana (seg–dom) e score da semana.

**Resumo diário**: `rv_resumo_diario(p_dia)` (números, atrasos > 30 min, alertas por tipo, 3 melhores e 3 que precisam de
atenção nos últimos 30 dias, texto do e-mail). `pg_cron` **está ativo** no projeto: job **`renova-operacao-resumo`**
(`0 22 * * *` UTC = **19:00 de Brasília**) chama `rv_resumo_diario_enfileirar(hoje)`, que põe um e-mail por gestor
(**só a tabela `gestores`**, e-mails válidos, nunca `@pendente/@exemplo/.local`) em `portal_emails` (origem
`operacao:resumo:AAAA-MM-DD`, uma vez por dia). Quem envia é o mesmo robô do portal (`portal_emails_pegar/feito`).
Desligar: `rv_ajustes.resumo_diario = {"ativo": false}` (ou `select cron.unschedule('renova-operacao-resumo')`).
Botão "Enviar resumo agora" (`rv_enviar_resumo_diario`) manda de novo na hora.
⚠️ Hoje os e-mails do portal estão saindo com `status='erro'` na fila (problema anterior, do envio do portal) — o resumo
vai para a mesma fila e depende disso ser resolvido.

---

## 5. App do vistoriador (Flutter)

- **Check-in de início e conclusão** (`app/lib/dados/rastreio.dart`, `Rastreio.checkin`): ao abrir pela 1ª vez uma vistoria
  da agenda (`vistoria_page._iniciar`) e ao concluir (`vistoria_concluir`, reaproveita o GPS da trava de endereço) chama
  `rv_app_checkin(p_agenda_id, 'inicio'|'fim', lat, lng, acc, bateria)` → `portal_checkins` como `chegada`/`saida`, com
  `dist_m` e `status` calculados no servidor (mesma regra do Renova Campo), `obs` "Registrado pelo app Renova Vistoria".
  Um de cada por agendamento (reabrir não duplica). Sem internet: fila e reenvio a cada minuto.
- **Posição durante o expediente** (`Rastreio.tique`, a cada 1 min com o app aberto): só se `emExpediente` (vistoria em
  andamento, ou entre a 1ª vistoria começada hoje e a conclusão da última de hoje; sempre entre 6h e 22h). Lê o GPS **sem
  pedir permissão** (só usa se já concedida), precisão "equilibrada" (`LocationAccuracy.medium`) e no máximo a cada 3 min;
  manda a cada 3 min se andou > 100 m ou a cada 5 min parado (`deveEnviarPosicao`), fila offline de até 500 pontos
  (preferências), envio em lotes de 200 para `rv_app_posicoes`. **Fora do expediente nada é lido (LGPD) — regra mantida
  também no segundo plano**: rastrear fora da jornada não é permitido.
- **Segundo plano (implementado, Android)**: decisão do dono, "rastreie sempre que possível": no expediente o app liga
  o serviço em primeiro plano do geolocator com **qualquer** permissão de localização — "Permitir o tempo todo"
  (`ACCESS_BACKGROUND_LOCATION`) ou só "durante o uso" (o Android mantém a localização de um serviço `location` ligado
  com o app na tela, mesmo depois de minimizado; fechado de vez, para). Serviço (`Geolocator.getPositionStream` com `AndroidSettings` +
  `ForegroundNotificationConfig`, tipo `location`) com a notificação fixa de baixa importância
  **"Renova · expediente em andamento — Localização compartilhada com o escritório"**. Decisão pura em
  `app/lib/dominio/jornada.dart` `decidirServicoFundo`: liga só em expediente + permissão de localização + app na tela
  (o Android 12+ não deixa ligar serviço de localização a partir do fundo; na prática liga ao começar a 1ª vistoria);
  desliga quando a última vistoria do dia é concluída, às 22h, ou se a permissão for retirada / o GPS desligado (conferido a cada leitura e
  a cada minuto; leitura fora do expediente é descartada). Uma leitura por minuto com precisão equilibrada, sem filtro de
  distância no sistema (parado, o Android não entregaria nada e o celular dormiria sem o "estou aqui" dos 5 min); a regra
  100 m / 3–5 min fica em `deveEnviarPosicao`. No fundo a fila sobe em lotes (`deveEnviarFila`: 3 posições ou 10 min;
  na tela ou no fim do expediente, na hora). **Reiniciar o celular não liga nada** (sem `RECEIVE_BOOT_COMPLETED` para isso):
  volta só quando o vistoriador abre o app no expediente. Sem nenhuma permissão: nada. Se o vistoriador fechar o app
  pelo "deslizar" das recentes, o Android pode encerrar o serviço; aí (só com "o tempo todo") vale a tarefa abaixo. iPhone: só com o app aberto (não pedimos "Sempre").
- **WorkManager** (tarefa periódica de 15 min das fotos, `processarEmSegundoPlano`): no expediente e com "o tempo todo",
  manda a última posição conhecida do Android (`getLastKnownPosition`, se tiver até 15 min) direto para
  `rv_app_posicoes` (`posicaoEmSegundoPlano` em `rastreio.dart`). Não liga o GPS nem o serviço, não guarda nada.
- **Explicação antes do pedido** (`app/lib/telas/localizacao_expediente_page.dart`): tela amigável (só no expediente, o
  que é enviado, notificação, bateria, e o desenho da tela do sistema com "Permitir o tempo todo" marcado). Aparece uma vez,
  logo depois do check-in de início da 1ª vistoria (`mostrarExplicacaoSePreciso`, chave `rastreio.explicacao_mostrada`), e
  depois pelo Perfil. "Continuar" (`Rastreio.pedirPermissaoFundo`): GPS desligado → configurações de localização; sem
  permissão → pede a de uso; com a de uso → pede a de fundo (no Android 11+ o sistema abre a tela de configurações do app);
  negada de vez → configurações do app.
- **Perfil**: "Localização no expediente: **Ativa** ("o tempo todo") / **Ativa (com o app aberto ou minimizado)** (só
  "durante o uso") / **Desligada**" (`estadoDaPermissao` →
  `EstadoLocalizacao`), o que acontece agora (compartilhando / último envio), botão **Corrigir** (abre a explicação) quando
  não está ativa, e o texto LGPD (`avisoLocalizacaoExpediente`, atualizado: menciona bateria, app fechado e a notificação).
- **Bateria**: `battery_plus` (^7.1.2). Nível 0–100 (`nivelBateria`/`bateriaValida`) vai em cada posição (`bateria` no
  JSON de `rv_app_posicoes`) e no check-in (`p_bateria` de `rv_app_checkin`) — as duas RPCs já aceitavam (conferido em
  26/10/2026). "Carregando" **não** é enviado: nenhuma RPC/tabela tem a coluna; exigiria coluna nova em `rv_posicoes` +
  sobrecarga — fica para depois.
- **Manifesto Android**: `ACCESS_BACKGROUND_LOCATION`, `FOREGROUND_SERVICE_LOCATION` (novos); `FOREGROUND_SERVICE` e
  `POST_NOTIFICATIONS` já existiam. O serviço `GeolocatorLocationService` (`foregroundServiceType="location"`) vem do
  manifesto do plugin.
- Testes: `app/test/jornada_test.dart` (expediente, intervalo/distância, fila, lotes, corpo do check-in com bateria,
  liga/desliga do serviço ao longo da jornada e às 22h, explicação uma vez, estado da permissão, lotes no fundo,
  última posição conhecida). Prints: `56_localizacao_explicacao`, `57_localizacao_explicacao_fim`,
  `58_perfil_localizacao_ativa_minimizado`, `59_perfil_localizacao_ativa`, `59b_perfil_localizacao_desligada` (`app/test_prints/prints_test.dart`).

### 5.1 Play Store — declaração de localização em segundo plano

Com `ACCESS_BACKGROUND_LOCATION` no manifesto, a Play Console exige (Conteúdo do app › Permissões confidenciais ›
Permissões de localização) antes de publicar:

1. **Declaração** de que a localização em segundo plano é um recurso principal para o usuário do app (app interno da
   Renova, usado só pelos vistoriadores). Se o app for distribuído só pela Play Store privada/gerenciada da empresa
   (Managed Google Play), a revisão é mais simples, mas o formulário continua sendo pedido.
2. **Aviso em destaque dentro do app** antes do pedido do sistema (feito: a tela de explicação), dizendo que coleta
   localização, *também com o app fechado ou sem uso*, para quê, e com o botão de seguir/recusar. O texto precisa ter as
   palavras "localização" e "em segundo plano"/"com o app fechado" (está: "Também com o app fechado").
3. **Política de privacidade** pública citando localização em segundo plano, bateria, finalidade e retenção (LGPD).
4. **Vídeo** (link do YouTube, pode ser "não listado") mostrando o fluxo.
5. **Formulário de serviço em primeiro plano** (Android 14+): tipo `location`, com a mesma justificativa e vídeo.

**Justificativa sugerida** (cole no campo "Descreva o recurso"):

> O Renova Vistoria é o app de trabalho dos vistoriadores de imóveis da Renova. Durante o expediente — da primeira
> vistoria iniciada no dia até a última concluída, entre 6h e 22h — o app compartilha a localização do vistoriador com
> o escritório a cada 3 a 5 minutos, também com o app fechado ou com o celular no bolso, para que a equipe organize a
> agenda e as rotas do dia, avise os clientes sobre a chegada e comprove a realização das vistorias e o repasse. Enquanto
> isso acontece, uma notificação fixa "Renova · expediente em andamento" fica visível. Fora do expediente nenhuma
> localização é lida. O vistoriador vê uma explicação antes do pedido de permissão, pode recusar (o app continua
> funcionando, compartilhando com ele aberto ou minimizado) e consulta o estado em Perfil › Localização no expediente.

**Roteiro do vídeo** (30–60 s, tela do celular gravada, Android 11+ de preferência):

- [ ] Abrir o app logado como vistoriador, com uma vistoria da agenda de hoje.
- [ ] Iniciar a vistoria → aparece a tela "Localização no expediente" (mostrar o texto "Também com o app fechado").
- [ ] Tocar em **Continuar** → tela do sistema → escolher **Permitir o tempo todo** → voltar.
- [ ] Mostrar a notificação "Renova · expediente em andamento" na barra.
- [ ] Ir para a tela inicial / bloquear o celular (o recurso funcionando com o app fechado); opcional: mostrar o ponto
      no mapa do painel › Operação.
- [ ] Concluir a última vistoria do dia → a notificação some.
- [ ] Abrir Perfil → "Localização no expediente: Ativa" e o texto LGPD.


---

## 6. Coordenadas automáticas (Edge Function `geocodificar`)

Para o mapa mostrar todas as paradas, os agendamentos e imóveis sem coordenada são localizados no servidor.
Código: `backend/supabase/functions/geocodificar/index.ts`. SQL: `backend/supabase/sql/geocodificar.sql`.
Botão: `painel/src/telas/operacao/AoVivo.tsx` (`BotaoLocalizar`) + `operacaoGeo` em `painel/src/dados/operacao.ts`.

**O que entra na fila** (`rv_geo_fila`, só service role):
- `portal_agenda` com `geo_lat` nulo, `geo_tentado` falso/nulo e `dia >= hoje − 7` (fuso de São Paulo). Hoje e os
  dias futuros vão primeiro, depois os 7 dias anteriores.
- `rv_imoveis` com `lat` nula e logradouro preenchido.

**Ordem para cada agendamento**
1. Correção aprovada em `portal_geo_fix` (check-in "endereço errado" aprovado; chave = `imovel` sem acento, só A-Z0-9,
   igual à função `campo`). Só leitura: o resultado automático **não** vai para `portal_geo_fix`, porque a `campo` trata
   qualquer linha de lá como a posição certa.
2. Coordenada do imóvel ligado (`imovel_id` → `rv_imoveis.lat/lng`).
3. Cache `rv_geo_cache` (chave = texto da busca; guarda também "não achou", que vale 30 dias).
4. Provedor, com as mesmas formas de endereço da função `campo` (endereço limpo do campo `imovel` + bairro + cidade,
   "SP, Brasil"; antes delas, o endereço estruturado do `rv_imoveis` ligado, quando houver).

**Provedor**: Nominatim (OpenStreetMap), o mesmo da função `campo` e do portal. **O Nominatim responde HTTP 403 aos
IPs das Edge Functions do Supabase** (testado em 26/10/2026; do próprio banco, via `pg_net`, responde 200). Isso
também explica os agendamentos que a `campo` já tentou e deixou sem coordenada. Quando recebe 403, a execução segue
com o **Photon** (`photon.komoot.io`, da komoot, mesmos dados do OpenStreetMap, sem chave). Regras: no máximo 1
consulta por segundo (1,1 s entre elas), uma execução por vez (trava em `rv_geo_estado`) e User-Agent
`RenovaVistoria-Painel/1.0 (…; financeiro@renovavistoria.com.br)`. HTTP 429/5xx ou falha de rede: para na hora e não
marca nada (tenta de novo na próxima execução). O provedor de cada resposta fica em `rv_geo_cache.provedor`.

**Validação**: só vale um ponto de rua ou de imóvel. Resultados no nível de cidade, estado ou CEP são descartados,
porque um pino no centro da cidade engana o mapa e a conferência de 300 m da `campo`. O ponto também precisa cair na
cidade do agendamento (`cidade`, ou `grupo` quando não for "X E Y") e no estado de SP.

**O que grava**
- Achou: `portal_agenda.geo_lat/geo_lng` + `geo_tentado = true`, e o `rv_imoveis` ligado (se estiver sem `lat`).
- Não achou: `geo_tentado = true` (mesma convenção da `campo`, que também não tenta de novo). Para tentar outra vez
  depois de corrigir o endereço: `update portal_agenda set geo_tentado = false where id = '…'`.
- Imóvel (`rv_imoveis`) achado: grava `lat/lng` e preenche os agendamentos ligados que estão sem coordenada. Imóvel não
  achado: não há coluna de "tentado"; o cache negativo evita perguntar de novo por 30 dias.

**Quem chama**
- **pg_cron** `renova-geocodificar`, `*/10 * * * *` → `rv_geo_disparar()`. Só chama a função quando há fila e ninguém
  está rodando. Faz `net.http_post` com o header `x-geo-segredo`, cujo valor vem do Vault (`rv_geo_segredo`). A função
  confere o SHA-256 em `privado.rv_segredos_servico` (nome `geo`) pela `rv_segredo_servico_confere`, o mesmo padrão
  do laudo. Lote de até 120 s.
- **Gestor** (botão no mapa da aba Ao vivo): `POST /functions/v1/geocodificar` com o JWT, conferido por `app_eh_gestor`.
  Lote de até 50 s, e o resultado aparece num aviso ("N localizados · M não encontrados · faltam K"). O número do botão
  vem de `rv_geo_pendentes()` (gestor) e conta agendamentos ainda não tentados + imóveis sem `lat`. O botão some quando
  não há pendências e fica desativado enquanto outra execução roda.
- A função é publicada com `--no-verify-jwt`, porque a autenticação é feita dentro dela.

**Acompanhar**: `select public.rv_geo_contar();` mostra o que falta (`agenda`, `imoveis`), o que já foi tentado sem
achar (`agenda_sem_achar`), se uma execução está rodando agora (`ocupado`) e o resultado da última (`ultima`: achados,
falhas, consultas, cache, aviso).
**Desligar**: `select cron.unschedule('renova-geocodificar');`.
