"""PARECER TÉCNICO COMPARATIVO (vistoria de entrada × vistoria de saída) no visual Renova.

Recebe o MESMO dicionário da vistoria de saída (formato completo em tools/saida_pdf.py) e acrescenta, se houver:
    "parecer_codigo": "RV-...",      # padrão: "codigo" da saída
    "locatario": "...", "locador": "...", "contrato": "...", "administradora": "...",   # padrão adm.: solicitante
    "emitido_em": "26/10/2026",      # padrão: hoje
    "tempo_locacao": "1 ano e 8 meses",   # padrão: calculado de entrada["data_hora"] → saída "data_hora"
    "parecer_geral": "texto livre",  # opcional, vai no resumo
    entrada = {"codigo", "data_hora", "ambientes", "fotos", "faxinado"}   # capa "Antes"

Ordem:
1. banner + título "PARECER COMPARATIVO" (selo ENTRADA × SAÍDA) + cartão (imóvel, código, administradora,
   locatário, locador, contrato, emissão, códigos das duas vistorias);
2. ANTES (entrada: data, hora, ambientes, fotos) → tempo de locação → DEPOIS (saída);
3. RESUMO DA ANÁLISE: itens comparados, apontamentos, conformes + um contador por classificação (Dano · cobrar,
   Desgaste natural, Alteração · verificar, Estrutura · locador, Faxina), legenda dos selos e
   "Os outros N itens foram devolvidos conforme a entrada e não constam neste parecer.";
4. por ambiente (só os com apontamento): barra escura; tabela ITEM | ENTRADA · data | SAÍDA · data | PARECER
   (selo colorido da classificação), filete na cor da classificação; bloco ANÁLISE com a regra e os artigos da
   Lei 8.245/91; fotos ENTRADA × SAÍDA lado a lado (legenda ENTRADA/SAÍDA · ambiente · item · data);
5. MEDIDORES E CHAVES (entrada × saída, sem fotos); 6. CRITÉRIOS (tabela das classificações) + nota + fecho.

Uso:
    from parecer_pdf import gerar_parecer
    estat = gerar_parecer(vistoria, "parecer.pdf", pares_por_linha=1, cache=None, fotos_no_pdf=True)
    # -> {"paginas", "fotos_pdf", "apontamentos", "itens", "conformes", "por_classe"}
"""
import sys
from datetime import datetime
from pathlib import Path

from reportlab.lib import colors
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import mm
from reportlab.pdfbase import pdfmetrics
from reportlab.platypus import CondPageBreak, Flowable, KeepTogether, Paragraph, Spacer, Table, TableStyle

sys.path.insert(0, str(Path(__file__).parent))
from laudo_pdf import (AZUL, CINZA, ESCURO, FUNDO_CLARO, LADO_MAX_PX, LARGURA_UTIL, LINHA, MONO,  # noqa: E402
                       MONO_B, SANS, SANS_B, SANS_X, TEXTO, VERDE, BarraAmbiente, CartaoDestaque,
                       LinhaDeFotos, LinhaSelo, TituloLaudo, TituloSecao, _agrupar, _cortar, _num, _rotulo,
                       _sem_acento, estilo_cab, estilo_corrido, estilo_def, estilo_destaque, estilo_item,
                       estilo_texto, preparar_fotos)
from saida_pdf import (CLASSIFICACOES, SEM_CLASSIFICACAO, VERDE_ENTRADA, VERMELHO, Selo, _clarear,  # noqa: E402
                       _txt, apontamentos, bloco_chaves, juntos, classificacao, construir, contagem, data_hora, fecho,
                       frase_conformes, tabela_medidores, tempo_entre)

estilo_cel = ParagraphStyle("cel", fontName=SANS, fontSize=8.4, leading=11.2, textColor=TEXTO)
estilo_cel_ent = ParagraphStyle("celent", parent=estilo_cel, textColor=colors.HexColor("#4A4E57"))
estilo_cel_sai = ParagraphStyle("celsai", fontName=SANS_B, fontSize=8.6, leading=11.4, textColor=ESCURO)
estilo_analise = ParagraphStyle("ana", fontName=SANS, fontSize=8.8, leading=12, textColor=TEXTO)
estilo_resp = ParagraphStyle("resp", fontName=SANS_B, fontSize=8.2, leading=10.6, textColor=ESCURO)
estilo_prov = ParagraphStyle("prov", fontName=SANS, fontSize=8.6, leading=11.6, textColor=TEXTO)
estilo_prov_b = ParagraphStyle("provb", fontName=SANS_B, fontSize=8.6, leading=11.6, textColor=ESCURO)
estilo_nota = ParagraphStyle("notap", fontName=SANS, fontSize=7.6, leading=10.4, textColor=CINZA)

# ---- Parecer afinado (Tiago, 30/11/2026): rótulo curto no selo, responsável escrito por extenso, "já constava na
# entrada" como classe própria, providências por responsável logo depois do resumo e fotos compactas (entrada à
# esquerda, saída à direita).
JA_CONSTAVA = {
    "rotulo": "Já constava na entrada", "cor": colors.HexColor("#3D6F7D"),
    "artigos": ["Lei 8.245/91, art. 23, III"],
    "regra": "O apontamento já estava registrado no laudo de entrada, conferido contra o registro original. Não "
             "houve mudança durante a locação: não cabe cobrança do locatário (art. 23, III).",
}
CURTO = {"dano": "Dano", "desgaste": "Desgaste natural", "ja_constava": "Já constava na entrada",
         "alteracao": "Alteração", "manutencao": "Estrutura", "faxina": "Faxina", "": "A classificar"}
# (chave, título do contador, responsável na coluna PARECER, cor, classes, providência padrão)
GRUPOS = [
    ("locatario", "A cargo do locatário", "Locatário", "#B42318", ("dano", "faxina"), "Fazer reparo"),
    ("verificar", "Locador verifica", "Locador verifica se autorizou", "#B26A00", ("alteracao",),
     "Verificar se houve autorização por escrito; sem ela, o locatário desfaz a alteração"),
    ("locador", "A cargo do locador", "Locador", "#255EC9", ("manutencao",), "Avaliar e reparar"),
    ("nao_cobravel", "Não cobrável", "Sem cobrança do locatário", "#5B6472", ("desgaste", "ja_constava"),
     "Sem cobrança do locatário"),
    ("classificar", "A classificar", "A definir", "#8A9099", ("",), "Classificar antes de cobrar"),
]
GRUPO_DA_CLASSE = {c: g for g in GRUPOS for c in g[4]}


estilo_parecer = ParagraphStyle("pargeral", fontName=SANS, fontSize=10, leading=14.2, textColor=ESCURO)
estilo_nota_final = ParagraphStyle("notafim", fontName=SANS, fontSize=8.6, leading=12.2, textColor=TEXTO, alignment=4)


def _linha_selo(selo, cor, texto, estilo):
    ls = LinhaSelo(selo, cor, texto)
    ls.p = Paragraph(texto, estilo)
    return ls


def classe(it):
    k = "faxina" if it.get("faxina") else _sem_acento(it.get("classificacao") or "")
    return k if k in CURTO else ""


def cfg_parecer(it):
    """Como saida_pdf.classificacao, com "já constava na entrada" como classe própria."""
    if classe(it) != "ja_constava":
        return classificacao(it)
    c = dict(JA_CONSTAVA)
    if it.get("analise"):
        c["regra"] = it["analise"]
    return c


def cor_da_classe(k):
    return JA_CONSTAVA["cor"] if k == "ja_constava" else CLASSIFICACOES.get(k, SEM_CLASSIFICACAO)["cor"]


def contar_parecer(blocos):
    por_classe, por_grupo, conferidas = {k: 0 for k in CURTO}, {g[0]: 0 for g in GRUPOS}, 0
    for _, lista in blocos:
        for it in lista:
            k = classe(it)
            por_classe[k] += 1
            por_grupo[GRUPO_DA_CLASSE[k][0]] += 1
            conferidas += 1 if it.get("classificacao_conferida") else 0
    return por_classe, por_grupo, conferidas


def _n(n, um, varios):
    return f"{_num(n)} {um if n == 1 else varios}"


def parecer_automatico(cont, por_grupo):
    """Conclusão em texto corrido, só com as contagens (sem IA, sem custo)."""
    if not cont["apontamentos"]:
        return "Todos os itens foram devolvidos conforme a entrada. Não há providência a tomar."
    partes = []
    if por_grupo["locatario"]:
        partes.append(f"{_n(por_grupo['locatario'], 'fica', 'ficam')} a cargo do locatário")
    if por_grupo["verificar"]:
        partes.append(f"{_n(por_grupo['verificar'], 'é alteração que', 'são alterações que')} o locador precisa "
                      f"confirmar se autorizou")
    if por_grupo["locador"]:
        partes.append(f"{_n(por_grupo['locador'], 'é', 'são')} de estrutura, a cargo do locador")
    if por_grupo["nao_cobravel"]:
        partes.append(f"{_n(por_grupo['nao_cobravel'], 'não é cobrável', 'não são cobráveis')} do locatário")
    if por_grupo["classificar"]:
        partes.append(f"{_n(por_grupo['classificar'], 'ainda precisa', 'ainda precisam')} de classificação")
    lista = partes[0] if len(partes) == 1 else ", ".join(partes[:-1]) + " e " + partes[-1]
    return (f"Dos {_num(cont['itens'])} itens comparados, {_num(cont['conformes'])} foram devolvidos conforme a "
            f"entrada. Dos {_n(cont['apontamentos'], 'apontamento', 'apontamentos')} da saída, {lista}.")


def _providencia(it, g):
    if it.get("faxina"):
        return _txt(it.get("descricao")) or "Fazer faxina"
    if g[0] == "nao_cobravel":
        return g[5]
    rep_ = _txt(it.get("reparo"))
    if g[0] == "locador":
        from saida_pdf import reparo_sem_prefixo
        rep_ = _txt(reparo_sem_prefixo(it.get("reparo") or ""))
    if g[0] == "verificar":
        return g[5] + (f". Se for desfazer: {rep_[0].lower() + rep_[1:]}" if rep_ else "")
    return rep_ or g[5]


def _brl(v):
    return "R$ " + f"{float(v):,.2f}".replace(",", "X").replace(".", ",").replace("X", ".")


def valores_do_pre_orcamento(pre):
    """{("id", item_id) | ("nome", ambiente, item): total} das linhas do pré-orçamento da saída (rv_pre_orcamentos)."""
    mapa = {}
    for l in (pre or {}).get("itens") or []:
        if not isinstance(l, dict) or l.get("total") in (None, ""):
            continue
        try:
            t = float(l["total"])
        except (TypeError, ValueError):
            continue
        chaves = [("nome", _sem_acento(l.get("ambiente") or ""), _sem_acento(l.get("item") or ""))]
        if l.get("item_id"):
            chaves.append(("id", str(l["item_id"])))
        for k in chaves:
            mapa[k] = mapa.get(k, 0) + t
    return mapa


def _valor_do_item(mapa, amb, it):
    if it.get("id") and ("id", str(it["id"])) in mapa:
        return mapa[("id", str(it["id"]))]
    return mapa.get(("nome", _sem_acento(amb.get("nome") or ""), _sem_acento(it.get("nome") or "")))


def providencias(blocos, valores=None):
    """Tabela única, agrupada por responsável: Nº | Ambiente · item | Classificação | Providência [| Valor estimado,
    quando há pré-orçamento enviado da saída]."""
    story = []
    estilo_val = ParagraphStyle("provv", parent=estilo_prov_b, alignment=2)
    for g in GRUPOS:
        linhas = [(a, it) for a, lista in blocos for it in lista if GRUPO_DA_CLASSE[classe(it)] is g]
        if not linhas:
            continue
        cor = colors.HexColor(g[3])
        com_valor = bool(valores) and g[0] == "locatario"
        dados = [[Paragraph("Nº", estilo_cab), Paragraph("AMBIENTE · ITEM", estilo_cab),
                  Paragraph("CLASSIFICAÇÃO", estilo_cab), Paragraph("PROVIDÊNCIA", estilo_cab)]
                 + ([Paragraph("VALOR ESTIMADO", ParagraphStyle("cabv", parent=estilo_cab, alignment=2))]
                    if com_valor else [])]
        soma = 0
        for a, it in linhas:
            num = "—" if it.get("faxina") else _txt(it.get("numero"))
            linha = [Paragraph(f'<font name="{MONO_B}" color="#255EC9">{num}</font>', estilo_prov),
                     Paragraph(f'{_txt(a.get("nome"))} · {_txt(it.get("nome"))}', estilo_prov_b),
                     Paragraph(CURTO[classe(it)], estilo_prov), Paragraph(_providencia(it, g), estilo_prov)]
            if com_valor:
                val = _valor_do_item(valores, a, it)
                soma += val or 0
                linha.append(Paragraph(_brl(val) if val is not None else "—", estilo_val))
            dados.append(linha)
        if com_valor:
            dados.append(["", "", "", Paragraph("Total estimado a cargo do locatário", estilo_prov_b),
                          Paragraph(_brl(soma), estilo_val)])
        larguras = ([13 * mm, 42 * mm, 32 * mm, LARGURA_UTIL - 114 * mm, 27 * mm] if com_valor
                    else [13 * mm, 50 * mm, 34 * mm, LARGURA_UTIL - 97 * mm])
        t = Table(dados, colWidths=larguras, repeatRows=1)
        t.setStyle(TableStyle([
            ("LINEBELOW", (0, 0), (-1, -1), 0.5, LINHA), ("LINEBEFORE", (0, 0), (0, -1), 1.6, cor),
            ("VALIGN", (0, 0), (-1, -1), "TOP"),
            ("TOPPADDING", (0, 0), (-1, -1), 1.4 * mm), ("BOTTOMPADDING", (0, 0), (-1, -1), 1.5 * mm),
            ("LEFTPADDING", (0, 0), (-1, -1), 2.4 * mm), ("RIGHTPADDING", (0, 0), (-1, -1), 2.4 * mm),
        ]))
        cab = Paragraph(f'<font name="{SANS_X}" size="9.6" color="{g[3]}">{g[1].upper()}</font> '
                        f'<font name="{SANS}" size="8.4" color="#5B6472">· {_n(len(linhas), "item", "itens")}</font>',
                        estilo_prov)
        story += [KeepTogether([cab, Spacer(1, 1.2 * mm), t]), Spacer(1, 3.5 * mm)]
    return story


def _contestacoes_do_item(v, amb, it):
    alvo = _sem_acento(f"{amb.get('nome') or ''} › {it.get('nome') or ''}")
    return [c for c in (v.get("contestacao_saida") or []) if isinstance(c, dict)
            and _sem_acento(c.get("local") or "") == alvo]


def _bloco_contestacoes(v):
    grupos = [("Na vistoria de entrada", v.get("contestacao_entrada")),
              ("Na vistoria de saída", v.get("contestacao_saida"))]
    grupos = [(t, [c for c in (ls or []) if isinstance(c, dict)]) for t, ls in grupos]
    if not any(ls for _, ls in grupos):
        return []
    story = [CondPageBreak(45 * mm), TituloSecao("Contestações e respostas"), Spacer(1, 2 * mm)]
    for titulo, ls in grupos:
        if not ls:
            continue
        dados = [[Paragraph(titulo.upper(), estilo_cab), Paragraph("CONTESTAÇÃO", estilo_cab),
                  Paragraph("RESPOSTA DA RENOVA", estilo_cab)]]
        for c in ls:
            sit = _txt(c.get("situacao"))
            dados.append([Paragraph(f'<b>{_txt(c.get("local"))}</b><br/><font size="7.4" color="#6B6F78">'
                                    f'{_txt(c.get("parte"))}</font>', estilo_prov),
                          Paragraph(_txt(c.get("texto")), estilo_prov),
                          Paragraph((f"<b>{sit[0].upper() + sit[1:]}.</b> " if sit else "")
                                    + (_txt(c.get("resposta")) or ""), estilo_prov)])
        t = Table(dados, colWidths=[44 * mm, (LARGURA_UTIL - 44 * mm) * 0.5, (LARGURA_UTIL - 44 * mm) * 0.5],
                  repeatRows=1)
        t.setStyle(TableStyle([
            ("BACKGROUND", (0, 0), (-1, 0), FUNDO_CLARO), ("LINEBELOW", (0, 0), (-1, -1), 0.5, LINHA),
            ("VALIGN", (0, 0), (-1, -1), "TOP"),
            ("TOPPADDING", (0, 0), (-1, -1), 1.5 * mm), ("BOTTOMPADDING", (0, 0), (-1, -1), 1.6 * mm),
            ("LEFTPADDING", (0, 0), (-1, -1), 2.4 * mm), ("RIGHTPADDING", (0, 0), (-1, -1), 2.4 * mm),
        ]))
        story += [t, Spacer(1, 3.5 * mm)]
    return story + [Spacer(1, 3 * mm)]

NOTA_PARECER = (
    "Este parecer compara, item a item, a vistoria de entrada{ent} e a vistoria de saída{sai}, com as descrições "
    "transcritas dos laudos originais. As classificações são técnicas e seguem a Lei nº 8.245/91: o locatário "
    "restitui o imóvel no estado em que o recebeu, salvo as deteriorações do uso normal (art. 23, III), e não "
    "modifica o imóvel sem consentimento prévio e por escrito do locador (art. 23, VI; benfeitorias: art. 36); "
    "cabe ao locador a manutenção de estrutura, infiltração, umidade e problemas da construção (art. 22). O "
    "parecer apoia a decisão de locador, locatário e administradora e não substitui acordo entre as partes nem "
    "decisão judicial.")


class AntesDepois(Flowable):
    """Dois cartões (ANTES · entrada, verde | DEPOIS · saída, vermelho) com seta e tempo de locação no meio."""

    ALT = 23 * mm
    MEIO = 36 * mm

    def __init__(self, antes, depois, tempo):
        super().__init__()
        self.antes, self.depois, self.tempo = antes, depois, tempo   # antes/depois = (rótulo, data, hora, sub, cód)

    def wrap(self, *_):
        return LARGURA_UTIL, self.ALT

    def _cartao(self, x, w, dados, cor):
        c, h = self.canv, self.ALT
        rot, data, hora, sub, cod = dados
        c.setFillColor(colors.white)
        c.setStrokeColor(LINHA)
        c.setLineWidth(0.6)
        c.roundRect(x, 0, w, h, 2 * mm, stroke=1, fill=1)
        c.setFillColor(cor)
        c.roundRect(x, h - 1.4 * mm, w, 1.4 * mm, 0.7 * mm, stroke=0, fill=1)
        _rotulo(c, x + 4 * mm, h - 6.2 * mm, rot, cor)
        if cod:
            c.setFont(MONO, 6.8)
            c.setFillColor(CINZA)
            c.drawRightString(x + w - 4 * mm, h - 6.2 * mm, cod)
        c.setFont(SANS_X, 16)
        c.setFillColor(ESCURO)
        c.drawString(x + 4 * mm, h - 13.6 * mm, data or "—")
        if hora:
            dx = c.stringWidth(data or "—", SANS_X, 16)
            c.setFont(SANS, 9.5)
            c.setFillColor(CINZA)
            c.drawString(x + 4 * mm + dx + 1.6 * mm, h - 13.6 * mm, f"às {hora}")
        c.setFont(SANS_B, 7.8)
        c.setFillColor(TEXTO)
        c.drawString(x + 4 * mm, 3.6 * mm, _cortar(c, sub, w - 8 * mm, SANS_B, 7.8))

    def draw(self):
        c, h = self.canv, self.ALT
        w = (LARGURA_UTIL - self.MEIO) / 2
        self._cartao(0, w, self.antes, VERDE_ENTRADA)
        self._cartao(w + self.MEIO, w, self.depois, VERMELHO)
        # seta
        xm0, xm1, ym = w + 4 * mm, w + self.MEIO - 4 * mm, h / 2
        c.setStrokeColor(AZUL)
        c.setFillColor(AZUL)
        c.setLineWidth(1.2)
        c.line(xm0, ym, xm1 - 1.5 * mm, ym)
        p = c.beginPath()
        p.moveTo(xm1, ym)
        p.lineTo(xm1 - 2.4 * mm, ym + 1.4 * mm)
        p.lineTo(xm1 - 2.4 * mm, ym - 1.4 * mm)
        p.close()
        c.drawPath(p, stroke=0, fill=1)
        if self.tempo:
            c.setFont(SANS_X, 8.4)
            c.setFillColor(ESCURO)
            c.drawCentredString((xm0 + xm1) / 2, ym + 2.6 * mm, _cortar(c, self.tempo, self.MEIO - 2 * mm,
                                                                         SANS_X, 8.4))
            c.setFont(SANS, 7)
            c.setFillColor(CINZA)
            c.drawCentredString((xm0 + xm1) / 2, ym - 4.4 * mm, "de locação")


class Contadores(Flowable):
    """Linha de quadros com número grande (na cor) e rótulo embaixo; filete superior na cor."""

    ALT = 18.5 * mm
    GAP = 3 * mm

    def __init__(self, quadros):
        super().__init__()
        self.quadros = quadros   # [(valor, rótulo, cor)]

    def wrap(self, *_):
        return LARGURA_UTIL, self.ALT

    def draw(self):
        c, n = self.canv, len(self.quadros)
        w = (LARGURA_UTIL - self.GAP * (n - 1)) / n
        for i, (valor, rotulo, cor) in enumerate(self.quadros):
            x = i * (w + self.GAP)
            c.setFillColor(colors.white if not valor else _clarear(cor, 0.93))
            c.setStrokeColor(LINHA)
            c.setLineWidth(0.6)
            c.roundRect(x, 0, w, self.ALT, 1.8 * mm, stroke=1, fill=1)
            c.setFillColor(cor)
            c.rect(x + 0.3, self.ALT - 1.2 * mm, w - 0.6, 1.0 * mm, stroke=0, fill=1)
            c.setFont(SANS_X, 18)
            c.setFillColor(cor if valor else colors.HexColor("#9AA0AA"))
            c.drawString(x + 3.5 * mm, self.ALT - 9.2 * mm, _num(valor))
            c.setFont(SANS_B, 7)
            c.setFillColor(TEXTO)
            from reportlab.lib.utils import simpleSplit
            ls = simpleSplit(rotulo, SANS_B, 7, w - 6 * mm)[:2]
            for j, l in enumerate(ls):
                c.drawString(x + 3.5 * mm, (2.2 * mm if len(ls) == 1 else 4.4 * mm) + 0.4 * mm - j * 2.9 * mm,
                             _cortar(c, l, w - 5 * mm, SANS_B, 7))


class Legenda(Flowable):
    """Selos (pílula clara com ponto) lado a lado, quebrando linha se precisar."""

    def __init__(self, itens):
        super().__init__()
        self.itens = itens   # [(rótulo, cor)]

    def wrap(self, aw, ah):
        self.pos, x, y = [], 0, 0
        for rot, cor in self.itens:
            w = pdfmetrics.stringWidth(rot, SANS_B, 7.2) + 7 * mm
            if x + w > aw and x:
                x, y = 0, y + 6.4 * mm
            self.pos.append((x, y, w, rot, cor))
            x += w + 2 * mm
        self.h = y + 5.2 * mm
        return aw, self.h

    def draw(self):
        c = self.canv
        for x, y, w, rot, cor in self.pos:
            yb = self.h - y - 5.2 * mm
            c.setFillColor(_clarear(cor))
            c.roundRect(x, yb, w, 5.2 * mm, 2.6 * mm, stroke=0, fill=1)
            c.setFillColor(cor)
            c.circle(x + 2.6 * mm, yb + 2.6 * mm, 0.75 * mm, stroke=0, fill=1)
            c.setFont(SANS_B, 7.2)
            c.drawString(x + 4.4 * mm, yb + 1.8 * mm, rot)


class BlocoAnalise(Flowable):
    """ANÁLISE: rótulo, texto curto da regra e os artigos em "chips" monoespaçados; filete na cor."""

    def __init__(self, texto, artigos, cor):
        super().__init__()
        self.p = Paragraph(texto, estilo_analise)
        self.artigos, self.cor = artigos, cor

    def wrap(self, aw, ah):
        self.aw = aw
        _, self.ph = self.p.wrap(aw - 9 * mm, ah)
        self.h = 6.5 * mm + self.ph + (6.6 * mm if self.artigos else 0) + 2.6 * mm
        return aw, self.h

    def draw(self):
        c, h = self.canv, self.h
        c.setFillColor(FUNDO_CLARO)
        c.roundRect(0, 0, self.aw, h, 1.8 * mm, stroke=0, fill=1)
        c.setFillColor(self.cor)
        c.rect(0, 0, 1.2 * mm, h, stroke=0, fill=1)
        _rotulo(c, 5 * mm, h - 4.6 * mm, "Análise")
        self.p.drawOn(c, 5 * mm, h - 6.5 * mm - self.ph)
        x, y = 5 * mm, 2.6 * mm
        for art in self.artigos:
            w = c.stringWidth(art, MONO, 7) + 4 * mm
            c.setFillColor(colors.white)
            c.setStrokeColor(LINHA)
            c.setLineWidth(0.6)
            c.roundRect(x, y, w, 4.6 * mm, 1 * mm, stroke=1, fill=1)
            c.setFont(MONO, 7)
            c.setFillColor(TEXTO)
            c.drawString(x + 2 * mm, y + 1.5 * mm, art)
            x += w + 2 * mm


COLS = [27 * mm, 0, 0, 43 * mm]   # ITEM | ENTRADA | SAÍDA | PARECER
_resto = LARGURA_UTIL - COLS[0] - COLS[3]
COLS[1], COLS[2] = _resto * 0.52, _resto * 0.48


def _cabecalho_tabela(data_ent, data_sai):
    return [Paragraph("ITEM", estilo_cab),
            Paragraph(f"ENTRADA{' · ' + data_ent if data_ent else ''}", estilo_cab),
            Paragraph(f"SAÍDA{' · ' + data_sai if data_sai else ''}", estilo_cab),
            Paragraph("PARECER", estilo_cab)]


def _celula_parecer(it, cfg):
    k = classe(it)
    g = GRUPO_DA_CLASSE[k]
    txt = (f'<font name="{SANS}" size="6.2" color="#6B6F78">RESPONSÁVEL</font><br/>'
           f'<font color="{g[3]}">{g[2]}</font>')
    if it.get("classificacao_conferida"):
        txt += f'<br/><font name="{SANS}" size="6.6" color="#6B6F78">Conferida na revisão contra a entrada</font>'
    return [Legenda([(CURTO[k], cfg["cor"])]), Spacer(1, 1.4 * mm), Paragraph(txt, estilo_resp)]


def _linha_item(it, cfg, entrada_faxinado):
    num = _txt(it.get("numero"))
    novo = it.get("situacao") == "novo"
    item = f'<font name="{MONO_B}" color="#255EC9" size="7.6">{num}</font><br/>{_txt(it.get("nome"))}'
    if novo:
        item += f'<br/><font name="{SANS_X}" size="6.4" color="#6B6F78">ITEM NOVO</font>'
    if it.get("faxina"):
        ent = {True: "Imóvel entregue faxinado na entrada.", False: "Imóvel não estava faxinado na entrada."}.get(
            entrada_faxinado, "—")
        sai = _txt(it.get("descricao"))
    else:
        ent = _txt(it.get("entrada_texto")) or ("<i>Item não constava na entrada.</i>" if novo else "—")
        sai = _txt(it.get("descricao")) or "—"
        rep = _txt(it.get("reparo"))
        if rep and _sem_acento(rep) not in _sem_acento(it.get("descricao") or ""):
            sai += f'<br/><font name="{SANS}" size="7.6" color="#6B6F78">Reparo: {rep}</font>'
    return [Paragraph(item, estilo_item), Paragraph(ent, estilo_cel_ent), Paragraph(sai, estilo_cel_sai),
            _celula_parecer(it, cfg)]


def _tabela(linhas, cor, com_cabecalho):
    t = Table(linhas, colWidths=COLS, splitInRow=1, repeatRows=1 if com_cabecalho else 0)
    estilo = [
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("LEFTPADDING", (0, 0), (-1, -1), 2.4 * mm), ("RIGHTPADDING", (0, 0), (-1, -1), 2.4 * mm),
        ("TOPPADDING", (0, 0), (-1, -1), 2.2 * mm), ("BOTTOMPADDING", (0, 0), (-1, -1), 2.4 * mm),
    ]
    ini = 0
    if com_cabecalho:
        estilo += [("BACKGROUND", (0, 0), (-1, 0), FUNDO_CLARO), ("TOPPADDING", (0, 0), (-1, 0), 1.6 * mm),
                   ("BOTTOMPADDING", (0, 0), (-1, 0), 1.6 * mm)]
        ini = 1
    estilo.append(("LINEBEFORE", (0, ini), (0, -1), 1.6, cor))
    t.setStyle(TableStyle(estilo))
    return t


def _pares_de_fotos(it, amb_nome, pares, chaves, prontas):
    """Linhas ENTRADA | SAÍDA (pares_por_linha pares por linha). Lado vazio: quadro tracejado na 1ª linha."""
    ent = [(f, n) for f, n in _agrupar(it.get("fotos_entrada") or [])]
    sai = [(f, n) for f, n in _agrupar(it.get("fotos") or [])]
    if not ent and not sai:
        return []
    n = max(len(ent), len(sai))
    cartoes = []
    for i in range(n):
        for lado, rot, vazio in ((ent, "Entrada", "Sem foto na entrada"), (sai, "Saída", "Sem foto na saída")):
            if i < len(lado):
                f, iguais = lado[i]
                cartoes.append((f, iguais, None, chaves[id(f)], rot))
            else:
                cartoes.append(("vazio", vazio) if i == 0 else None)
    col = 2 * pares
    return [LinhaDeFotos(cartoes[i:i + col], "Saída", amb_nome, col, prontas) for i in range(0, len(cartoes), col)]


def _fotos_compactas(it, amb_nome, chaves, prontas, por_lado=2, max_lado=4):
    """Entrada à esquerda e saída à direita (por_lado fotos de cada), até max_lado fotos por lado.
    -> (linhas, sobra_entrada, sobra_saida). Lado sem foto: quadro tracejado na 1ª linha."""
    ent, sai = _agrupar(it.get("fotos_entrada") or []), _agrupar(it.get("fotos") or [])
    if not ent and not sai:
        return [], 0, 0
    sob_e, sob_s = max(len(ent) - max_lado, 0), max(len(sai) - max_lado, 0)
    ent, sai = ent[:max_lado], sai[:max_lado]
    linhas = []
    for r in range(max(-(-len(ent) // por_lado), -(-len(sai) // por_lado), 1)):
        cart = []
        for lado, rot, vazio in ((ent, "Entrada", "Sem foto na entrada"), (sai, "Saída", "Sem foto na saída")):
            parte = lado[r * por_lado:(r + 1) * por_lado]
            cs = [(f, n, None, chaves[id(f)], rot) for f, n in parte]
            if not lado and r == 0:
                cs = [("vazio", vazio)]
            cart += cs + [None] * (por_lado - len(cs))
        linhas.append(LinhaDeFotos(cart, "Saída", amb_nome, 2 * por_lado, prontas))
    return linhas, sob_e, sob_s


def _fotos_usadas(it, max_lado):
    return ([f for f, _ in _agrupar(it.get("fotos_entrada") or [])[:max_lado]]
            + [f for f, _ in _agrupar(it.get("fotos") or [])[:max_lado]])


def _criterios():
    dados = [[Paragraph("CLASSIFICAÇÃO", estilo_cab), Paragraph("REGRA", estilo_cab),
              Paragraph("BASE LEGAL · LEI 8.245/91", estilo_cab)]]
    todas = [(k, JA_CONSTAVA if k == "ja_constava" else CLASSIFICACOES[k])
             for k in ("dano", "faxina", "alteracao", "manutencao", "desgaste", "ja_constava")]
    for k, cfg in todas:
        arts = "<br/>".join(a.replace("Lei 8.245/91, ", "") for a in cfg["artigos"])
        dados.append([Legenda([(CURTO[k], cfg["cor"])]), Paragraph(cfg["regra"], estilo_analise),
                      Paragraph(f'<font name="{MONO}" size="7.2">{arts}</font>', estilo_analise)])
    t = Table(dados, colWidths=[44 * mm, LARGURA_UTIL - 78 * mm, 34 * mm], repeatRows=1)
    t.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, 0), FUNDO_CLARO),
        ("LINEBELOW", (0, 0), (-1, -1), 0.5, LINHA),
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("TOPPADDING", (0, 0), (-1, -1), 1.8 * mm), ("BOTTOMPADDING", (0, 0), (-1, -1), 1.8 * mm),
        ("LEFTPADDING", (0, 0), (-1, -1), 2.4 * mm), ("RIGHTPADDING", (0, 0), (-1, -1), 2.4 * mm),
    ]))
    return t


def gerar_parecer(vistoria: dict, saida, pares_por_linha=2, cache=None, processos=None, fotos_no_pdf=None,
                  max_fotos_lado=4):
    """Gera o parecer comparativo. Mesmo dict de saida_pdf.gerar_saida (+ campos do topo deste módulo)."""
    v = dict(vistoria)
    codigo = v.get("parecer_codigo") or v.get("codigo", "")
    v["codigo"] = codigo
    v["titulo"] = "Parecer comparativo"
    if fotos_no_pdf is None:
        fotos_no_pdf = v.get("fotos_no_pdf", True)
    ambientes = v["ambientes"]
    cont = contagem(v)
    entrada = vistoria.get("entrada") or {}
    d_ent, h_ent, dt_ent = data_hora(entrada.get("data_hora"))
    d_sai, h_sai, dt_sai = data_hora(vistoria.get("data_hora"))
    tempo = v.get("tempo_locacao") or tempo_entre(dt_ent, dt_sai)

    blocos = [(a, apontamentos(a)) for a in ambientes]
    blocos = [(a, lista) for a, lista in blocos if lista]
    compacto = pares_por_linha >= 2
    fotos = []
    if fotos_no_pdf:
        for _, lista in blocos:
            for it in lista:
                if compacto:
                    fotos += _fotos_usadas(it, max_fotos_lado)
                    continue
                fotos += [f for f, _ in _agrupar(it.get("fotos_entrada") or [])]
                fotos += [f for f, _ in _agrupar(it.get("fotos") or [])]
    lado = int(LADO_MAX_PX * 3 / (2 * pares_por_linha))
    por_classe, por_grupo, conferidas = contar_parecer(blocos)
    partes_cab = dict((_sem_acento(r).rstrip("s"), t) for r, t in v.get("partes_cabecalho") or [])
    for papel, chave in (("locatario", "locatario"), ("locador", "locador")):
        if not v.get(chave):
            v[chave] = partes_cab.get(papel) or partes_cab.get(papel + "e") or ""
    chaves, prontas = preparar_fotos(fotos, lado=lado, cache=cache, processos=processos)
    estat = {"fotos_pdf": len(fotos), "apontamentos": cont["apontamentos"], "itens": cont["itens"],
             "conformes": cont["conformes"], "por_classe": por_classe, "por_grupo": por_grupo}

    # 1) título + cartão
    emitido = v.get("emitido_em") or datetime.now().strftime("%d/%m/%Y")
    rot = " · ".join(x for x in ["Imóvel", f"Cód. {v['imovel_codigo']}" if v.get("imovel_codigo") else "",
                                 v.get("tipo_imovel", "")] if x)
    cartao = CartaoDestaque({
        "codigo": codigo, "rotulo_codigo": "Código do parecer", "imovel": _txt(v.get("imovel")),
        "rotulo_imovel": rot,
        "linhas": [
            [("Administradora", _txt(v.get("administradora") or v.get("solicitante")), estilo_destaque),
             ("Locatário", _txt(v.get("locatario")), estilo_destaque),
             ("Locador", _txt(v.get("locador")), estilo_destaque)],
            [("Vistoria de entrada", f'<font name="{MONO_B}">{_txt(entrada.get("codigo")) or "—"}</font>',
              estilo_destaque),
             ("Vistoria de saída", f'<font name="{MONO_B}">{_txt(vistoria.get("codigo")) or "—"}</font>',
              estilo_destaque),
             ("Emitido em", emitido, estilo_destaque)],
        ],
        "numeros": None, "faxinado": None,
        "extras": ([("Contrato", _txt(v["contrato"]))] if v.get("contrato") else [])
                  + ([("Rescisão", f"nº {_txt(v['rescisao_numero'])}")] if v.get("rescisao_numero") else []),
        "fora_local": "",
    })
    sub_ent = " · ".join(x for x in [
        f"{_num(entrada['ambientes'])} ambientes" if entrada.get("ambientes") else "",
        f"{_num(entrada['fotos'])} fotos/vídeos" if entrada.get("fotos") else ""] if x) or "—"
    n_fotos_sai = v.get("total_midias") or sum(
        1 + f.repetidas for a in ambientes for it in a.get("itens", []) for f in (it.get("fotos") or []))
    sub_sai = f"{_num(len(ambientes))} ambientes · {_num(n_fotos_sai)} fotos/vídeos"
    story = [TituloLaudo("Parecer comparativo", "Entrada × Saída", cor=AZUL), cartao, Spacer(1, 5 * mm),
             AntesDepois(("Antes · vistoria de entrada", d_ent, h_ent, sub_ent, entrada.get("codigo", "")),
                         ("Depois · vistoria de saída", d_sai, h_sai, sub_sai, vistoria.get("codigo", "")), tempo),
             Spacer(1, 6 * mm)]

    # 2) resumo
    quadros = [(por_grupo[g[0]], g[1], colors.HexColor(g[3])) for g in GRUPOS
               if g[0] != "classificar" or por_grupo["classificar"]]
    resumo = [TituloSecao("Resumo da análise"), Spacer(1, 2 * mm),
              Contadores([(cont["itens"], "Itens comparados", ESCURO),
                          (cont["conformes"], "Conforme a entrada", VERDE),
                          (cont["apontamentos"], "Apontamentos na saída", ESCURO)]),
              Spacer(1, 2.5 * mm),
              Paragraph("QUEM RESPONDE PELOS APONTAMENTOS", estilo_cab), Spacer(1, 1 * mm),
              Contadores(quadros), Spacer(1, 4 * mm),
              _linha_selo("PARECER", AZUL, _txt(v.get("parecer_geral")) or parecer_automatico(cont, por_grupo),
                          estilo_parecer),
              Spacer(1, 3.5 * mm)]
    leg = [(f"{CURTO[k]} · {_num(por_classe[k])}", cor_da_classe(k))
           for k in ("dano", "faxina", "alteracao", "manutencao", "desgaste", "ja_constava", "") if por_classe[k]]
    if leg:
        resumo += [Legenda(leg), Spacer(1, 2.5 * mm)]
    n_class = cont["apontamentos"] - cont["faxinas"]
    if conferidas and n_class:
        resumo.append(Paragraph(f"Classificação conferida na revisão, contra o laudo de entrada, em "
                                f"{_num(conferidas)} de {_n(n_class, 'apontamento', 'apontamentos')}.", estilo_nota))
    frase = frase_conformes(cont["conformes"], " e não constam neste parecer")
    story += [KeepTogether(resumo), Spacer(1, 6 * mm)]

    # 2b) providências por responsável (o que fazer, antes do detalhe)
    if blocos:
        pre = v.get("pre_orcamento") if isinstance(v.get("pre_orcamento"), dict) else None
        valores = valores_do_pre_orcamento(pre)
        prov = providencias(blocos, valores)
        story += [CondPageBreak(50 * mm), TituloSecao("Providências por responsável"), Spacer(1, 2.5 * mm)]
        story += prov
        fx = v.get("orcamento_fixin") if isinstance(v.get("orcamento_fixin"), dict) else None
        if fx and (fx.get("numero") or fx.get("total") is not None):
            partes_fx = [f"nº {_txt(fx['numero'])}" if fx.get("numero") else "",
                         _txt(fx.get("status")) if fx.get("status") else "",
                         f"<b>total {_brl(fx['total'])}</b>" if fx.get("total") not in (None, "") else ("" if fx.get("status") else "valor em elaboração")]
            story += [_linha_selo("ORÇAMENTO FIXIN", AZUL, "Orçamento da Fixin Reformas para os reparos desta saída: "
                                  + " · ".join(x for x in partes_fx if x) + ". O orçamento cobre todos os reparos "
                                  "pedidos; a divisão por responsável segue a tabela acima.", estilo_prov),
                      Spacer(1, 2.5 * mm)]
        if valores:
            d_pre = data_hora(pre.get("enviado_em"))[0]
            story += [Paragraph(f"Valores do pré-orçamento Fixin Reformas{' enviado em ' + d_pre if d_pre else ''}, "
                                f"pela tabela de preços dos serviços. É uma estimativa para apoiar o acordo: não é "
                                f"cobrança nem orçamento fechado.", estilo_nota), Spacer(1, 1.5 * mm)]
        story += [Paragraph("A indicação do responsável é técnica, pelo que foi constatado nas duas vistorias. A "
                            "análise da causa pode mudar a responsabilidade (Lei 8.245/91, art. 23, IV e V).",
                            estilo_nota), Spacer(1, 6 * mm)]

    # 3) ambientes
    titulo_itens = [TituloSecao("Itens com apontamento na saída"), Spacer(1, 3 * mm)]
    if not blocos:
        story += titulo_itens
        story += [LinhaSelo("CONFORME", VERDE, "<b>Nenhum apontamento na saída:</b> todos os itens foram "
                                               "devolvidos conforme a entrada."), Spacer(1, 6 * mm)]
    for amb, lista in blocos:
        n = len(lista)
        barra = BarraAmbiente(amb["numero"], amb["nome"], f"{n} {'apontamento' if n == 1 else 'apontamentos'}")
        for i, it in enumerate(lista):
            cfg = cfg_parecer(it)
            linhas = ([_cabecalho_tabela(d_ent, d_sai)] if i == 0 else []) + [
                _linha_item(it, cfg, entrada.get("faxinado"))]
            tabela = _tabela(linhas, cfg["cor"], i == 0)
            analise = BlocoAnalise(cfg["regra"], cfg["artigos"], cfg["cor"])
            extras = []
            for ct in _contestacoes_do_item(v, amb, it):
                sit = _txt(ct.get("situacao"))
                extras += [Spacer(1, 1.5 * mm), _linha_selo(
                    "CONTESTADO", colors.HexColor("#B26A00"),
                    f'<b>{_txt(ct.get("parte"))}:</b> {_txt(ct.get("texto"))}'
                    + (f' <b>Resposta da Renova ({sit}):</b> {_txt(ct.get("resposta")) or "—"}' if sit or ct.get(
                        "resposta") else " <b>Aguardando resposta da Renova.</b>"), estilo_prov)]
            sobra = None
            if not fotos_no_pdf:
                fotos_it = []
            elif compacto:
                fotos_it, sob_e, sob_s = _fotos_compactas(it, amb["nome"], chaves, prontas, 2, max_fotos_lado)
                if sob_e or sob_s:
                    ps = [x for x in [f"{_n(sob_e, 'foto', 'fotos')} da entrada" if sob_e else "",
                                      f"{_n(sob_s, 'foto', 'fotos')} da saída" if sob_s else ""] if x]
                    sobra = Paragraph(f"Mais {' e '.join(ps)} deste item no laudo completo.", estilo_nota)
            else:
                fotos_it = _pares_de_fotos(it, amb["nome"], pares_por_linha, chaves, prontas)
            cabeca = [barra, Spacer(1, 2 * mm)] if i == 0 else []
            if titulo_itens:   # o título da seção anda junto do 1º apontamento (não fica sozinho no pé da página)
                cabeca, titulo_itens = titulo_itens + cabeca, None
            story += [CondPageBreak(55 * mm)] + juntos(
                cabeca + [tabela, Spacer(1, 1.5 * mm), analise] + extras + [Spacer(1, 2.5 * mm)] + fotos_it[:1])
            story += fotos_it[1:] + ([sobra] if sobra else []) + [Spacer(1, 4 * mm)]
        story.append(Spacer(1, 3 * mm))
    if blocos and frase:
        story += [LinhaSelo("CONFORME A ENTRADA", VERDE, f"<b>{frase}</b>"), Spacer(1, 7 * mm)]

    story += _bloco_contestacoes(v)

    # 4) medidores e chaves
    bloco = [TituloSecao("Medidores e chaves"), Spacer(1, 2.5 * mm)]
    if v.get("medidores"):
        bloco += [tabela_medidores(v["medidores"]), Spacer(1, 3 * mm)]
    bloco.append(bloco_chaves(v.get("chaves")))
    story += [KeepTogether(bloco), Spacer(1, 7 * mm)]

    # 5) critérios + nota + fecho
    nota = NOTA_PARECER.replace("{ent}", f" ({entrada['codigo']})" if entrada.get("codigo") else "").replace(
        "{sai}", f" ({vistoria['codigo']})" if vistoria.get("codigo") else "")
    story += [KeepTogether([TituloSecao("Critérios do parecer"), Spacer(1, 2 * mm), _criterios()]),
              Spacer(1, 4 * mm), KeepTogether([Paragraph(nota, estilo_nota_final), Spacer(1, 5 * mm), fecho(v)])]
    return construir(saida, v, story, estat, "Parecer")
