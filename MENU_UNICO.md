# Menu único da Gestão Renova (portal + Operação vistorias)

Pedido do dono: "unifica tudo, deixe leve e fácil de acessar com uma tela padrão única, respeitando a fluidez".

O portal (`plataforma-escolar/gestao/app.js`, `NAV`) desenha **um menu só** para todas as telas. Itens `pv:/rota`
abrem a tela do painel (`/painel/`) **dentro do portal** (`#painelv=/rota`), com a barra e o menu do portal; os demais
são telas do próprio portal. No celular o ☰ mostra exatamente os mesmos grupos. Nenhuma tela foi apagada: as que saíram
do menu continuam abrindo por link, aviso, botão e pelo grupo **Mais** (recolhido).

## Menu da equipe (gestor / master)

| Grupo | Itens (rótulo · destino) |
|---|---|
| **Hoje** | Tarefas do dia · `hoje` — Operação · `pv:/operacao?aba=aovivo` (com o mapa ao vivo) — Agenda · `agenda` (uma só: Lista do dia do portal + Semana/Dia do painel, `pv:/agenda?v=semana`) |
| **Vistorias** | Vistorias · `pv:/vistorias` (Lista, Revisão/correções, Laudos e Contestações são etapas da mesma tela) — Rescisões · `rescisoes` — Arquivo de PDFs · `vpdfs` |
| **Clientes** | Imobiliárias · `imobiliarias` — Imóveis · `pv:/imoveis` — Avaliações (NPS) · `nps` — CRM · `crm` — Metas comerciais · `crmmetas` |
| **Equipe** | Vistoriadores · `equipe` — Check-ins · `localizacao` (botão "GPS do app ao vivo" leva ao mapa da Operação) — Desempenho · `vistoriadores` — Ranking · `pv:/operacao?aba=ranking` — Metas · `pv:/operacao?aba=metas` |
| **Financeiro** | Fechamento do mês · Contas a pagar e receber · Pendências financeiras · Boletos e notas fiscais · Vistorias avulsas · Ocorrências (garantias e sinistros) · Tabela de preços |
| **Relatórios** | Visão geral · `pv:/operacao?aba=visao` — Resultados · `painel` — Gestão financeira · `gfin` — Custo da IA · `pv:/ajustes?secao=custo-ia` |
| **Configurações** | Ajustes das vistorias · `pv:/ajustes` — Configurações · `config` — Cadastros e acessos · `cadastros` |
| **Ferramentas** | Universidade · `universidade` — Comparativo · `comparativo` |
| **Mais** (recolhido) | Sistema de vistorias · `sistema` |

Níveis da equipe (mesmos grupos, só o que cada um pode): **Operacional** (sem valores) Hoje, Agenda, Vistorias,
Rescisões, Clientes (Imóveis, Pessoas), Equipe, Universidade, Comparativo, Mais · **Administrativo** + Imobiliárias,
NPS, Financeiro (fechamento, preços, ocorrências), Cadastros · **Financeiro** Hoje, Financeiro completo, Imobiliárias,
Desempenho · **Comercial** Hoje, Clientes (Imobiliárias, CRM, Metas comerciais), Preços e fechamentos. Quem tem mais de um
nível vê a união (`navMix`). Vistoriador: "Meu dia" e o resto do campo, sem mudança.

## Menu da imobiliária

| Grupo | Itens |
|---|---|
| (topo) | Início (indicadores) · Minhas vistorias (`pv:/vistorias`, com as abas "Vistorias e laudos" e "Agenda") · Rescisões |
| **Financeiro** | Resumo financeiro · Pendências financeiras · Boletos e notas fiscais |
| **Mais** | Arquivo de PDFs · Imóveis · Personalização do laudo · Avaliações (NPS) · Comparativo · Sistema de vistorias · Treinamento |

Usuário operacional da imobiliária: o mesmo, sem Início e sem Financeiro.

## Reorganização de 27/10 (menos grupos, nenhuma tela perdida)

- 11 grupos → 8 (+ Mais recolhido): Agenda entrou em Hoje; Rescisões em Vistorias; Universidade e Comparativo em Ferramentas.
- "Mapa ao vivo" saiu do menu: era a mesma tela da Operação (o endereço antigo continua abrindo o mapa).
- Indicadores juntos em **Relatórios** (Visão geral, Resultados, Gestão financeira, Custo da IA); Ajustes virou **Configurações**.
- Revisão, Laudos e Contestações já eram etapas da tela Vistorias (uma entrada só).
- Os níveis Operacional, Administrativo, Financeiro e Comercial seguem a mesma divisão, cada um só com o que já via.

## De → para (antigo → novo)

| Antes | Agora |
|---|---|
| Portal "Hoje" | Hoje › Tarefas do dia |
| Portal "Painel" | Financeiro › Resultados |
| Barra: "Operação" / "Operação vistorias" (menu do painel enfiado no topo do menu) | Itens do painel distribuídos nos grupos (Hoje, Agenda, Vistorias, Clientes, Equipe, Ajustes) |
| Painel "Operação" | Hoje › Operação (aba Ao vivo) e Hoje › Visão geral |
| Painel "Agenda" + portal "Agenda" | Agenda única em Hoje (27/10): abre na Lista do dia do portal (planilha, filtros, contadores, roteiros); "Semana" e "Dia" mostram a grade do painel no mesmo dia, e "Lista do dia" volta |
| Painel "Vistorias" / "Revisão" | Vistorias › Lista de vistorias / Revisão (+ Laudos) |
| Portal "Vistorias (PDFs)" | Vistorias › Arquivo de PDFs |
| Painel "Rescisões" | Saiu do menu (rota mantida); Rescisões do portal com "Agendar vistoria de saída" → agendamento no painel |
| Painel "Imobiliárias" + portal "Imobiliárias" | Clientes › Imobiliárias (portal); na ficha, "Acessos e laudo" abre a ficha do painel (acessos, personalização); voltar cai de novo no portal |
| Painel "Imóveis", "Pessoas", "Contestações" | Clientes › Imóveis, Clientes › Pessoas, Vistorias › Contestações |
| Portal "Localização" | Equipe › Check-ins · o mapa ao vivo do painel em Equipe › Mapa ao vivo |
| Portal "Vincular nomes" | Equipe › Vistoriadores |
| Portal "Desempenho" | Equipe › Desempenho · Ranking/Metas do painel em Equipe |
| Portal "Comercial › CRM / Metas" | Clientes › CRM / Metas comerciais |
| Painel "Ajustes" | Ajustes › Ajustes das vistorias · Custo da IA também em Financeiro |
| Barra: Comparativo / Sistema / Universidade | Menu: Comparativo, Universidade · Sistema em Mais (barra fica só com avisos, nome e sair) |
| Imobiliária "Operação vistorias" | Minhas vistorias (abas: Vistorias e laudos · Agenda) |
| Imobiliária "Indicadores" | Início |

## Tela padrão única

Toda tela (portal e painel) começa com o mesmo cabeçalho: trilha "Grupo › Tela" do menu (`.trilha`), cartão branco
com ícone marinho, título, subtítulo, ações à direita e a faixa em degradê (`.ph` no portal = `.topo` no painel); depois
a barra de filtros, cartões e tabelas no padrão de `DESIGN_PORTAL.md`. Telas internas têm "Voltar" (portal: botão
"Voltar para …"; painel: link acima do título).

## Leve

- A janela do painel só é criada quando alguém abre uma tela dele, e fica viva (escondida) ao ir para uma tela do
  portal: voltar à Operação não recarrega nada. Escondida por 15 min, é descartada.
- Ao passar o mouse/dedo num item do painel (e com o portal ocioso, para a equipe), os arquivos do painel são
  pré-carregados no cache.
- A biblioteca de Excel (~1 MB) saiu do carregamento da página: só é baixada quando alguém importa/exporta planilha.
- As telas do painel já eram carregadas sob demanda (rotas `lazy`).

## Regra de edição

Editar pela web: só gestores, masters e equipe interna (`podeEditarWeb()` no portal). Imobiliárias e vistoriadores
veem, pedem e comentam (ex.: "Editar dados" da rescisão some para a imobiliária; no painel a personalização do laudo da
imobiliária já é só leitura).
