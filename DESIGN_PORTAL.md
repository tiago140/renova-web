# Padrão visual do portal Gestão Renova (e como o painel o segue)

Fonte: `plataforma-escolar/gestao/` (`index.html`, `app.css`, `app.js`, `js/icons.js`, `img/`).

## Estrutura
- **Barra superior** fixa (`header.top`, 64 px, fundo `--brand` #182F50, texto branco): botão
  hambúrguer (só ≤ 900 px), marca (`img/logo-dark-sm.png`, 36 px de altura + "**Renova**" 21 px/700 +
  "GESTÃO DE VISTORIAS" 10,5 px, caixa alta, espaçamento .22em, branco 72 %), e à direita (`#me`):
  ferramentas da equipe (Vistorias/Comparativo/Sistema/Universidade, botões com borda branca 18 %),
  sino de avisos, nome + papel (`.role`), avatar com iniciais e "Sair".
- **Menu lateral** fixo (`nav.side`, 252 px, mesmo marinho, abaixo da barra): grupos com título
  (`.grp` 10,5 px, caixa alta, .16em, branco 50 %) e botões (14 px/500, ícone 18 px, raio 8 px).
  Item atual: fundo branco, texto marinho 700. Contadores em pílula `--warn`.
  No celular (≤ 900 px) o menu vira gaveta (desliza da esquerda, com `.scrim`), aberto pelo hambúrguer.
- **Conteúdo** (`main`, margem 252 px; `.wrap` 24/32 px, máx. 1500 px). Página começa com o
  cabeçalho `.ph`: cartão branco, ícone 54 px em quadrado marinho, título 21–28 px/700 marinho,
  subtítulo cinza e faixa de 4 px em degradê (#182F50 → #2C5570 → #253728) na base.
- **Telas incorporadas**: o Comparativo abre como tela do portal (`iframe.embed`, tela cheia, com
  botão flutuante "Voltar"); a Universidade é aberta em `universidade/` (troca de página);
  o antigo "Painel de vistorias" trocava de página para `painel/`.

## Cores (tokens de `:root`)
`--bg #F5F6F8` · `--panel #FFF` · `--ink/--brand #182F50` · `--brand-2 #0F1F36` · `--brand-3 #2C5570`
· `--muted #5E6B7E` · `--line #E4E6DF` · `--soft #EEF1F5` · `--info #3B6B8C/#E6EEF4` ·
`--ok #3F7A5E/#E5F0EA` · `--warn #B8862E/#F6EEDD` · `--bad #A63A2D/#F5E3E0` · `--verde #253728`.
Sem laranja: o destaque é o próprio marinho (botão principal) e o dourado `--warn` para contadores.

## Tipografia
Poppins (400–800) em tudo; corpo 14,5 px/1.45; títulos de cartão 16,5 px/700 marinho;
rótulos de campo 11 px/600 caixa alta .06em cinza.

## Componentes
- **Botão** `.btn`: marinho, raio 8 px, 8×14 px, 13,5 px/600; `.ghost` branco com borda `--line`;
  `.ok` verde; `.bad` texto vermelho; `.sm` 12 px.
- **Cartão** `.card`: branco, borda 1 px `--line`, raio 10 px, sombra `0 1px 3px rgba(24,47,80,.07)`.
- **KPI** `.kpi`: cartão com borda esquerda de 4 px na cor e ícone 44 px em quadrado colorido.
- **Tabela**: cabeçalho 10,5 px/700 caixa alta .08em cinza, linhas com borda `--line`, hover #F8FAFC;
  no celular as tabelas viram cartões.
- **Chip** `.chip`: 11 px/600, raio 4 px, fundo suave da cor.
- **Campos**: borda #D6DAEA, raio 8 px, foco com borda marinho + halo 3 px.
- **Segmentado** `.seg`: borda `--line`, opção ativa marinho com texto branco.
- **Login** (`#gate`): tela inteira em degradê marinho (135°, #0F1F36 → #182F50 → #2C5570), caixa branca
  420 px, raio 18 px, `img/logo-sm.png` + "Painel de Gestão", título "Entrar" 26 px, rótulos em caixa
  alta, campos 16 px com raio 10 px, botão marinho de largura total.

## Ícones
`js/icons.js` = Tabler Icons (traço 2, 24×24, `stroke-linecap/linejoin: round`), desenhados por
`svg(nome)`; ex.: layout-dashboard, calendar, file-text, home, key, users, building-community,
settings, arrows-diff, school, list-check, external-link, alert-circle, target, search, logout.

## Como o painel segue o padrão
- `src/estilo.css` usa os mesmos tokens (os nomes antigos do painel apontam para as cores do portal),
  Poppins, botões/cartões/tabelas/selos/campos no formato do portal; `src/ui/IconePortal.tsx` traz os
  ícones Tabler do portal para o menu; `public/img/` tem os logos do portal.
- **Dentro do portal** (padrão): o portal abre "Operação vistorias" como uma tela sua
  (`#painelv`), com o painel num `iframe` sob a barra e o menu do portal; o menu lateral do portal
  mostra as seções do painel (Operação, Agenda, Vistorias…) e as duas janelas conversam por
  `postMessage` (rota atual ↔ seção escolhida). No modo embutido o painel não desenha barra nem menu
  próprios (no celular mostra só uma faixa de abas das seções).
- **Fora do portal** (`/painel/` aberto direto): quem está logado é levado para
  `/#painelv=<rota>`; quem não está, para o login do portal. No modo demonstração (`?demo=1`) o painel
  desenha a mesma barra e o mesmo menu do portal, com as quatro entradas: Portal, Operação vistorias,
  Comparativo e Universidade.
