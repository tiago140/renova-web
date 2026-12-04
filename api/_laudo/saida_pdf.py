"""PDF da VISTORIA DE SAÍDA da Renova — mesmo visual do laudo de entrada (tools/laudo_pdf.py), com o
corpo reduzido ao que mudou: só os itens alterados/novos e as faxinas, cada um com "ENTRADA: ..." (cinza),
"SAÍDA: ..." e o selo vermelho REPARO NECESSÁRIO com o reparo. O parecer comparativo usa o MESMO dicionário
(tools/parecer_pdf.py -> gerar_parecer).

Ordem do PDF de saída:
1. banner + título/selo SAÍDA (vermelho #B42318) + cartão de destaque (como na entrada; números = ambientes,
   apontamentos, fotos/vídeos, duração; "Vistoria de entrada" nos dados extras);
2. VISUALIZAÇÃO EXTERNA (QR); 3. CONSIDERAÇÕES INICIAIS da saída (materiais, cores, chaves, rescisão);
4. AMBIENTES: só os que têm apontamento ou faxina — barra do ambiente, um quadro por item (nº + nome,
   ENTRADA, SAÍDA, REPARO NECESSÁRIO) e as fotos da saída do item (3 por linha, legenda SAÍDA em vermelho,
   nº "#0001"); com fotos_entrada=True, as fotos da entrada do item vêm em seguida (legenda ENTRADA, verde);
   no fim, "Os outros N itens foram devolvidos conforme a entrada." + ambientes sem apontamentos;
5. MEDIDORES: situação, nº, leitura da entrada × saída e consumo (calculado se não vier) + 2 fotos da saída;
6. CHAVES: entrada × saída — falta em vermelho ("FALTA 1 CHAVE"), igual em verde, a mais em azul;
7. CONSIDERAÇÕES FINAIS (prazo de contestação por extenso, vindo dos dados) + CONTESTAÇÃO (QR) + fecho.

Uso:
    from saida_pdf import gerar_saida
    estat = gerar_saida(vistoria, "saida.pdf", fotos_entrada=False, cache=None, fotos_no_pdf=True)
    # -> {"paginas", "fotos_pdf", "fotos_total" (mídias da saída), "apontamentos", "itens", "conformes"}
    # Foto vem de laudo_pdf (também reexportada aqui: from saida_pdf import Foto)

Formato do dicionário (os campos do cabeçalho são os mesmos de laudo_pdf.gerar_laudo):
    vistoria = {
        "titulo": "Laudo de vistoria de saída", "tipo": "Saída", "codigo": "RV-00003-261025",
        "imovel": "...", "imovel_codigo": "0001", "tipo_imovel": "Casa", "data_hora": "01/10/2026 · 10:00 às 11:05",
        "data_laudo": "01/10/2026", "vistoriador": "...", "solicitante": "Imobiliária ...",
        "prazo_contestacao": 5,                      # dias; vai por extenso nas considerações finais
        "prazo_obs": "corridos, a contar da entrega do laudo",   # opcional
        "metragem": "...", "garantia": "Seguro fiança", "faxinado": None, "duracao": "1h05min", "info": [(rótulo, valor)],
        "link_externo": "https://...", "link_contestacao": "https://...", "cidade_emissao": "Sorocaba",
        "concluida_fora_do_local": {"distancia_m": 1200},       # opcional
        "consideracoes_iniciais": None, "consideracoes_finais": None,   # None = texto padrão; "" omite
        # vistoria de entrada que serviu de base (capa do parecer e dados extras da saída)
        "entrada": {"codigo": "RV-00001-250124", "data_hora": "24/01/2025 14:00", "ambientes": 16,
                    "fotos": 638, "faxinado": True},
        "ambientes": [{
            "numero": 1, "nome": "Sala",
            "faxina": True,                           # faxina necessária (False/None = não)
            "faxina_texto": "Realizar faxina completa no ambiente e em todos os seus itens.",  # ou "texto"
            "fotos_faxina": [Foto, ...],              # opcional
            "itens": [{
                "numero": "1.2", "nome": "Paredes",
                "entrada_texto": "alvenaria com pintura em bom estado ...",   # texto do laudo de entrada
                "situacao": "alterado",              # 'igual' | 'alterado' | 'novo' | '' (= não alterado)
                "descricao": "mancha de umidade ...; fazer pintura",           # texto da saída (motivo + reparo)
                "reparo": "Fazer pintura",           # vazio -> usa a descrição
                "classificacao": "dano",             # dano | desgaste | alteracao | manutencao | faxina | ''
                "artigo": None,                      # opcional: substitui o artigo padrão (str ou lista)
                "analise": None,                     # opcional: substitui o texto da ANÁLISE no parecer
                "fotos": [Foto, ...],                # fotos da saída (Foto de laudo_pdf)
                "videos_lista": [Video, ...],        # vídeos da saída: quadro com ▶ + link/QR (laudo_pdf.quadro_video)
                "fotos_entrada": [Foto, ...],        # fotos do mesmo item na entrada
            }]}],
        "medidores": [{"tipo": "Energia", "ligado": True, "numero": "...", "leitura_entrada": "12345",
                       "leitura_saida": "13020", "consumo": None,   # None = saída − entrada (se numéricas)
                       "unidade": "kWh",                            # padrão: kWh energia, m³ água/gás
                       "fotos": [Foto|imagem, Foto|imagem]},        # fotos da saída (2 obrigatórias)
                      {"tipo": "Gás", "possui": False}],
        "chaves": {"entrada": 4, "saida": 3,         # quantidades; falta é destacada
                   "descricao_entrada": "...", "descricao": "...",   # descrição na saída
                   "com_chaves": True, "motivo": "...",              # com_chaves=False: sem chaves na saída
                   "fotos": [Foto|imagem, ...]},
    }

Apontamento = item com situacao 'alterado' ou 'novo' (o mesmo critério do app: Item.alterado) + uma faxina
por ambiente com faxina=True. Os demais itens contam como "devolvidos conforme a entrada".

REVISTORIA (tipo "Revistoria", laranja #F26B1D): mesmo layout; cada item tem situacao 'aprovado' ou 'reprovado'
(o reparo pedido na saída foi feito?), "entrada_texto" = texto da SAÍDA e "fotos_entrada" = fotos da saída do item.
O quadro mostra SAÍDA (cinza) · REVISTORIA e o selo APROVADO (verde) / REPROVADO (vermelho) com o que falta;
números = ambientes, aprovados, reprovados, fotos; no fim, o selo REVISTORIA APROVADA / REPROVADA.
"rotulo_anterior" troca o rótulo do texto/fotos de origem (padrão "Entrada"; na revistoria "Saída");
"chaves": False omite a seção CHAVES (a revistoria não recolhe chaves).

Classificação (CLASSIFICACOES): dano, desgaste e faxina -> Lei 8.245/91, art. 23, III; alteracao -> art. 23, VI
e art. 36; manutencao -> art. 22 (só estrutura, infiltração, umidade e problemas da construção).
"""
import re
import sys
from datetime import datetime
from pathlib import Path
from xml.sax.saxutils import escape

from reportlab import rl_config
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import mm
from reportlab.lib.utils import simpleSplit
from reportlab.pdfbase import pdfmetrics
from reportlab.platypus import (BaseDocTemplate, CondPageBreak, Flowable, Frame, KeepTogether, PageTemplate,
                                Paragraph, Spacer, Table, TableStyle)

sys.path.insert(0, str(Path(__file__).parent))
from laudo_pdf import (AZUL, BASE, CINZA, ESCURO, FUNDO_CLARO, LADO_MAX_PX,  # noqa: E402
                       LARANJA, LARGURA_UTIL, LINHA, MARGEM, MONO_B, SANS, SANS_B, SANS_X, TEXTO,
                       TOPO, TOPO_P1, VERDE, BarraAmbiente, BlocoLink, CartaoDestaque, FotosMini,
                       LinhaDeFotos, LinhaSelo, TituloLaudo, TituloSecao, _agrupar, _canvas_numerado, _como_foto,
                       _cor_tipo, _data_extenso, _destaques, titulo_exibicao, _dias_prazo, _hex, _nao_possui, _num,
                       _sem_acento, _topo, estilo_cab, estilo_corrido, estilo_def, estilo_fecho,
                       estilo_termo, estilo_texto, preparar_fotos, personalizacao_do, textos_do, usar_tema, TEMA,
                       pagina_assinaturas, valor_medidor, _f)

from laudo_pdf import VERDE_AMBIENTE  # noqa: E402

# Ritmo único na saída/revistoria (Tiago, 28/11/2026): filete da barra → 1º item, fim de um item → próximo item e
# reparo → fotos ficam no mesmo espaço (~5,3 mm, medido no PDF com tools/../t_esp_sai).
RESPIRO_BLOCO_SAIDA = 5.3 * mm
from laudo_pdf import frase_chaves, posse_chaves  # noqa: E402  (mesmo texto das chaves da entrada)
from laudo_pdf import Foto, NUMERO, cartao_contestacao, cartao_fotos, cartoes_da_vistoria, link_fotos  # noqa: E402,F401  (reexportado: from saida_pdf import Foto)
from laudo_pdf import Video, _como_video, cartao_video  # noqa: E402,F401  (vídeos dos apontamentos)

VERMELHO = _cor_tipo("saida")      # #B42318
VERDE_ENTRADA = _cor_tipo("entrada")

# classificação de cada apontamento (base do parecer). regra = texto curto do bloco ANÁLISE.
CLASSIFICACOES = {
    "dano": {
        "rotulo": "Dano · cobrar", "cor": colors.HexColor("#B42318"),
        "artigos": ["Lei 8.245/91, art. 23, III"],
        "regra": "A entrada registrou o item em bom estado e a saída aponta dano que não decorre do uso normal. "
                 "O reparo cabe ao locatário, que deve restituir o imóvel no estado em que o recebeu "
                 "(art. 23, III).",
    },
    "desgaste": {
        "rotulo": "Desgaste natural · não cobrável do locatário", "cor": colors.HexColor("#5B6472"),
        "artigos": ["Lei 8.245/91, art. 23, III"],
        "regra": "Deterioração decorrente do uso normal do imóvel. O art. 23, III, ressalva o desgaste natural "
                 "da obrigação de restituir: não cabe cobrança do locatário.",
    },
    "alteracao": {
        "rotulo": "Alteração · verificar", "cor": colors.HexColor("#B26A00"),
        "artigos": ["Lei 8.245/91, art. 23, VI", "Lei 8.245/91, art. 36"],
        "regra": "Modificação em relação à entrada. Sem consentimento prévio e por escrito do locador, cabe ao "
                 "locatário desfazê-la (art. 23, VI); benfeitorias seguem o art. 36. Verificar se houve "
                 "autorização.",
    },
    "manutencao": {
        "rotulo": "A cargo do locador · estrutura", "cor": colors.HexColor("#255EC9"),
        "artigos": ["Lei 8.245/91, art. 22, I e IV"],
        "regra": "Problema da construção ou da estrutura (infiltração, umidade, trinca estrutural, piso oco). Em "
                 "princípio, cabe ao locador (art. 22, I e IV), salvo se ficar comprovado que foi causado pelo uso "
                 "do locatário (art. 23, V).",
    },
    "faxina": {
        "rotulo": "Faxina", "cor": colors.HexColor("#7A4FC4"),
        "artigos": ["Lei 8.245/91, art. 23, III"],
        "regra": "O imóvel deve ser restituído limpo, no estado em que foi recebido (art. 23, III). A faxina "
                 "fica por conta do locatário.",
    },
}
def ambiente_com_pendencia(itens, revistoria=False):
    """Saída: há pendência quando algum apontamento não é desgaste natural (dano, alteração, manutenção, faxina ou
    ainda sem classificação). Revistoria: quando algum item está reprovado."""
    if revistoria:
        return any(it.get("situacao") == "reprovado" for it in itens)
    return any(it.get("faxina") or _sem_acento(it.get("classificacao") or "") not in ("desgaste", "ja_constava") for it in itens)


def cor_titulo_ambiente(itens, revistoria=False):
    """Vermelho (o do selo "Reprovado") com pendência; verde escuro sem pendência (Tiago, 28/11/2026)."""
    return VERMELHO if ambiente_com_pendencia(itens, revistoria) else VERDE_AMBIENTE


SEM_CLASSIFICACAO = {"rotulo": "A classificar", "cor": CINZA, "artigos": [],
                     "regra": "Apontamento ainda sem classificação: avaliar pelas descrições e fotos de entrada e "
                              "saída."}
# selo do quadro na saída: desgaste e estrutura não são cobrança do locatário.
SELO_SAIDA = {
    "desgaste": ("Desgaste natural · não cobrável do locatário", CLASSIFICACOES["desgaste"]["cor"]),
    # conferidas pelo revisor contra a entrada (rv_classificacoes, 28/11/2026)
    "ja_constava": ("Já constava na entrada · não cobrável do locatário", CLASSIFICACOES["desgaste"]["cor"]),
    "alteracao": ("Alteração · locador verifica", CLASSIFICACOES["alteracao"]["cor"]),
    "manutencao": ("A cargo do locador · estrutura", CLASSIFICACOES["manutencao"]["cor"]),
}
# O app e a Nova escrevem o reparo estrutural como "A cargo do locador: …"; o selo já diz isso.
_PREFIXO_LOCADOR = re.compile(r"^\s*(reparo\s+)?a\s+cargo\s+do\s+locador\s*[:\-–]\s*", re.I)


def reparo_sem_prefixo(reparo):
    """Tira o "A cargo do locador:" do começo do reparo (o selo azul já mostra o responsável)."""
    t = _PREFIXO_LOCADOR.sub("", reparo or "")
    return t[:1].upper() + t[1:] if t else t
FAXINA_PADRAO = "Realizar faxina completa no ambiente e em todos os seus itens."

estilo_entrada = ParagraphStyle("ent", fontName=SANS, fontSize=_f(10.6), leading=_f(14.7), textColor=TEXTO)
estilo_saida = ParagraphStyle("sai", fontName=SANS, fontSize=_f(11.2), leading=_f(15.5), textColor=TEXTO)
estilo_titulo_item = ParagraphStyle("tit", fontName=SANS_X, fontSize=_f(11.6), leading=_f(15.7), textColor=ESCURO)
estilo_reparo = ParagraphStyle("rep", fontName=SANS_X, fontSize=_f(11), leading=_f(14.7), textColor=ESCURO)

CONSIDERACOES_SAIDA = (
    "Este laudo registra as condições do imóvel na devolução, comparadas item a item com a vistoria de "
    "entrada{ref}. Os itens com alteração trazem o reparo necessário e as faxinas são indicadas item a item; os demais foram "
    "devolvidos conforme a entrada. Os reparos devem usar materiais de boa qualidade, mantendo as cores e os acabamentos "
    "do início da locação. Devem ser devolvidas as mesmas chaves recebidas na entrada, inclusive as cópias. A "
    "rescisão do contrato e a entrega das chaves só ocorrem após a conclusão dos reparos descritos neste laudo, "
    "se houver.")
FINAIS_SAIDA = (
    "Em caso de desacordo com os itens apontados, locador e locatário terão <b>{prazo} dias{obs}</b>, para se "
    "manifestar, somente pelo link de contestação deste documento. O laudo demonstra o estado e o funcionamento "
    "geral do imóvel no momento da vistoria, nos termos da Lei nº 8.245/91 (Lei do Inquilinato), art. 22, "
    "inciso V, e art. 23, inciso III; tem caráter estético e de acabamento, sem avaliar estrutura, fundações, "
    "instalações embutidas ou vícios ocultos.")
CONSIDERACOES_REVISTORIA = (
    "Esta revistoria confere, item a item, os reparos pedidos na vistoria de saída{ref}. Cada item recebe "
    "<b>APROVADO</b> (reparo concluído conforme o pedido, com materiais de boa qualidade e as mesmas cores e "
    "acabamentos do início da locação) ou <b>REPROVADO</b> (reparo não feito ou fora do padrão, com o que ainda "
    "falta). Os apontamentos da saída só são liberados quando todos os itens estiverem aprovados.")
SELO_REVISTORIA = {
    "aprovado": ("Aprovado", VERDE, "Reparo concluído conforme o pedido na saída."),
    "reprovado": ("Reprovado", VERMELHO, "Refazer o reparo pedido na saída."),
}
LIBERACAO_SAIDA = (
    "Os apontamentos só serão liberados após revistoria feita por um vistoriador da Renova, que confirma os "
    "reparos em relação à vistoria de entrada; a Renova não se responsabiliza por liberação feita sem essa "
    "análise.")


# ---------------------------------------------------------------- dados

_TAGS = re.compile(r"&lt;(/?)(b|i|br\s*/?)&gt;")


def _txt(t):
    """Texto do app -> seguro para Paragraph (escapa &, <, >; mantém <b>, <i> e <br/>)."""
    t = escape(str(t or "").strip())
    return _TAGS.sub(lambda m: f"<{m.group(1)}{m.group(2)}>", t)


def classificacao(item):
    """Configuração da classificação do item (rótulo, cor, artigos, regra), com overrides do item."""
    base = CLASSIFICACOES.get(_sem_acento(item.get("classificacao") or ""), SEM_CLASSIFICACAO)
    c = dict(base)
    art = item.get("artigo")
    if art:
        c["artigos"] = [art] if isinstance(art, str) else list(art)
    if item.get("analise"):
        c["regra"] = item["analise"]
    return c


def eh_apontamento(item):
    """Saída: alterado/novo. Revistoria: todo item conferido (aprovado ou reprovado) entra no laudo.
    Item sem marcação mas com texto na saída (laudo montado no painel) também é pendência: o texto descreve o que
    tem de ser feito (Tiago, 04/12/2026)."""
    sit = item.get("situacao") or ""
    if sit in ("alterado", "novo", "aprovado", "reprovado"):
        return True
    return sit == "" and not item.get("faxina") and bool(str(item.get("descricao") or "").strip())


FRASE_ANTIGA = ("Constam apenas os itens com alteração e as faxinas necessárias; os demais foram devolvidos "
                "conforme a entrada.")
FRASE_NOVA = ("Os itens com alteração trazem o reparo necessário e as faxinas são indicadas item a item; os demais "
              "foram devolvidos conforme a entrada.")


def frase_atual(texto):
    """Texto das considerações já salvo com a frase antiga ("constam apenas…") passa a usar a nova: desde 01/12/2026 a
    versão completa traz também os itens sem pendência."""
    return str(texto or "").replace(FRASE_ANTIGA, FRASE_NOVA)


# Faxina item a item (Tiago, 01/12/2026): o vistoriador marca a faxina no item (reparo "Fazer faxina" ou classificação
# faxina) ou no ambiente inteiro (caixa "Faxina necessária"). No item, o laudo diz "Realizar limpeza".
LIMPEZA_ITEM = "Realizar limpeza"
_FAX_RE = re.compile(r"faxin|limpeza|limpar|higieniz")
_FAX_GENERICO = {"", "fazer faxina", "faxina", "fazer limpeza", "limpeza", "realizar limpeza", "realizar faxina",
                 "fazer a faxina", "fazer a limpeza"}
SELO_FAXINA = ("Faxina necessária", ESCURO)
SELO_CONFORME = ("Conforme a entrada", VERDE)


def eh_faxina_item(item):
    """Apontamento de saída cujo reparo é faxina (não vale para a faxina do ambiente nem para a revistoria)."""
    if item.get("faxina") or (item.get("situacao") or "") not in ("alterado", "novo"):
        return False
    if _sem_acento(item.get("classificacao") or "") == "faxina":
        return True
    return bool(_FAX_RE.search(_sem_acento(item.get("reparo") or "")))


def texto_faxina_item(item):
    """"Realizar limpeza", ou o reparo escrito pelo vistoriador quando ele detalhou a limpeza."""
    r = str(item.get("reparo") or "").strip()
    return LIMPEZA_ITEM if _sem_acento(r).rstrip(".") in _FAX_GENERICO else r


def eh_conforme(item):
    """Item conferido e sem alteração (devolvido conforme a entrada): só aparece na versão completa.
    Só vale para o item marcado "igual"; item sem marcação não é conforme (Tiago, 04/12/2026)."""
    return not item.get("faxina") and (item.get("situacao") or "") == "igual"


def nao_conferido(item):
    """Item da saída sem nenhuma marcação (nem igual nem alterado): não foi comparado com a entrada."""
    return not item.get("faxina") and not eh_apontamento(item) and (item.get("situacao") or "") != "igual"


SELO_NAO_CONFERIDO = ("Sem comparação com a entrada", CINZA)


def itens_do_ambiente(amb, completo=False):
    """Só reparos: os apontamentos. Completo: primeiro o que tem de ser feito (reparos e faxina), depois o que está
    bom (conforme a entrada) — Tiago, 04/12/2026."""
    if not completo:
        return apontamentos(amb)
    return (apontamentos(amb) + [it for it in amb.get("itens", []) if eh_conforme(it)]
            + [it for it in amb.get("itens", []) if nao_conferido(it)])


def apontamentos(amb):
    """Itens alterados/novos do ambiente + a faxina (pseudo-item com classificacao 'faxina') no fim."""
    lista = [it for it in amb.get("itens", []) if eh_apontamento(it)]
    if amb.get("faxina"):
        texto = amb.get("faxina_texto") or amb.get("texto") or FAXINA_PADRAO
        lista.append({"numero": str(amb.get("numero", "")), "nome": "Faxina", "faxina": True,
                      "situacao": "alterado", "classificacao": "faxina", "descricao": texto, "reparo": texto,
                      "fotos": list(amb.get("fotos_faxina") or []), "fotos_entrada": []})
    return lista


# Lista de reparos no fim do laudo de saída, por responsável (Tiago, 26/11/2026). A indicação vem da classificação
# do item; sem classificação, o reparo do apontamento é do locatário (o selo vermelho REPARO NECESSÁRIO).
GRUPOS_REPAROS = [
    ("locatario", "Reparos indicados ao locatário", "art. 23, III e V", "#B42318"),
    ("locador", "Reparos indicados ao locador · estrutura", "art. 22, I e IV", "#255EC9"),
    ("desgaste", "Desgaste natural · não cobrável do locatário", "art. 23, III", "#5B6472"),
]
NOTA_REPAROS = ("A indicação do responsável é técnica, feita pelo que foi constatado na vistoria. Ela não substitui a "
                "análise da causa, que pode mudar a responsabilidade (por exemplo, dano agravado por falta de "
                "comunicação ao locador, Lei 8.245/91, art. 23, IV).")


def grupo_do_reparo(item):
    c = _sem_acento(item.get("classificacao") or "")
    # "já constava na entrada" (conferido pelo revisor, 28/11/2026) também não se cobra do locatário: fica com o desgaste
    return "locador" if c == "manutencao" else "desgaste" if c in ("desgaste", "ja_constava") else "locatario"


def reparos_por_responsavel(ambientes):
    """{"locatario"|"locador"|"desgaste": [{"numero", "ambiente", "item", "reparo"}]} dos apontamentos da saída."""
    grupos = {g[0]: [] for g in GRUPOS_REPAROS}
    for amb in ambientes:
        for it in apontamentos(amb):
            if it.get("faxina"):
                rep = it.get("descricao") or FAXINA_PADRAO
            else:
                rep = it.get("reparo") or it.get("descricao") or "Fazer reparo"
            g = grupo_do_reparo(it)
            if g == "locador":
                rep = reparo_sem_prefixo(rep) or "Avaliar e reparar"
            grupos[g].append({"numero": "—" if it.get("faxina") else str(it.get("numero") or ""), "ambiente": amb.get("nome") or "",
                              "item": "Faxina" if it.get("faxina") else (it.get("nome") or ""), "reparo": rep})
    return grupos


estilo_lrep_tit = ParagraphStyle("lrept", fontName=SANS_X, fontSize=_f(10.6), leading=_f(14), textColor=ESCURO)
estilo_lrep = ParagraphStyle("lrep", fontName=SANS, fontSize=_f(10), leading=_f(13.6), textColor=TEXTO)
estilo_lrep_loc = ParagraphStyle("lrepl", fontName=SANS_B, fontSize=_f(10), leading=_f(13.2), textColor=ESCURO)


def bloco_reparos_por_responsavel(ambientes):
    grupos = reparos_por_responsavel(ambientes)
    if not any(grupos.values()):
        return []
    story = [CondPageBreak(60 * mm), TituloSecao("Reparos por responsável"), Spacer(1, 2 * mm)]
    for chave, titulo, artigos, cor in GRUPOS_REPAROS:
        ls = grupos[chave]
        if not ls:
            continue
        c = colors.HexColor(cor)
        cab = Paragraph(f'<font color="{cor}">{escape(titulo)}</font> '
                        f'<font name="{SANS}" size="{_f(9)}" color="#5B6472">({artigos}) · {len(ls)}</font>',
                        estilo_lrep_tit)
        dados = [[Paragraph("Nº", estilo_cab), Paragraph("AMBIENTE · ITEM", estilo_cab), Paragraph("REPARO", estilo_cab)]]
        for r in ls:
            dados.append([Paragraph(f'<font name="{MONO_B}">{escape(r["numero"])}</font>', estilo_lrep),
                          Paragraph(f'{escape(r["ambiente"])} · {escape(r["item"])}', estilo_lrep_loc),
                          Paragraph(escape(r["reparo"]), estilo_lrep)])
        t = Table(dados, colWidths=[14 * mm, 62 * mm, LARGURA_UTIL - 76 * mm], repeatRows=1)
        t.setStyle(TableStyle([
            ("LINEBELOW", (0, 0), (-1, -1), 0.5, LINHA),
            ("LINEBEFORE", (0, 0), (0, -1), 1.6, c),
            ("VALIGN", (0, 0), (-1, -1), "TOP"),
            ("TOPPADDING", (0, 0), (-1, -1), 1.6 * mm), ("BOTTOMPADDING", (0, 0), (-1, -1), 1.6 * mm),
            ("LEFTPADDING", (0, 0), (-1, -1), 2.4 * mm), ("RIGHTPADDING", (0, 0), (-1, -1), 2.4 * mm),
        ]))
        story += [KeepTogether([cab, Spacer(1, 1.5 * mm), t]), Spacer(1, 4 * mm)]
    story += [Paragraph(NOTA_REPAROS, estilo_texto), Spacer(1, 6 * mm)]
    return story


def contagem(vistoria):
    """{"itens", "apontamentos" (com faxinas), "alterados", "faxinas", "conformes", "por_classe": {chave: n}}."""
    itens = sum(len(a.get("itens", [])) for a in vistoria["ambientes"])
    por = {k: 0 for k in CLASSIFICACOES}
    por[""] = 0
    alterados = faxinas = 0
    for a in vistoria["ambientes"]:
        for it in apontamentos(a):
            k = _sem_acento(it.get("classificacao") or "")
            k = "desgaste" if k == "ja_constava" else k
            por[k if k in por else ""] += 1
            if it.get("faxina"):
                faxinas += 1
            else:
                alterados += 1
    # conformes: só os marcados "igual" (item sem marcação e sem texto não conta como conforme — 04/12/2026)
    conformes = sum(1 for a in vistoria["ambientes"] for it in a.get("itens", []) if eh_conforme(it))
    nao_conf = sum(1 for a in vistoria["ambientes"] for it in a.get("itens", []) if nao_conferido(it))
    return {"itens": itens, "apontamentos": alterados + faxinas, "alterados": alterados, "faxinas": faxinas,
            "conformes": conformes, "nao_conferidos": nao_conf, "por_classe": por}


def frase_conformes(n, sufixo=""):
    if n <= 0:
        return ""
    return (f"O outro item foi devolvido conforme a entrada{sufixo}." if n == 1
            else f"Os outros {_num(n)} itens foram devolvidos conforme a entrada{sufixo}.")


_DATA = re.compile(r"(\d{1,2})/(\d{1,2})/(\d{4})")
_HORA = re.compile(r"(\d{1,2}):(\d{2})")


def data_hora(texto):
    """"01/10/2026 · 10:00 às 11:05" -> ("01/10/2026", "10:00", datetime|None)."""
    texto = str(texto or "")
    d, h = _DATA.search(texto), _HORA.search(texto)
    dt = None
    if d:
        try:
            dt = datetime(int(d.group(3)), int(d.group(2)), int(d.group(1)))
        except ValueError:
            dt = None
    return (d.group(0) if d else "", h.group(0) if h else "", dt)


def tempo_entre(d1, d2):
    """Duração legível entre duas datas: "1 ano e 8 meses", "8 meses", "20 dias"."""
    if not d1 or not d2 or d2 < d1:
        return ""
    meses = (d2.year - d1.year) * 12 + d2.month - d1.month - (d2.day < d1.day)
    if meses <= 0:
        dias = (d2 - d1).days
        return f"{dias} {'dia' if dias == 1 else 'dias'}"
    anos, meses = divmod(meses, 12)
    partes = []
    if anos:
        partes.append(f"{anos} {'ano' if anos == 1 else 'anos'}")
    if meses:
        partes.append(f"{meses} {'mês' if meses == 1 else 'meses'}")
    return " e ".join(partes)


def _numero(texto):
    """Leitura "12.345,6 kWh" / "00321" -> float (None se ilegível)."""
    s = str(texto or "").strip()
    m = re.search(r"\d[\d.,]*", s)
    if not m:
        return None
    v = m.group(0)
    if "," in v:
        v = v.replace(".", "").replace(",", ".")
    elif v.count(".") > 1 or re.fullmatch(r"\d{1,3}(\.\d{3})+", v):
        v = v.replace(".", "")
    try:
        return float(v)
    except ValueError:
        return None


def _unidade(m):
    if m.get("unidade"):
        return m["unidade"]
    return "kWh" if _sem_acento(m.get("tipo", "")).startswith("energ") else "m³"


def consumo(m):
    """Consumo informado ou saída − entrada (texto com unidade); "" se não der para calcular."""
    if m.get("consumo") not in (None, ""):
        return str(m["consumo"])
    a, b = _numero(m.get("leitura_entrada")), _numero(m.get("leitura_saida"))
    if a is None or b is None:
        return ""
    v = b - a
    txt = f"{v:,.0f}" if float(v).is_integer() else f"{v:,.2f}"
    return txt.replace(",", "X").replace(".", ",").replace("X", ".") + f" {_unidade(m)}"


def _clarear(cor, f=0.88):
    return colors.Color(cor.red + (1 - cor.red) * f, cor.green + (1 - cor.green) * f,
                        cor.blue + (1 - cor.blue) * f)


# ---------------------------------------------------------------- flowables

class Selo(Flowable):
    """Pílula colorida. solido=True: fundo na cor, letra branca em caixa alta; solido=False: fundo claro,
    ponto e letra na cor (selo do parecer). Com `texto`, o parágrafo vem à direita (REPARO NECESSÁRIO + reparo).
    Quebra o rótulo em linhas se a largura disponível for pequena (célula de tabela)."""

    TAM = _f(10.5)

    def __init__(self, selo, cor, texto=None, solido=True, estilo=None, ok=False):
        super().__init__()
        self.ok = ok   # selo positivo (conforme, aprovado): ✓ no círculo em vez do "!" (Tiago, 03/12/2026)
        self.selo = selo.upper()
        self.cor, self.solido = cor, solido
        self.p = Paragraph(texto, estilo or estilo_reparo) if texto else None

    def _pad(self):
        return (2.6 * mm, 2.6 * mm) if self.solido else (6 * mm, 1 * mm)   # esquerda (com o "!"), direita

    def wrap(self, aw, ah):
        pe, pd = self._pad()
        fonte = SANS_X
        lim = (aw * 0.66 if self.p else aw) - pe - pd - 0.5 * len(self.selo)
        self.linhas = simpleSplit(self.selo, fonte, self.TAM, max(lim, 10 * mm)) or [""]
        esp = 0.5   # charSpace
        self.sw = max(pdfmetrics.stringWidth(x, fonte, self.TAM) + esp * len(x) for x in self.linhas) + pe + pd
        self.sh = len(self.linhas) * self.TAM * 1.18 + 2.4 * mm
        self.h, self.aw = self.sh, aw
        if self.p:
            _, self.ph = self.p.wrap(aw - self.sw - 2.5 * mm, ah)
            self.h = max(self.sh, self.ph)
        return (aw if self.p else self.sw), self.h

    def draw(self):
        c = self.canv
        pe, _ = self._pad()
        y0 = self.h - self.sh
        if self.solido:
            c.setFillColor(self.cor)
            c.roundRect(0, y0, self.sw, self.sh, min(self.sh / 2, 2.6 * mm), stroke=0, fill=1)
        fonte = SANS_X
        c.setFont(fonte, self.TAM)
        c.setFillColor(colors.white if self.solido else self.cor)
        lh = self.TAM * 1.18
        topo = y0 + self.sh - 1.2 * mm - self.TAM * 0.92
        if not self.solido:   # círculo com "!" na cor do selo
            cy = topo + self.TAM * 0.33
            c.circle(2.2 * mm, cy, 2 * mm, stroke=0, fill=1)
            c.setFillColor(colors.white)
            if self.ok:
                c.setStrokeColor(colors.white)
                c.setLineWidth(0.9)
                c.setLineCap(1)
                c.setLineJoin(1)
                c.lines([(1.25 * mm, cy, 1.95 * mm, cy - 0.75 * mm), (1.95 * mm, cy - 0.75 * mm, 3.2 * mm, cy + 0.8 * mm)])
            else:
                c.setFont(SANS_X, 9)
                c.drawCentredString(2.2 * mm, cy - 1.15 * mm, "!")
            c.setFillColor(self.cor)
            c.setFont(fonte, self.TAM)
        for i, linha in enumerate(self.linhas):
            c.drawString(pe, topo - i * lh, linha, charSpace=0.5)
        if self.p:
            y = 0 if self.ph >= self.sh else (self.sh - self.ph) / 2   # curto: centrado na pílula
            self.p.drawOn(c, self.sw + 2.5 * mm, y)


def _quadro_item(it, cor_tipo, rot_ant="Entrada", rot_atual="Saída", mostrar_anterior=True, cor_num=None,
                 conforme=False):
    """Quadro do apontamento na saída: nº + nome, ENTRADA (cinza), SAÍDA e REPARO NECESSÁRIO (vermelho;
    desgaste natural em cinza e estrutura do locador em azul). Revistoria: SAÍDA (cinza), REVISTORIA e o selo
    APROVADO (verde) / REPROVADO (vermelho)."""
    num = it.get("numero", "")
    novo = it.get("situacao") == "novo"
    rev = SELO_REVISTORIA.get(it.get("situacao") or "")
    titulo = (f'<font name="{MONO_B}" color="{_hex(cor_num or NUMERO)}" size="{_f(12)}">{_txt(num)}</font>&nbsp;&nbsp;'
              f'<b>{_txt(it.get("nome"))}</b>')
    if novo:
        titulo += f'&nbsp;&nbsp;<font name="{SANS_X}" size="{_f(6.8)}" color="{_hex(CINZA)}">ITEM NOVO</font>'
    linhas = [[Paragraph(titulo, estilo_titulo_item)]]
    ant = rot_ant.lower()
    if it.get("faxina") or conforme:   # conforme sem texto da entrada: nada de "sem descrição na entrada"
        ent = it.get("entrada_texto") or ""
    else:
        ent = it.get("entrada_texto") or (f"item não constava na {ant}." if novo else f"sem descrição na {ant}.")
    _n = lambda x: " ".join(_sem_acento(str(x or "")).lower().replace(".", " ").replace(",", " ").split())
    if conforme and _n(ent) == _n(it.get("descricao")):
        ent = ""   # item sem pendência com o mesmo texto da entrada: não repete
    if ent and mostrar_anterior:
        linhas.append([Paragraph(f'<font name="{SANS_X}" size="{_f(8.6)}">{_txt(rot_ant.upper())}:</font>&nbsp;'
                                 f'{_txt(ent)}', estilo_entrada)])
    # Item conforme sem texto na saída: sem a linha "SAÍDA: —" (Tiago, 03/12/2026); fica só o selo verde.
    if not it.get("faxina") and (not rev or it.get("descricao")) and not (conforme and not it.get("descricao")):
        linhas.append([Paragraph(f'<font name="{SANS_X}" size="{_f(8.8)}" color="{_hex(ESCURO)}">'
                                 f'{_txt(rot_atual.upper())}:</font>&nbsp;{_txt(it.get("descricao")) or "—"}',
                                 estilo_saida)])
    if conforme:
        selo, cor = SELO_CONFORME
        reparo = ""
    elif rev:
        selo, cor, padrao = rev
        reparo = it.get("reparo") or padrao
    elif it.get("faxina"):
        selo, cor = SELO_FAXINA
        reparo = it.get("reparo") or it.get("descricao") or FAXINA_PADRAO
    elif eh_faxina_item(it):
        selo, cor = SELO_FAXINA
        reparo = texto_faxina_item(it)
    else:
        reparo = it.get("reparo") or it.get("descricao") or "Fazer reparo"
        selo, cor = SELO_SAIDA.get(_sem_acento(it.get("classificacao") or ""), ("Reparo necessário", VERMELHO))
        if _sem_acento(it.get("classificacao") or "") == "manutencao":
            reparo = reparo_sem_prefixo(reparo) or "Avaliar e reparar"
    # Sem redundância (Tiago, 01/12/2026): quando o reparo repete o texto da saída, fica só o selo
    # ("Reparo necessário") depois da descrição; o texto não é impresso duas vezes.
    repetido = conforme or (not rev and not it.get("faxina") and _n(reparo) == _n(it.get("descricao")))
    if conforme and nao_conferido(it):
        selo, cor = SELO_NAO_CONFERIDO
    linhas.append([Selo(selo, cor, None if repetido else _txt(reparo), solido=False,
                        ok=(conforme and eh_conforme(it)) or (it.get("situacao") == "aprovado"))])
    t = Table(linhas, colWidths=[LARGURA_UTIL], splitInRow=1)
    t.setStyle(TableStyle([
        ("LINEBELOW", (0, -1), (-1, -1), 0, colors.white),
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("LEFTPADDING", (0, 0), (-1, -1), 0), ("RIGHTPADDING", (0, 0), (-1, -1), 0),
        ("TOPPADDING", (0, 0), (-1, -1), 0.9 * mm), ("BOTTOMPADDING", (0, 0), (-1, -1), 0.9 * mm),
        # ritmo único (28/11/2026): sem folga extra no topo do quadro; o espaço entre blocos fica nos Spacers do ambiente
        ("TOPPADDING", (0, 0), (-1, 0), 0.5 * mm), ("BOTTOMPADDING", (0, -1), (-1, -1), 2.6 * mm),
        ("TOPPADDING", (0, -1), (-1, -1), 1.6 * mm),
    ]))
    return t


def tabela_medidores(medidores):
    """MEDIDOR | SITUAÇÃO | Nº | ENTRADA | SAÍDA | CONSUMO (consumo em negrito; negativo/ilegível = —)."""
    dados = [[Paragraph(x, estilo_cab) for x in ("MEDIDOR", "SITUAÇÃO", "Nº DO MEDIDOR", "LEITURA ENTRADA",
                                                  "LEITURA SAÍDA", "CONSUMO")]]
    for m in medidores:
        tipo = str(m.get("tipo", ""))
        if _nao_possui(m):
            dados.append([Paragraph(tipo.upper(), estilo_termo),
                          Paragraph(f'<font name="{SANS_X}" color="{_hex(CINZA)}">NÃO POSSUI</font>', estilo_def)]
                         + [Paragraph("—", estilo_def)] * 4)
            continue
        masc = _sem_acento(tipo).startswith("gas")
        lig = m.get("ligado")
        if lig is None:
            sit, cor = "NÃO INFORMADO", "#6B6F78"
        else:
            sit = ("LIGADO" if masc else "LIGADA") if lig else ("DESLIGADO" if masc else "DESLIGADA")
            cor = _hex(VERDE if lig else LARANJA)
        cons = consumo(m)
        if cons.startswith("-"):
            cons_p = f'<font name="{SANS_X}" color="{_hex(LARANJA)}">VERIFICAR</font> <font size="{_f(7)}">({cons})</font>'
        else:
            cons_p = f'<font name="{MONO_B}">{cons or "—"}</font>'

        def mono(v, feminino=True):
            return Paragraph(valor_medidor(_txt(v), feminino), estilo_def)
        dados.append([Paragraph(tipo.upper(), estilo_termo),
                      Paragraph(f'<font name="{SANS_X}" color="{cor}">{sit}</font>', estilo_def),
                      mono(m.get("numero"), False), mono(m.get("leitura_entrada")),
                      mono(m.get("leitura_saida") or m.get("leitura")), Paragraph(cons_p, estilo_def)])
    larg = [22 * mm, 31 * mm, 32 * mm, 32 * mm, 32 * mm]   # SITUAÇÃO cabe "NÃO POSSUI" numa linha
    larg.append(LARGURA_UTIL - sum(larg))
    t = Table(dados, colWidths=larg, repeatRows=1)
    t.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, 0), FUNDO_CLARO),
        # medidores sem linhas (Tiago, 27/11/2026)
        ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
        ("TOPPADDING", (0, 0), (-1, -1), 1.8 * mm), ("BOTTOMPADDING", (0, 0), (-1, -1), 1.8 * mm),
        ("LEFTPADDING", (0, 0), (-1, -1), 2.2 * mm), ("RIGHTPADDING", (0, 0), (-1, -1), 2.2 * mm),
    ]))
    return t


def _qtd_chaves(n):
    return f"{n} {'chave' if n == 1 else 'chaves'}"


def bloco_chaves(chaves):
    """Linha com selo: CONFORME (verde) / FALTA N CHAVE(S) (vermelho) / N A MAIS (azul) / SEM CHAVES. A quantidade de
    cada lado é a escrita na descrição (frase_chaves/quantidade_chaves, as mesmas da entrada). "Onde estão" só sai
    quando é uma opção de posse (posse_chaves: "Chaves em posse do locatário"); texto livre não sai
    no laudo (Tiago, 30/10/2026)."""
    if not chaves:
        return LinhaSelo("NÃO INFORMADO", CINZA, "A informação sobre as chaves é obrigatória em toda vistoria.")
    ent, sai = chaves.get("entrada"), chaves.get("saida")
    de, ds = _txt(chaves.get("descricao_entrada")), _txt(chaves.get("descricao"))
    txt_ent = (f"Na entrada, {frase_chaves(ent, de)}" if (ent is not None or de) else "Na entrada, não informada")
    if chaves.get("com_chaves") is False:
        motivo = _txt(chaves.get("motivo")) or "não informado"
        posse = posse_chaves(motivo)
        if posse:   # "Com o locatário" -> "chaves em posse do locatário" (Tiago, 13/11/2026)
            motivo = f"chaves em posse {posse}"
        return LinhaSelo("SEM CHAVES", VERMELHO, f"{txt_ent}. <b>Na saída, sem chaves</b> — motivo: {motivo}.")
    txt_sai = f"na saída, {frase_chaves(sai, ds)}" if (sai is not None or ds) else "na saída, não informada"
    posse = posse_chaves(chaves.get("onde"))
    if posse:       # com quem ficaram as chaves na saída: "Chaves em posse do locatário."
        txt_sai += f". Chaves em posse {posse}"
    if ent is None or sai is None:
        return LinhaSelo("", TEXTO, f"{txt_ent} · {txt_sai}.")
    dif = sai - ent
    if dif < 0:
        falta = -dif
        selo = f"FALTA{'M' if falta > 1 else ''} {_qtd_chaves(falta).upper()}"
        return LinhaSelo(selo, VERMELHO, f'{txt_ent} · {txt_sai}. <font color="{_hex(VERMELHO)}"><b>'
                                         f'Falta{"m" if falta > 1 else ""} {_qtd_chaves(falta)}</b></font>: devem '
                                         "ser devolvidas as mesmas chaves recebidas, inclusive as cópias.")
    if dif > 0:
        return LinhaSelo(f"{dif} A MAIS", AZUL, f"{txt_ent} · {txt_sai}. Foram devolvidas {_qtd_chaves(dif)} "
                                                "a mais que na entrada.")
    return LinhaSelo("CONFORME", VERDE, f"{txt_ent} · {txt_sai}. Mesma quantidade da entrada.")


COR_FAXINA = CLASSIFICACOES["faxina"]["cor"]


def faxinas_do_laudo(ambientes):
    """([(ambiente, texto)], [(ambiente, item, texto)]): faxinas de ambiente inteiro e faxinas marcadas no item."""
    de_amb, de_item = [], []
    for amb in ambientes:
        for it in apontamentos(amb):
            if it.get("faxina"):
                de_amb.append((amb, it.get("descricao") or FAXINA_PADRAO))
            elif eh_faxina_item(it):
                de_item.append((amb, it, texto_faxina_item(it)))
    return de_amb, de_item


def resumo_faxinas(n_amb, n_itens):
    return " · ".join(p for p in [f"{n_amb} {'ambiente' if n_amb == 1 else 'ambientes'}" if n_amb else "",
                                  f"{n_itens} {'item' if n_itens == 1 else 'itens'}" if n_itens else ""] if p)


def _quadro_faxinas(faxinas, cor_tipo, itens_fax=()):
    """Um quadro só para as faxinas: "Realizar faxina completa ... em N ambientes:" + lista numerada em colunas
    (em vez de um bloco repetido por ambiente). Textos diferentes viram grupos separados."""
    grupos = {}
    for amb, texto in faxinas:
        grupos.setdefault(texto, []).append(amb)
    barra = BarraAmbiente("—", "Faxina", resumo_faxinas(len(faxinas), len(itens_fax)), cor=COR_FAXINA)
    corpo = []
    # item a item: "6.5 Piso · Banheiro" (um grupo por texto; "Realizar limpeza" é o padrão)
    grupos_it = {}
    for amb, it, texto in itens_fax:
        grupos_it.setdefault(texto, []).append((amb, it))
    blocos_fax = [(texto, [Paragraph(f'<font name="{MONO_B}" color="{_hex(NUMERO)}">{str(a.get("numero", "")).zfill(2)}'
                                     f'</font>&nbsp;&nbsp;{_txt(a.get("nome"))}', estilo_saida) for a in ambs], 3)
                  for texto, ambs in grupos.items()]
    blocos_fax += [(texto, [Paragraph(f'<font name="{MONO_B}" color="{_hex(NUMERO)}">{_txt(it.get("numero", ""))}'
                                      f'</font>&nbsp;&nbsp;{_txt(it.get("nome"))} · {_txt(a.get("nome"))}', estilo_saida)
                            for a, it in pares], 2) for texto, pares in grupos_it.items()]
    for texto, cel, ncol in blocos_fax:
        corpo.append(Selo("Faxina necessária", ESCURO, _txt(texto), solido=False))
        while len(cel) % ncol:
            cel.append("")
        lc = (LARGURA_UTIL - 8 * mm) / ncol
        t = Table([cel[i:i + ncol] for i in range(0, len(cel), ncol)], colWidths=[lc] * ncol)
        t.setStyle(TableStyle([("LEFTPADDING", (0, 0), (-1, -1), 0), ("RIGHTPADDING", (0, 0), (-1, -1), 2 * mm),
                               ("TOPPADDING", (0, 0), (-1, -1), 0.6 * mm),
                               ("BOTTOMPADDING", (0, 0), (-1, -1), 0.6 * mm)]))
        corpo += [Spacer(1, 1.6 * mm), t, Spacer(1, 1.2 * mm)]
    quadro = Table([[x] for x in corpo], colWidths=[LARGURA_UTIL])
    quadro.setStyle(TableStyle([
        ("LINEBELOW", (0, -1), (-1, -1), 0, colors.white),
        ("LEFTPADDING", (0, 0), (-1, -1), 0), ("RIGHTPADDING", (0, 0), (-1, -1), 0),
        ("TOPPADDING", (0, 0), (-1, -1), 0), ("BOTTOMPADDING", (0, 0), (-1, -1), 0),
        ("TOPPADDING", (0, 0), (-1, 0), 2.6 * mm), ("BOTTOMPADDING", (0, -1), (-1, -1), 1.6 * mm)]))
    return juntos([barra, Spacer(1, 2.5 * mm), quadro], minimo=40 * mm)


# ---------------------------------------------------------------- documento

ALTURA_FRAME = A4[1] - TOPO - BASE


def juntos(flowables, minimo=45 * mm):
    """KeepTogether quando o grupo cabe numa página; grupo gigante (texto enorme, muitas fotos) corre livre
    depois de um CondPageBreak — KeepTogether maior que a página deixaria o título sozinho numa página."""
    h = sum(f.wrap(LARGURA_UTIL, ALTURA_FRAME)[1] for f in flowables)
    if h <= ALTURA_FRAME * 0.85:
        return [KeepTogether(flowables)]
    return [CondPageBreak(minimo)] + list(flowables)


def construir(saida, vistoria, story, estat, rotulo="Laudo"):
    """Monta o PDF com o banner na 1ª página, faixa nas demais e rodapé "<rotulo> <código> · Página X de Y"."""
    primeira, demais = _topo(vistoria)
    doc = BaseDocTemplate(saida, pagesize=A4, leftMargin=MARGEM, rightMargin=MARGEM,
                          title=f"{titulo_exibicao(vistoria.get('titulo'), vistoria.get('tipo')).capitalize()} {vistoria.get('codigo', '')}",
                          author="Renova Vistorias", subject=f"personalizacao v{TEMA.pers['versao']}")
    f1 = Frame(MARGEM, BASE, LARGURA_UTIL, A4[1] - TOPO_P1 - BASE, id="p1", leftPadding=0, rightPadding=0,
               topPadding=0, bottomPadding=0)
    f2 = Frame(MARGEM, BASE, LARGURA_UTIL, A4[1] - TOPO - BASE, id="pn", leftPadding=0, rightPadding=0,
               topPadding=0, bottomPadding=0)
    doc.addPageTemplates([
        PageTemplate(id="primeira", frames=[f1], onPage=primeira, autoNextPageTemplate="demais"),
        PageTemplate(id="demais", frames=[f2], onPage=demais),
    ])
    a85 = rl_config.useA85
    rl_config.useA85 = 0   # JPEG entra cru (sem ASCII85)
    try:
        doc.build(story, canvasmaker=_canvas_numerado(vistoria.get("codigo", ""), estat, rotulo))
    finally:
        rl_config.useA85 = a85
    return estat


def fecho(vistoria):
    return Paragraph(f"{vistoria.get('cidade_emissao') or 'Sorocaba'}, {_data_extenso(datetime.now())}.",
                     estilo_fecho)


def texto_liberada(laudo, cont, revistoria, n_amb, n_aprov=0):
    """Texto automático da faixa "liberada para entrega de chaves" (Tiago, 03/12/2026): o vistoriador não escreve
    nada; o sistema conclui pelos números do próprio laudo. Só é usado quando não há pendência (sem_pendencias)."""
    amb = f"{_num(n_amb)} {'ambiente' if n_amb == 1 else 'ambientes'}"
    if revistoria:
        n = n_aprov or 0
        rep = f"{'o reparo pedido' if n == 1 else f'os {_num(n)} reparos pedidos'} na vistoria de saída"
        return (f"Na revistoria, {rep} {'foi conferido e aprovado' if n == 1 else 'foram conferidos e aprovados'}. "
                "Não há pendência: o imóvel está liberado para a entrega das chaves.")
    itens = cont.get("itens") or 0
    ch = laudo.get("chaves") if isinstance(laudo.get("chaves"), dict) else {}
    q = ch.get("saida")
    chaves = (f" e {'a chave foi devolvida' if q == 1 else f'as {_num(q)} chaves foram devolvidas'}"
              if isinstance(q, int) and q > 0 else "")
    return (f"Os {_num(itens)} itens dos {amb} foram conferidos com a vistoria de entrada e estão conformes. "
            f"Não há reparo nem faxina pendente{chaves}: o imóvel está liberado para a entrega das chaves.")


def faixa_liberada_chaves(texto):
    """Faixa verde do topo (Tiago, 03/12/2026): vistoria liberada e sem nenhuma pendência — o imóvel está pronto
    para a entrega das chaves. Saída: nenhum reparo, faxina ou chave a menos; revistoria: todos os reparos aprovados."""
    est_t = ParagraphStyle("lib_t", fontName=SANS_X, fontSize=_f(15), leading=_f(18), textColor=colors.white,
                           alignment=1)
    est_s = ParagraphStyle("lib_s", fontName=SANS, fontSize=_f(9.5), leading=_f(13), textColor=colors.white,
                           alignment=1)
    t = Table([[Paragraph("VISTORIA LIBERADA PARA ENTREGA DE CHAVES", est_t)],
               [Paragraph(_txt(texto), est_s)]], colWidths=[LARGURA_UTIL])
    t.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, -1), VERDE_ENTRADA),
        ("ROUNDEDCORNERS", [3 * mm] * 4),
        ("TOPPADDING", (0, 0), (-1, 0), 4.5 * mm), ("BOTTOMPADDING", (0, -1), (-1, -1), 4.5 * mm),
        ("TOPPADDING", (0, 1), (-1, 1), 1 * mm), ("BOTTOMPADDING", (0, 0), (-1, 0), 0.5 * mm),
        ("LEFTPADDING", (0, 0), (-1, -1), 6 * mm), ("RIGHTPADDING", (0, 0), (-1, -1), 6 * mm),
    ]))
    return [t, Spacer(1, 4 * mm)]


def sem_pendencias(laudo, cont, revistoria, n_reprov):
    """Liberada e sem nada a fazer (faixa "liberada para entrega de chaves")."""
    if not laudo.get("liberada"):
        return False
    itens = [it for a in laudo.get("ambientes") or [] for it in a.get("itens") or []]
    if not itens:
        return False
    if revistoria:
        if any((it.get("situacao") or "") != "aprovado" for it in itens):
            return False
    elif any(nao_conferido(it) for it in itens):
        return False   # item sem marcação: a saída não foi comparada inteira com a entrada (Tiago, 04/12/2026)
    ch = laudo.get("chaves")
    if not revistoria and isinstance(ch, dict):
        # sem chaves na saída ou chave a menos que na entrada também é pendência: sem a faixa
        ent, sai = ch.get("entrada"), ch.get("saida")
        if ch.get("com_chaves") is False or (isinstance(ent, int) and isinstance(sai, int) and sai < ent):
            return False
    return n_reprov == 0 if revistoria else cont["apontamentos"] == 0


def gerar_saida(vistoria: dict, saida, fotos_entrada=False, colunas=4, cache=None, processos=None,
                fotos_no_pdf=None, personalizacao=None, somente_reparo=False, lado_a_lado=False, completo=None):
    """PDF da vistoria de saída. Formato do dict no topo do módulo.
    fotos_entrada=True acrescenta, depois das fotos da saída de cada item, as fotos da entrada do mesmo item.
    `personalizacao` (ou vistoria["personalizacao"]): white-label da imobiliária (docs/WHITE_LABEL.md). Na saída e
    na revistoria o REPARO NECESSÁRIO de cada item é o próprio conteúdo do laudo: não é ocultado por
    mostrar_sugestao_reparos (que vale para a seção SUGESTÃO DE REPAROS da entrada/constatação).
    completo (padrão: tudo que não é "só reparos"): traz também os itens sem pendência, com as fotos e os vídeos da
    saída (Tiago, 01/12/2026); com lado_a_lado, esses itens também vêm em pares entrada × saída."""
    if completo is None:
        completo = not somente_reparo
    pers = personalizacao_do(vistoria, personalizacao)
    with usar_tema(pers):
        estat = _gerar_saida(vistoria, saida, pers, (fotos_entrada or lado_a_lado) and not somente_reparo, colunas,
                             cache, processos, fotos_no_pdf, somente_reparo, lado_a_lado and not somente_reparo,
                             completo and not somente_reparo)
    estat["personalizacao_versao"] = pers["versao"]
    return estat


def _gerar_saida(vistoria, saida, pers, fotos_entrada, colunas, cache, processos, fotos_no_pdf, somente_reparo=False,
                 lado_a_lado=False, completo=False):
    """somente_reparo=True: versão "só reparos" — cada item traz só a SAÍDA e o REPARO NECESSÁRIO, sem o texto nem
    as fotos da entrada."""
    v = dict(vistoria)
    v.setdefault("titulo", "Laudo de vistoria de saída")
    v.setdefault("prazo_obs", "corridos, a contar da entrega do laudo")
    tipo = v.setdefault("tipo", "Saída")
    cor = _cor_tipo(tipo)
    revistoria = _sem_acento(tipo).startswith("revi")
    rot_ant = v.get("rotulo_anterior") or ("Saída" if revistoria else "Entrada")
    if fotos_no_pdf is None:
        fotos_no_pdf = v.get("fotos_no_pdf", True)
    ambientes = v["ambientes"]
    cont = contagem(v)
    entrada = v.get("entrada") or {}
    sits = [it.get("situacao") for a in ambientes for it in a.get("itens", [])]
    n_aprov, n_reprov = sits.count("aprovado"), sits.count("reprovado")

    # fotos: só as dos apontamentos entram no PDF (agrupadas como no laudo de entrada)
    completo = completo and not revistoria
    blocos = []   # [(ambiente, [(item, [(foto, iguais, "SAÍDA"|"ENTRADA")])])]
    # faxinas: quadro único no fim com os ambientes inteiros e, item a item, as faxinas marcadas nos itens
    faxinas, itens_fax = ([], []) if revistoria else faxinas_do_laudo(ambientes)
    videos = {}   # id(item) -> vídeos da saída do apontamento (depois das fotos da saída, antes das da entrada)
    conformes = set()   # id(item) dos itens sem pendência (só na versão completa)
    for amb in ambientes:
        lista = []
        for it in itens_do_ambiente(amb, completo):
            # faxina sem foto também aparece no ambiente, com o texto (Tiago, 04/12/2026)
            conf = completo and (eh_conforme(it) or nao_conferido(it))
            if conf:
                conformes.add(id(it))
            fs = [(f, n, tipo) for f, n in _agrupar(it.get("fotos") or [])]
            if (lado_a_lado if conf else fotos_entrada):   # sem pendência: fotos da entrada só no "lado a lado"
                fs += [(f, n, rot_ant) for f, n in _agrupar(it.get("fotos_entrada") or [])]
            lista.append((it, fs if fotos_no_pdf else []))
            if fotos_no_pdf:
                videos[id(it)] = [_como_video(x) for x in (it.get("videos_lista") or [])]
        if lista:
            blocos.append((amb, lista))
    reps = [f for _, lista in blocos for _, fs in lista for f, *_ in fs]
    posters = [x for vs in videos.values() for x in vs if getattr(x, "imagem", None) is not None]
    lado = int(LADO_MAX_PX * 3 / colunas)
    chaves_f, prontas = preparar_fotos(reps + posters, lado=lado, cache=cache, processos=processos)

    medidores = v.get("medidores") or []
    dados_chaves = v.get("chaves")
    fotos_med = [[_como_foto(x, m.get("tipo", "")) for x in (m.get("fotos") or [])] for m in medidores]
    fotos_chv = [_como_foto(x, "Chaves") for x in ((dados_chaves or {}).get("fotos") or [])]
    minis = [f for fs in fotos_med for f in fs] + fotos_chv if fotos_no_pdf else []
    chaves_mini, prontas_mini = preparar_fotos(minis, lado=LADO_MAX_PX // 2, cache=cache, processos=processos)

    todas = [f for a in ambientes for it in a.get("itens", []) for f in (it.get("fotos") or [])]
    todas += [f for a in ambientes for f in (a.get("fotos_faxina") or [])]
    n_midias = v.get("total_midias") or (sum(1 + f.repetidas for f in todas)
                                         + sum(len(fs) for fs in fotos_med) + len(fotos_chv))
    estat = {"fotos_pdf": len(reps) + len(minis), "fotos_total": n_midias, "apontamentos": cont["apontamentos"],
             "itens": cont["itens"], "conformes": cont["conformes"],
             "videos_pdf": sum(len(vs) for vs in videos.values())}
    if revistoria:
        estat.update(aprovados=n_aprov, reprovados=n_reprov)

    # cabeçalho (cartão igual ao da entrada; números da saída)
    if entrada.get("codigo") or entrada.get("data_hora"):
        ref = " · ".join(x for x in [entrada.get("codigo", ""), data_hora(entrada.get("data_hora"))[0]] if x)
        v["info"] = [(f"Vistoria de {rot_ant.lower()}", ref)] + list(v.get("info") or [])
    destaques = _destaques(v, len(ambientes), cont["itens"], n_midias, pers)
    if revistoria:
        destaques["numeros"] = [("Ambientes", _num(len(ambientes))), ("Aprovados", _num(n_aprov)),
                                ("Reprovados", _num(n_reprov)), ("Fotos/vídeos", _num(n_midias))]
    else:
        destaques["numeros"] = [("Ambientes", _num(len(ambientes))), ("Apontamentos", _num(cont["apontamentos"])),
                                ("Fotos/vídeos", _num(n_midias))]   # duração: só interna (não vai ao laudo)
    dias = _dias_prazo(v.get("prazo_contestacao"))
    txt = textos_do(v, pers, dias, v.get("prazo_obs") or "")
    story = [TituloLaudo(v["titulo"], tipo, centralizado=True)]
    if sem_pendencias(v, cont, revistoria, n_reprov if revistoria else 0):
        story += faixa_liberada_chaves(texto_liberada(v, cont, revistoria, len(ambientes), n_aprov if revistoria else 0))
    story += [CartaoDestaque(destaques), Spacer(1, 4 * mm)]
    if v.get("introducao"):
        story += [Paragraph(v["introducao"], estilo_texto), Spacer(1, 3 * mm)]
    texto = (f"{_num(len(reps))} fotos {'neste PDF' if completo else 'dos apontamentos neste PDF'}. Todas as fotos e os vídeos em resolução cheia "
             "estão no link abaixo; o laudo completo, no QR VISTORIA." if fotos_no_pdf
             else "Este PDF traz o descritivo. As fotos e os vídeos em resolução cheia estão no link abaixo.")
    story += cartao_fotos(v.get("link_externo"), n_midias, texto)
    ini = v.get("consideracoes_iniciais")
    # None: texto da imobiliária (ou o padrão Renova) + legal fixo; texto explícito (legado) substitui tudo
    pars = (txt["iniciais"] + txt["legal_iniciais"]) if ini is None else ([ini] if ini else [])
    if pars:
        story += [TituloSecao("Considerações iniciais"), Spacer(1, 1.5 * mm)]
        story += [Paragraph(frase_atual(h), estilo_corrido) for h in pars]

    # Medidores (entrada × saída): posição por imobiliária (personalização "medidores_posicao"): no começo, antes dos
    # ambientes (a numeração "#0001" das fotos começa por eles), ou no fim (padrão).
    def bloco_medidores(seq_ini):
        seq_m = seq_ini
        if not medidores:
            return [], seq_m
        cartoes = []
        for m, fs in zip(medidores, fotos_med):
            if _nao_possui(m) and not fs:
                continue
            nome = str(m.get("tipo", "")).upper()
            alvo = len(fs)   # sem foto, não entra nada (Tiago, 17/11/2026)
            for i in range(alvo):
                f = fs[i] if i < len(fs) else None
                if not fotos_no_pdf:
                    continue
                if f is not None:
                    seq_m += 1
                    cartoes.append((f, seq_m, chaves_mini[id(f)], f"{nome} · SAÍDA {i + 1}/{alvo}"))
                else:
                    cartoes.append((None, 0, None, f"{nome} · {i + 1}/{alvo}"))
        bloco = [TituloSecao("Medidores"), Spacer(1, 2.5 * mm), tabela_medidores(medidores)]
        grade = [FotosMini(cartoes[i:i + FotosMini.COLUNAS], prontas_mini)
                 for i in range(0, len(cartoes), FotosMini.COLUNAS)]
        if grade:
            bloco += [Spacer(1, 2 * mm)] + grade
        return [KeepTogether(bloco), Spacer(1, 5 * mm)], seq_m

    med_no_inicio = pers.get("medidores_posicao") == "inicio"
    seq_inicial = 0
    if med_no_inicio:
        parte, seq_inicial = bloco_medidores(0)
        story += parte

    # ambientes: só os apontamentos; na versão completa, todos os itens (os sem pendência com o selo verde).
    # A numeração "#0001" dos apontamentos, medidores e chaves não muda; as fotos dos itens sem pendência continuam a
    # contagem depois deles (o mesmo número vale em todas as versões e na página web).
    n_ap = sum(1 for _, lista in blocos for it, fs in lista if id(it) not in conformes for _, _, r in fs if r == tipo)
    seq_c = n_ap + sum(len(fs) for fs in fotos_med) + len(fotos_chv)
    n_video_c = sum(len(vs) for k, vs in videos.items() if k not in conformes)
    story += [Spacer(1, 5 * mm), CondPageBreak(95 * mm), TituloSecao("Ambientes", filete=False), Spacer(1, 3 * mm)]
    seq = seq_inicial
    n_video = 0   # "VÍDEO 1"… na ordem dos apontamentos (a web numera igual: snapshot_para_laudo._web_saida)
    for amb, lista in blocos:
        apont = [it for it, _ in lista if id(it) not in conformes]
        n_alt = sum(1 for it in apont if not it.get("faxina"))
        n_fotos = sum(len(fs) for _, fs in lista)
        if revistoria:
            nr = sum(1 for it, _ in lista if it.get("situacao") == "reprovado")
            na = sum(1 for it, _ in lista if it.get("situacao") == "aprovado")
            partes = [f"{nr} {'reprovado' if nr == 1 else 'reprovados'}" if nr else "",
                      f"{na} {'aprovado' if na == 1 else 'aprovados'}" if na else "",
                      f"{_num(n_fotos)} fotos" if n_fotos else ""]
        else:
            n_it = len(amb.get("itens", []))
            partes = [f"{n_it} {'item' if n_it == 1 else 'itens'}" if completo else "",
                      f"{n_alt} {'alteração' if n_alt == 1 else 'alterações'}" if n_alt else "",
                      "faxina" if any(it.get("faxina") or eh_faxina_item(it) for it in apont) else "",
                      f"{_num(n_fotos)} fotos" if n_fotos else ""]
        cor_tit = cor_titulo_ambiente(apont, revistoria)
        barra = BarraAmbiente(amb["numero"], amb["nome"], " · ".join(p for p in partes if p), cor=cor,
                              cor_titulo=cor_tit)
        primeiro = True
        for it, fs in lista:
            cartoes, anteriores = [], []
            conf = id(it) in conformes
            for f, iguais, rot in fs:
                if rot == tipo:
                    if conf:
                        seq_c += 1
                    else:
                        seq += 1
                    cartoes.append((f, iguais, seq_c if conf else seq, chaves_f[id(f)], rot))
                else:
                    anteriores.append((f, iguais, None, chaves_f[id(f)], rot))
            for vd in videos.get(id(it), []):
                if conf:
                    n_video_c += 1
                else:
                    n_video += 1
                cartoes.append(cartao_video(vd, n_video_c if conf else n_video, chaves_f, v.get("link_externo"), tipo))
            if lado_a_lado and anteriores:
                # Entrada × saída (Tiago, 26/11/2026): pares na ordem das fotos, ENTRADA à esquerda e SAÍDA à direita;
                # dois pares por linha. Lado sem foto: quadro tracejado (o par seguinte não "escorrega").
                sai = cartoes
                pares = []
                for k in range(max(len(anteriores), len(sai))):
                    pares += [anteriores[k] if k < len(anteriores) else ("vazio", f"Sem foto na {rot_ant.lower()}"),
                              sai[k] if k < len(sai) else ("vazio", f"Sem foto na {tipo.lower()}")]
                cartoes = pares
            else:
                cartoes += anteriores
            linhas = [LinhaDeFotos(cartoes[i:i + colunas], tipo, amb["nome"], colunas, prontas)
                      for i in range(0, len(cartoes), colunas)]
            quadro = _quadro_item(it, cor, rot_ant, tipo, mostrar_anterior=not somente_reparo,
                                  cor_num=cor_tit, conforme=conf)
            cabeca = [barra, Spacer(1, RESPIRO_BLOCO_SAIDA - 2.45 * mm)] if primeiro else []
            primeiro = False
            # quadro preso à barra (1º item) e à 1ª linha de fotos; o resto corre livre
            story += juntos(cabeca + [quadro, Spacer(1, 2 * mm)] + linhas[:1], minimo=50 * mm)
            story += linhas[1:] + ([Spacer(1, RESPIRO_BLOCO_SAIDA - 5.3 * mm)] if RESPIRO_BLOCO_SAIDA > 5.3 * mm else [])
        story.append(Spacer(1, 2.5 * mm))
    if faxinas or itens_fax:
        story += _quadro_faxinas(faxinas, cor, itens_fax) + [Spacer(1, 4 * mm)]
    sem = [a["nome"] for a in ambientes if not apontamentos(a)]
    if revistoria:
        pend = len(sits) - n_aprov - n_reprov
        resto = f" {_num(pend)} {'item não conferido' if pend == 1 else 'itens não conferidos'}." if pend else ""
        if n_reprov:
            linha_fim = LinhaSelo("REVISTORIA REPROVADA", VERMELHO,
                                  f"<b>{_num(n_reprov)} {'item reprovado' if n_reprov == 1 else 'itens reprovados'}"
                                  f"</b> e {_num(n_aprov)} {'aprovado' if n_aprov == 1 else 'aprovados'}: os reparos "
                                  f"reprovados devem ser refeitos antes da liberação.{resto}")
        else:
            linha_fim = LinhaSelo("REVISTORIA APROVADA", VERDE,
                                  f"<b>{'O item foi aprovado' if n_aprov == 1 else f'Todos os {_num(n_aprov)} itens foram aprovados'}"
                                  f"</b>: reparos pedidos na saída concluídos.{resto}")
    else:
        if cont["apontamentos"]:
            frase = f"<b>{frase_conformes(cont['conformes']) or 'Todos os itens tiveram alteração.'}</b>"
            if sem:
                frase += f" Ambientes sem apontamentos: {_txt(', '.join(sem))}."
        elif cont.get("nao_conferidos"):
            frase = (f"<b>{_num(cont['nao_conferidos'])} {'item sem comparação' if cont['nao_conferidos'] == 1 else 'itens sem comparação'} "
                     "com a entrada</b>: confira antes de entregar as chaves.")
        else:
            frase = "<b>Nenhuma alteração constatada:</b> " + (
                f"os {_num(cont['itens'])} itens foram devolvidos conforme a entrada." if cont["itens"]
                else "imóvel devolvido conforme a entrada.")
        sem_comp = not cont["apontamentos"] and cont.get("nao_conferidos")
        so_pend = cont["apontamentos"] and not cont["conformes"]
        if so_pend:   # nada foi devolvido conforme: o selo não pode ser verde (04/12/2026)
            frase = (f"<b>{_num(cont['apontamentos'])} {'pendência' if cont['apontamentos'] == 1 else 'pendências'}</b>: "
                     "nenhum item foi devolvido conforme a entrada.")
        linha_fim = LinhaSelo("COM PENDÊNCIAS" if so_pend else "SEM COMPARAÇÃO COM A ENTRADA" if sem_comp
                              else "CONFORME A ENTRADA", VERMELHO if so_pend else CINZA if sem_comp else VERDE, frase)
    story += [linha_fim, Spacer(1, 7 * mm)]
    # reparos por responsável (só saída; a imobiliária ou a opção de impressão podem tirar a lista)
    if not revistoria and pers.get("mostrar_sugestao_reparos", False):
        story += bloco_reparos_por_responsavel(ambientes)

    # medidores (entrada × saída): no fim (padrão) ou no começo, conforme a imobiliária
    seq_mini = seq
    if not med_no_inicio:
        parte, seq_mini = bloco_medidores(seq)
        story += parte
    cartoes_chv = []
    if fotos_no_pdf:
        for i, f in enumerate(fotos_chv):
            seq_mini += 1
            cartoes_chv.append((f, seq_mini, chaves_mini[id(f)], f"CHAVES · SAÍDA {i + 1}/{len(fotos_chv)}"))
    if dados_chaves is not False:   # False = sem seção de chaves (revistoria)
        bloco = [TituloSecao("Chaves"), Spacer(1, 2.5 * mm), bloco_chaves(dados_chaves)]
        if cartoes_chv:
            bloco += [Spacer(1, 1 * mm)] + [FotosMini(cartoes_chv[i:i + FotosMini.COLUNAS], prontas_mini)
                                            for i in range(0, len(cartoes_chv), FotosMini.COLUNAS)]
        story += [KeepTogether(bloco), Spacer(1, 6 * mm)]

    # contestação feita na vistoria de entrada: acompanha o laudo de saída (Tiago, 28/11/2026)
    cont = [c for c in (v.get("contestacao_entrada") or []) if isinstance(c, dict)]
    if cont:
        story += [TituloSecao("Contestação da vistoria de entrada"), Spacer(1, 1.5 * mm),
                  Paragraph("Itens contestados na vistoria de entrada e a resposta da Renova. Valem como parte do "
                            "registro da entrada na comparação desta saída.", estilo_corrido)]
        for n, c in enumerate(cont, 1):
            resp = f' <b>Resposta da Renova ({escape(str(c.get("situacao") or ""))}):</b> {escape(str(c.get("resposta") or "—"))}'
            story.append(Paragraph(f'<b>{n}. {escape(str(c.get("local") or ""))}</b> · {escape(str(c.get("parte") or ""))}: '
                                   f'{escape(str(c.get("texto") or ""))}{resp}', estilo_corrido))
        story.append(Spacer(1, 4 * mm))

    # considerações finais (prazo vem dos dados)
    fin = v.get("consideracoes_finais")
    # None: texto da imobiliária + parágrafos legais fixos (prazo, Lei 8.245/91, liberação pela revistoria)
    pars = (txt["finais"] + txt["legal_finais"]) if fin is None else ([fin] if fin else [])
    finais = [Spacer(1, 4 * mm)]   # sem o título "Considerações finais" (Tiago, 28/11/2026)
    finais += [Paragraph(h, estilo_corrido) for h in pars]
    story += [KeepTogether(finais)]
    story += cartao_contestacao(v.get("link_contestacao"), dias)   # no fim, antes das assinaturas
    story += [Spacer(1, 6 * mm), fecho(v)]
    story += pagina_assinaturas(v)
    return construir(saida, v, story, estat, "Laudo")
