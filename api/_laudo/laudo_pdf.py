"""Gerador do PDF de laudo da Renova — visual próprio (banner, cartão de destaque, Lato) + parte descritiva
no formato dos laudos de mercado (considerações, itens em texto corrido, medidores, glossário).

Ordem do PDF:
1. página 1: banner escuro RENOVA (tools/assets/banner_renova.jpg), título + selo na cor do tipo (ENTRADA
   verde #137A45, SAÍDA vermelho #B42318, CONSTATAÇÃO azul #255EC9, REVISTORIA laranja #F26B1D) e o cartão de
   destaque em negrito: imóvel (cód. · tipo · endereço), código do laudo, data/hora da vistoria, vistoriador,
   solicitante, data do laudo, impresso em, metragem, prazo de contestação (realce azul), resumo numérico
   (ambientes, itens, fotos/vídeos, duração), selo FAXINADO (verde) / NÃO FAXINADO (laranja), dados extras e,
   se houver `concluida_fora_do_local`, a linha discreta "Vistoria concluída a 1,2 km do endereço do imóvel.";
2. VISUALIZAÇÃO EXTERNA DO LAUDO (TOTAL DE N FOTOS/VÍDEOS) com QR;
3. CONSIDERAÇÕES INICIAIS (prazo por extenso em negrito) + "DICAS PARA UMA LOCAÇÃO TRANQUILA" + aviso das telas;
4. AMBIENTES: barra escura "nº + nome" e itens em texto corrido justificado "1.1 - Teto: ..." (nº em mono
   azul; subitens 3.2.1 recuados 8 mm) — ou a tabela ITEM | DESCRIÇÃO com estilo_itens="tabela" —
   seguidos da grade de fotos (3 por linha, legenda de 1 linha, "#0001"; repetidas agrupadas, sem selo) e, na mesma grade,
   os VÍDEOS do ambiente (quadro_video): quadro do tamanho de uma foto com o poster frame (ou fundo escuro), ▶,
   "VÍDEO n · 0:42" e a data; o quadro inteiro é link e o QR no canto leva ao mesmo lugar — a página web do laudo
   aberta já no vídeo (link_video: `<link_externo>?v=fotos&m=<8 primeiros caracteres do id>`). Sem link_externo,
   o quadro sai sem link e sem QR;
5. SUGESTÃO DE REPAROS: barra escura de "ambiente" (quadro laranja "!") logo após os ambientes — onde estão os
   itens e fotos que ela cita — com tabela Nº | AMBIENTE | ITEM | DEFEITO | REPARO | FOTOS (filete laranja);
   sempre presente: sem reparos mostra "Nenhum defeito constatado." (documenta que foi verificado);
6. MEDIDORES: tabela (energia/água/gás; "NÃO POSSUI") + grade pequena com as 2 fotos de cada medidor (foto
   faltando vira quadro "FOTO NÃO ENVIADA"); 7. CHAVES (obrigatório): COM CHAVES (quantidade, descrição, fotos)
   / SEM CHAVES (motivo) / NÃO INFORMADO;
8. CONSIDERAÇÕES FINAIS: glossário, Lei 8.245/91, CONTESTAÇÃO DE VISTORIA com QR e "Sorocaba, 25 de Outubro
   de 2026." (data da geração, por extenso).
Demais páginas com faixa escura fina; rodapé com linha azul, endereço da Renova e "Laudo <código> · Página X de Y".
Cores #212226 (escuro) e #255EC9 (azul); fonte Lato e códigos em JetBrains Mono (tools/assets/fonts).

White-label (docs/WHITE_LABEL.md): `laudo["personalizacao"]` (ou o argumento `personalizacao`) troca a cor principal
(#212226: faixas e barras dos ambientes) e a de destaque (#255EC9: filetes, links, prazo, nº dos itens), o cabeçalho
(com logo: faixa + logo da imobiliária + "Vistoria realizada por RENOVA"), as considerações (texto da imobiliária +
parágrafo legal FIXO), a seção de reparos (mostrar_sugestao_reparos) e uma linha de contato no rodapé. A cor do TIPO é
fixa: título, selo, filete do cartão, nº dos ambientes e legenda das fotos. O cartão abre com a faixa IMOBILIÁRIA
(logo + nome em destaque) e o código do laudo.

Paginação: linha de fotos nunca é cortada; a barra do ambiente fica presa aos primeiros itens (nada de título
órfão no pé da página); tabela longa quebra repetindo o cabeçalho.

Escala (2 mil fotos): fotos reduzidas em paralelo (ProcessPoolExecutor) para ~700 px / JPEG q68 e embutidas
sem recompressão; só os bytes ficam na memória; `cache=<pasta>` reaproveita entre gerações. Para laudos
gigantes, `fotos_no_pdf=False` gera só o texto + link/QR das fotos. `processos=0` reduz as fotos no próprio
processo (sem ProcessPoolExecutor) — obrigatório em serverless (painel/api/laudo_pdf.py).

Laudo FINAL a partir do snapshot do app (+ correções do painel e revisão): tools/snapshot_para_laudo.py.

Vistoria de SAÍDA e PARECER COMPARATIVO: tools/saida_pdf.py (gerar_saida) e tools/parecer_pdf.py
(gerar_parecer), no mesmo visual e reaproveitando estes blocos; formato do dicionário no topo de saida_pdf.py.

Uso como biblioteca:
    estat = gerar_laudo(laudo, "saida.pdf", colunas=3, cache=None, estilo_itens="texto", fotos_no_pdf=True)
    # -> {"paginas", "fotos_pdf", "fotos_total"}

    laudo = {
        "titulo": "Laudo de vistoria de entrada", "codigo": "RV-01232-261017",
        "tipo": "Entrada" | "Saída" | "Constatação" | "Revistoria",   # define a cor do selo/título
        # cartão de destaque (se faltar algum, é procurado em "info" pelo rótulo)
        "imovel": "Rua Exemplo, 100 - Apto 12 · Sorocaba/SP", "imovel_codigo": "0001", "tipo_imovel": "Apartamento",
        "data_hora": "25/10/2026 · 09:00 às 10:12", "data_laudo": "25/10/2026",
        "impresso_em": "25/10/2026 17:40",          # padrão: agora
        "vistoriador": "Nome", "solicitante": "Imobiliária",
        "prazo_contestacao": 10,                     # dias (5 a 15); vai por extenso nas considerações
        "prazo_obs": "corridos, a contar da posse do imóvel",   # opcional
        "metragem": "68,00 m²", "faxinado": True | False | None,  # None = não mostra; metragem vazia = "—"
        "garantia": "Seguro fiança",                 # garantia locatícia; entrada/saída mostram "—" se vazia
        "duracao": "1h12min", "total_midias": None,  # padrão: fotos (com repetidas) + vídeos dos ambientes
        "info": [("Mobiliado", "Não"), ...],         # dados extras, em letra menor
        "introducao": None,                          # texto livre opcional logo após o cartão
        "consideracoes_iniciais": None,              # None = texto padrão ("{prazo}" vira "10 (dez)"); "" omite
        "cuidados": None,                            # None = padrão Renova; [] omite; ou [(rótulo, texto)]
        "aviso_telas": None, "glossario": None, "texto_legal": None,   # None = textos padrão
        "ambientes": [{"numero": 1, "nome": "Sala", "videos": 0,
                       "itens": [{"numero": "1.1", "nome": "Teto", "texto": "laje ... (aceita <b>negrito</b>)",
                                  "nivel": 1}],     # nivel opcional: deduzido pelos pontos (3.2.1 = 2)
                       "fotos": [Foto(imagem, "1.1", "Teto", "25/10/2026 09:10", grupo=None, repetidas=0)],
                       # vídeos (opcional): Video, dict ou o objeto do conversor; imagem = poster frame ou None
                       "videos_lista": [Video(poster, "1.1", "Teto", "25/10/2026 09:12", id="<uuid>",
                                              duracao_ms=42000)]}],
        "medidores": [{"tipo": "Energia", "ligado": True, "numero": "...", "leitura": "...",  # vazio = NÃO INFORMADO
                       "fotos": [Foto|imagem, Foto|imagem]},          # 2 obrigatórias
                      {"tipo": "Gás", "possui": False}],              # ou "ligado": "NÃO POSSUI"
        "chaves": {"com_chaves": True, "quantidade": 4, "descricao": "quatro chaves simples ...",
                   "fotos": [Foto|imagem, ...]},                      # ou {"com_chaves": False, "motivo": "..."}
        "reparos": [{"numero": "3.2", "ambiente": "Sala", "item": "Paredes", "defeito": "mancha ...",
                     "reparo": "Fazer pintura", "fotos": [123, 124]}],  # nº "#0123" do PDF ou os objetos Foto
        "concluida_fora_do_local": {"distancia_m": 1200},             # opcional
        "cidade_emissao": "Sorocaba",
        "link_externo": "https://...",               # QR "Visualização externa" (fotos em resolução cheia)
        "link_contestacao": "https://...",
        "fotos_no_pdf": True,                        # também aceito como argumento de gerar_laudo
    }

Numeração: "#0001" segue as fotos dos ambientes (agrupadas contam uma vez) e continua em medidores e chaves;
em `reparos`, um objeto Foto agrupado aponta para o nº da representante.

Fotos repetidas: várias `Foto` com o mesmo `grupo` (dentro do ambiente) viram uma só — a primeira — com selo
"+N iguais"; `repetidas` soma cópias que o app nem mandou (N = demais do grupo + soma de `repetidas`).
"""
import hashlib
import math
import os
import re
import sys
import unicodedata
from contextlib import contextmanager
from datetime import datetime
from concurrent.futures import ProcessPoolExecutor
from dataclasses import dataclass
from io import BytesIO
from pathlib import Path
from xml.sax.saxutils import unescape

from PIL import Image, ImageOps
from reportlab import rl_config
from reportlab.graphics.barcode.qr import QrCodeWidget
from reportlab.graphics.shapes import Drawing
from reportlab.lib import colors
from reportlab.lib.enums import TA_JUSTIFY, TA_LEFT, TA_RIGHT
from reportlab.lib.fonts import addMapping
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import mm
from reportlab.lib.utils import ImageReader, simpleSplit
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen import canvas as rl_canvas
from reportlab.platypus import (BaseDocTemplate, CondPageBreak, Flowable, Frame, KeepTogether, PageBreak,
                                PageBreakIfNotEmpty,
                                PageTemplate, Paragraph, Spacer, Table, TableStyle)
from reportlab.platypus.doctemplate import ActionFlowable

sys.path.insert(0, str(Path(__file__).parent))
import personalizacao_laudo as PL  # noqa: E402  (white-label: docs/WHITE_LABEL.md)

ESCURO = colors.HexColor("#141518")
AZUL = colors.HexColor("#255EC9")
LARANJA = colors.HexColor("#D9480F")   # selo de SAÍDA / "não faxinado" / desligado
VERDE = colors.HexColor("#2F9E44")     # "faxinado" / ligado
TEXTO = colors.HexColor("#141518")   # texto em preto forte
CINZA = colors.HexColor("#2E3036")      # rótulos e textos secundários: quase preto
TOM = os.environ.get("LAUDO_TOM", "azul")   # cor dos NUMERAIS (ambiente, item, nº da foto): azul (marinho) | preto
NUMERO = colors.HexColor({"preto": "#141518", "azul": "#182F50"}.get(TOM, "#182F50"))
CINZA_CLARO = colors.HexColor("#8A8E96")
LINHA = colors.HexColor("#4B4F57")   # filetes finos (divisão dos ambientes, tabelas, rodapé): cinza quase preto (Tiago, 27/11/2026)
FUNDO_CLARO = colors.white   # tudo em fundo branco (pedido do Tiago: nada de cinza nem cor de fundo)
FUNDO_FOTO = colors.white

MARGEM = 14 * mm
LARGURA_UTIL = A4[0] - 2 * MARGEM
TOPO_P1 = {"banner_cheio": 57, "minimal": 36, "faixa_fina": 22, "cabecalho_claro": 44, "banner": 42, "ref": 34}.get(
    os.environ.get("LAUDO_CAPA", "ref"), 42) * mm   # altura reservada ao cabeçalho da 1ª página (ESTILO_CAPA)
TOPO = 15 * mm           # cabeçalho fino das demais páginas
BASE = 15 * mm           # rodapé
ESPACO = 3 * mm          # entre cartões de foto
LEGENDA_H = 5 * mm
RESPIRO_LINHA = 2.6 * mm  # entre linhas de fotos
# Ritmo único do ambiente (Tiago, 28/11/2026: "espaçamentos fora de padrão, um maior que o outro"): filete da barra → 1º
# item, item → item, último item → fotos e linha → linha de fotos ficam todos em ~3,5 mm. Medido no PDF (t_esp3).
RESPIRO_TOPO = 1.55 * mm   # depois da barra do ambiente
RESPIRO_FOTOS = 1.3 * mm   # entre o último item e a 1ª linha de fotos
LADO_MAX_PX = 700        # lado maior da foto com 3 colunas (~58 mm): nítido impresso, PDF leve
QUALIDADE = 68

RODAPE = "Renova Vistorias · Rua Miranda Azevedo, 304 - Centro · Sorocaba/SP · suporte@renovavistoria.com.br"
RODAPE_EMPRESA = "Renova Vistorias · Rua Miranda Azevedo, 304 - Centro · Sorocaba/SP"
RODAPE_EMAIL = "suporte@renovavistoria.com.br"   # linha própria no rodapé do PDF (numa linha só ele era cortado)
ASSETS = Path(__file__).parent / "assets"
BANNER = ASSETS / "banner_renova.jpg"
CABECALHO_CLARO = ASSETS / "cabecalho_renova_claro.png"   # cabeçalho claro (29/10/2026), LAUDO_CAPA=cabecalho_claro
FONTES = ASSETS / "fonts"


# ---------------------------------------------------------------- fontes

def _registrar_sans():
    """Poppins do projeto (assets/fonts): Regular, Medium (B), SemiBold (X), Italic; sem os arquivos, Lato; sem
    nenhuma, Helvetica. <b> nos parágrafos vira SemiBold."""
    for fam, arqs in [("Poppins", {"Poppins": "Poppins-Regular.ttf", "Poppins-Medium": "Poppins-Medium.ttf",
                                   "Poppins-SemiBold": "Poppins-SemiBold.ttf", "Poppins-Italic": "Poppins-Italic.ttf"}),
                      ("Lato", {"Lato": "Lato-Regular.ttf", "Lato-Medium": "Lato-Bold.ttf",
                                "Lato-SemiBold": "Lato-Black.ttf", "Lato-Italic": "Lato-Italic.ttf"})]:
        try:
            for nome, arq in arqs.items():
                pdfmetrics.registerFont(TTFont(nome, str(FONTES / arq)))
        except Exception:
            continue
        for neg, ita, sufixo in [(0, 0, ""), (1, 0, "-SemiBold"), (0, 1, "-Italic"), (1, 1, "-SemiBold")]:
            addMapping(fam, neg, ita, fam + sufixo)
        return fam, fam + "-Medium", fam + "-SemiBold", fam + "-Italic"
    return "Helvetica", "Helvetica-Bold", "Helvetica-Bold", "Helvetica-Oblique"


def _registrar_mono():
    """Monoespaçada para os códigos: JetBrains Mono do projeto, senão da máquina, DejaVu ou Courier."""
    for reg, neg in [
        (FONTES / "JetBrainsMono-Regular.ttf", FONTES / "JetBrainsMono-Bold.ttf"),
        (Path("/usr/share/fonts/truetype/jetbrains-mono/JetBrainsMono-Regular.ttf"),
         Path("/usr/share/fonts/truetype/jetbrains-mono/JetBrainsMono-Bold.ttf")),
        (Path("/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf"),
         Path("/usr/share/fonts/truetype/dejavu/DejaVuSansMono-Bold.ttf")),
    ]:
        try:
            pdfmetrics.registerFont(TTFont("Mono", str(reg)))
            pdfmetrics.registerFont(TTFont("Mono-Bold", str(neg)))
        except Exception:
            continue
        for b, i, f in [(0, 0, "Mono"), (1, 0, "Mono-Bold"), (0, 1, "Mono"), (1, 1, "Mono-Bold")]:
            addMapping("Mono", b, i, f)
        return "Mono", "Mono-Bold"
    return "Courier", "Courier-Bold"


SANS, SANS_B, SANS_X, SANS_I = _registrar_sans()   # B = Medium, X = SemiBold
MONO, MONO_B = _registrar_mono()

estilo_endereco = ParagraphStyle("end", fontName=SANS_X, fontSize=13.5, leading=17.4, textColor=ESCURO)
estilo_destaque = ParagraphStyle("dst", fontName=SANS_B, fontSize=11.4, leading=15.2, textColor=ESCURO)
estilo_extra = ParagraphStyle("ext", fontName=SANS, fontSize=11, leading=14.7, textColor=TEXTO)
estilo_cab = ParagraphStyle("cab", fontName=SANS_B, fontSize=8, leading=11.4, textColor=CINZA)
estilo_item = ParagraphStyle("item", fontName=SANS_B, fontSize=11, leading=14.7, textColor=ESCURO)
estilo_desc = ParagraphStyle("desc", fontName=SANS, fontSize=11, leading=15.5, textColor=TEXTO)
estilo_rep = ParagraphStyle("rep", fontName=SANS, fontSize=10, leading=13.6, textColor=TEXTO)          # SUGESTÃO DE REPAROS
estilo_rep_local = ParagraphStyle("rep_local", fontName=SANS_B, fontSize=10, leading=13.2, textColor=ESCURO)
estilo_texto = ParagraphStyle("txt", fontName=SANS_I, fontSize=9.8, leading=14.2, textColor=CINZA)
estilo_metragem = ParagraphStyle("met", fontName=SANS_X, fontSize=11.5, leading=13.9, textColor=ESCURO)
estilo_corrido = ParagraphStyle("corr", fontName=SANS, fontSize=11.3, leading=16.7, textColor=TEXTO,
                                alignment=TA_JUSTIFY, spaceAfter=2 * mm)
# itens dos ambientes: alinhados à esquerda (justificado abria buracos nas linhas curtas); o texto legal segue justificado
estilo_item_txt = ParagraphStyle("itxt", parent=estilo_corrido, alignment=TA_LEFT)
estilo_subitem = ParagraphStyle("sub", parent=estilo_item_txt, leftIndent=8 * mm)
estilo_cuidado = ParagraphStyle("cui", fontName=SANS, fontSize=10.5, leading=14.7, textColor=TEXTO)
estilo_subtitulo = ParagraphStyle("subt", fontName=SANS_X, fontSize=10, leading=14.4, textColor=AZUL,
                                  spaceBefore=1.5 * mm, spaceAfter=2.5 * mm)
estilo_termo = ParagraphStyle("termo", fontName=SANS_X, fontSize=10.1, leading=14.2, textColor=ESCURO)
estilo_def = ParagraphStyle("def", fontName=SANS, fontSize=10.8, leading=15.1, textColor=TEXTO)
estilo_fecho = ParagraphStyle("fecho", fontName=SANS_B, fontSize=11.5, leading=16.7, textColor=ESCURO,
                              alignment=TA_RIGHT)


# Textos do laudo um pouco maiores (pedido do Tiago, 29/10/2026). NÃO entram o cartão do cabeçalho (imobiliária,
# imóvel, data, vistoriador… = estilo_endereco/destaque/metragem/extra), a capa e o rodapé.
ESCALA_FONTE = 1.07


def _f(tam):
    return round(tam * ESCALA_FONTE, 2)


for _e in (estilo_cab, estilo_item, estilo_desc, estilo_rep, estilo_rep_local, estilo_texto, estilo_corrido,
           estilo_subitem, estilo_cuidado, estilo_subtitulo, estilo_termo, estilo_def, estilo_fecho):
    _e.fontSize, _e.leading = _f(_e.fontSize), _f(_e.leading)


CORES_TIPO = {   # FIXAS (não personalizáveis): título, selo, filete do cartão, nº do ambiente e legenda das fotos
    k: colors.HexColor(v) for k, v in PL.CORES_TIPO.items()}


class _Tema:
    """Cores e marca da imobiliária (white-label) valendo durante a montagem do PDF. `marca` = cor principal
    (faixas e barras dos ambientes), `destaque` = filetes, links, títulos de seção, prazo e nº dos itens."""

    def __init__(self):
        self.aplicar(None)

    def aplicar(self, pers, logo=None):
        self.pers = pers or PL.padrao()
        self.marca = colors.HexColor(self.pers["cor_primaria"])
        self.destaque = colors.HexColor(self.pers["cor_destaque"])
        self.logo = logo   # (ImageReader, largura, altura) ou None


TEMA = _Tema()


def _logo(imagem):
    """Logo da imobiliária (bytes, caminho ou PIL) -> (ImageReader PNG com transparência, w, h); None se ilegível."""
    if imagem is None or imagem == b"":
        return None
    try:
        img = imagem if isinstance(imagem, Image.Image) else Image.open(
            BytesIO(imagem) if isinstance(imagem, (bytes, bytearray)) else imagem)
        img = ImageOps.exif_transpose(img).convert("RGBA")
        img.thumbnail((PL.LOGO_LADO_MAX, PL.LOGO_LADO_MAX), Image.LANCZOS)
        buf = BytesIO()
        img.save(buf, "PNG")
        buf.seek(0)
        return ImageReader(buf), img.width, img.height
    except Exception:   # noqa: BLE001 — logo ruim não derruba o laudo (fica o nome)
        return None


@contextmanager
def usar_tema(pers):
    """Aplica a personalização (já mesclada: PL.mesclar) enquanto o PDF é montado; restaura no fim."""
    ant = (TEMA.pers, TEMA.logo)
    sub = estilo_subtitulo.textColor
    TEMA.aplicar(pers, _logo((pers or {}).get("logo")))
    estilo_subtitulo.textColor = ESCURO
    try:
        yield TEMA
    finally:
        TEMA.aplicar(*ant)
        estilo_subtitulo.textColor = sub


def _clarear(cor, f=0.78):
    return colors.Color(cor.red + (1 - cor.red) * f, cor.green + (1 - cor.green) * f, cor.blue + (1 - cor.blue) * f)


def _desenhar_logo(c, x, y, larg, alt, alinhar="esquerda"):
    """Desenha TEMA.logo dentro da caixa (proporção mantida). Devolve a largura usada (0 sem logo)."""
    if not TEMA.logo:
        return 0
    img, iw, ih = TEMA.logo
    esc = min(larg / iw, alt / ih)
    w, h = iw * esc, ih * esc
    dx = 0 if alinhar == "esquerda" else (larg - w) / 2
    c.drawImage(img, x + dx, y + (alt - h) / 2, w, h, mask="auto")
    return w
REPARO = colors.HexColor("#E0592A")        # filete/quadro da SUGESTÃO DE REPAROS (laranja-avermelhado)
REPARO_FUNDO = colors.white  # cabeçalho da tabela de reparos
REPARO_TEXTO = colors.HexColor("#B42318")   # título e reparo sugerido em vermelho e negrito (Tiago, 01/12/2026)


def _sem_acento(texto):
    return unicodedata.normalize("NFKD", str(texto)).encode("ascii", "ignore").decode().strip().lower()


def _cor_tipo(tipo):
    t = _sem_acento(tipo)
    for chave, cor in CORES_TIPO.items():
        if t.startswith(chave[:4]):
            return cor
    return AZUL


def _hex(cor):
    return "#" + cor.hexval()[2:]


def link_fotos(url):
    """Link da galeria "Fotos e vídeos" da página web (o QR de visualização externa leva direto às fotos)."""
    return url + ("&" if "?" in url else "?") + "v=fotos" if url and "v=fotos" not in url else url


MIDIA_NO_LINK = 8   # caracteres do id (uuid v4) no link do vídeo: curto (QR pequeno legível) e único no laudo


def link_video(url, midia_id):
    """Link que abre a página web do laudo já no vídeo: galeria (?v=fotos) + `m=<início do id>` (LaudoWeb.tsx
    procura a mídia cujo id começa assim e abre o visualizador nela). Curto de propósito: vai num QR de ~15 mm.
    Sem link externo: None (o quadro do vídeo sai sem link/QR); sem id: a galeria."""
    if not url:
        return None
    base = link_fotos(url)
    mid = re.sub(r"[^0-9A-Za-z_-]", "", str(midia_id or ""))[:MIDIA_NO_LINK]
    return f"{base}&m={mid}" if mid else base


def duracao_video(ms):
    """Duração do vídeo (ms do app) -> "0:42" / "1:02:05"; vazio se não houver."""
    try:
        ms = float(ms)
    except (TypeError, ValueError):
        return ""
    if ms <= 0:
        return ""
    s = max(1, int(round(ms / 1000)))
    h, resto = divmod(s, 3600)
    m, s = divmod(resto, 60)
    return f"{h}:{m:02d}:{s:02d}" if h else f"{m}:{s:02d}"


def _num(n):
    return f"{n:,}".replace(",", ".")


def _cortar(c, texto, largura, fonte, tam):
    if c.stringWidth(texto, fonte, tam) <= largura:
        return texto
    while texto and c.stringWidth(texto + "…", fonte, tam) > largura:
        texto = texto[:-1]
    return texto + "…"


def cor_papel(rotulo):
    """Cor do papel no cartão do laudo (Tiago, 16/11/2026): locador azul, locatário verde, fiador laranja; os demais
    em cinza-escuro. Vale para o rótulo e para o marcador de cada nome."""
    r = str(rotulo or "").lower()
    if r.startswith("locador"):
        return AZUL
    if r.startswith("locat"):
        return VERDE
    if r.startswith("fiador"):
        return LARANJA
    return CINZA


class NomesDoPapel:
    """Nomes de um papel no cartão do laudo (locadores, locatários, fiadores): um por linha, cada um com uma barra na
    cor do papel à esquerda — dois locadores não se confundem com um só. Tem wrap/drawOn como um Paragraph."""
    RECUO, VAO, BARRA = 3.2 * mm, 1.5 * mm, 1.1 * mm

    def __init__(self, texto, cor, estilo):
        self.texto = str(texto or "")
        self.cor = cor
        nomes = [n.strip() for n in self.texto.split("\n") if n.strip()] or ["—"]
        self.ps = [Paragraph(n, estilo) for n in nomes]

    def wrap(self, larg, _alt):
        self.hs = [p.wrap(larg - self.RECUO, 999)[1] for p in self.ps]
        self.altura = sum(self.hs) + self.VAO * (len(self.hs) - 1)
        return larg, self.altura

    def drawOn(self, c, x, y):
        topo = y + self.altura
        c.saveState()
        c.setFillColor(self.cor)
        for p, h in zip(self.ps, self.hs):
            c.roundRect(x, topo - h + 0.9 * mm, self.BARRA, h - 1.5 * mm, self.BARRA / 2, stroke=0, fill=1)
            p.drawOn(c, x + self.RECUO, topo - h)
            topo -= h + self.VAO
        c.restoreState()


def _rotulo(c, x, y, texto, cor=CINZA, tam=7):
    """Rótulo pequeno em caixa alta, levemente espaçado."""
    c.setFont(SANS_B, tam)
    c.setFillColor(cor)
    c.drawString(x, y, texto.upper(), charSpace=0.5)


# ---------------------------------------------------------------- fotos

@dataclass
class Foto:
    imagem: object            # caminho, bytes ou PIL.Image
    item: str                 # nº do item, ex. "3.2"
    nome: str                 # nome do item, ex. "Paredes"
    data_hora: str            # ex. "25/10/2026 09:25"
    grupo: str | None = None  # fotos iguais compartilham o grupo; só a 1ª vai ao PDF
    repetidas: int = 0        # cópias extras que o app não mandou


@dataclass
class Video:
    """Vídeo do item no PDF (quadro_video). O conversor (snapshot_para_laudo) usa o próprio objeto Foto do vídeo,
    com .id e .duracao_ms; aqui serve para dicionários montados à mão."""
    imagem: object = None     # poster frame (caminho, bytes ou PIL); None = quadro escuro
    item: str = ""
    nome: str = ""
    data_hora: str = ""
    id: str = ""
    duracao_ms: int | None = None


def _como_video(v):
    """Video, objeto do conversor (Foto + .id/.duracao_ms) ou dict -> objeto com imagem/item/nome/data_hora/id."""
    if isinstance(v, dict):
        return Video(v.get("imagem", v.get("poster")), str(v.get("item") or ""), str(v.get("nome") or ""),
                     str(v.get("data_hora") or ""), str(v.get("id") or ""), v.get("duracao_ms"))
    return v


def _chave(imagem, lado, qualidade):
    """Chave de cache: caminho+mtime+tamanho, ou hash do conteúdo."""
    h = hashlib.sha1(f"{lado}|{qualidade}|".encode())
    if isinstance(imagem, (str, Path)):
        p = Path(imagem).resolve()
        st = p.stat()
        h.update(f"{p}|{st.st_mtime_ns}|{st.st_size}".encode())
    elif isinstance(imagem, (bytes, bytearray)):
        h.update(imagem)
    elif isinstance(imagem, Image.Image):
        h.update(f"{imagem.mode}{imagem.size}".encode())
        h.update(imagem.tobytes())
    else:
        h.update(repr(imagem).encode())
    return h.hexdigest()


def _reduzir(tarefa):
    """(chave, imagem, lado, qualidade) -> (chave, bytes JPEG | None, largura, altura). Roda nos processos."""
    chave, imagem, lado, qualidade = tarefa
    try:
        if isinstance(imagem, Image.Image):
            img = imagem
        else:
            img = Image.open(BytesIO(imagem) if isinstance(imagem, (bytes, bytearray)) else imagem)
            # Foto já pronta (a função do laudo reduz e comprime cada foto ao baixar, em paralelo): JPEG no tamanho
            # certo e sem rotação EXIF entra como está — sem abrir nem comprimir de novo (era o gargalo do PDF).
            if (isinstance(imagem, (bytes, bytearray)) and img.format == "JPEG" and max(img.size) <= lado
                    and img.getexif().get(0x0112, 1) == 1):
                return chave, bytes(imagem), img.width, img.height
            if img.format == "JPEG":
                img.draft("RGB", (lado, lado))   # decodifica já reduzido (bem mais rápido)
        img = ImageOps.exif_transpose(img).convert("RGB")
        img.thumbnail((lado, lado), Image.LANCZOS)
        buf = BytesIO()
        img.save(buf, "JPEG", quality=qualidade, optimize=True)
        return chave, buf.getvalue(), img.width, img.height
    except Exception:
        return chave, None, 4, 3


def preparar_fotos(fotos, lado=LADO_MAX_PX, qualidade=QUALIDADE, cache=None, processos=None):
    """Reduz as fotos (em paralelo) e devolve ({id(foto): chave}, {chave: (bytes, w, h)})."""
    pasta = Path(cache) if cache else None
    if pasta:
        pasta.mkdir(parents=True, exist_ok=True)
    chaves, prontas, tarefas = {}, {}, {}
    for f in fotos:
        k = _chave(f.imagem, lado, qualidade)
        chaves[id(f)] = k
        if k in prontas or k in tarefas:
            continue
        arq = pasta / f"{k}.jpg" if pasta else None
        if arq and arq.exists():
            dados = arq.read_bytes()
            prontas[k] = (dados, *Image.open(BytesIO(dados)).size)
        else:
            tarefas[k] = (k, f.imagem, lado, qualidade)

    def guardar(res):
        k, dados, w, h = res
        prontas[k] = (dados, w, h)
        if pasta and dados:
            (pasta / f"{k}.jpg").write_bytes(dados)

    lista = list(tarefas.values())
    if len(lista) <= 8 or processos == 0:   # processos=0: sem multiprocessing (serverless/Lambda não tem /dev/shm)
        for t in lista:
            guardar(_reduzir(t))
    else:
        n = processos or os.cpu_count() or 2
        with ProcessPoolExecutor(max_workers=n) as ex:
            for res in ex.map(_reduzir, lista, chunksize=max(1, len(lista) // (n * 8))):
                guardar(res)
    return chaves, prontas


def _agrupar(fotos):
    """Junta fotos do mesmo grupo: [(representante, n_iguais)]."""
    saida, grupos = [], {}
    for f in fotos:
        if f.grupo and f.grupo in grupos:
            grupos[f.grupo][1] += 1 + f.repetidas
            continue
        par = [f, f.repetidas]
        if f.grupo:
            grupos[f.grupo] = par
        saida.append(par)
    return [(f, n) for f, n in saida]


def _quadro_foto(c, x, y, w, h, raio):
    """Quadro da foto: mesmo tamanho para todas (foto inteira, sem recorte), agora SEM linha — invisível (pedido do
    Tiago, 29/10/2026). Mantida para o caso de voltar o contorno."""
    return


def marca_dagua_data(c, ix, iy, w, h, texto, tam=6.4):
    """Data e hora da foto em branco sobre a própria foto, no canto inferior direito (marca d'água, estilo carimbo de
    câmera), sobre uma tarja escura translúcida: aparece em foto clara e escura. Foto estreita: ano com 2 dígitos."""
    texto = str(texto or "").strip()
    if not texto or w < 8 * mm or h < 6 * mm:
        return
    pad = 0.9 * mm
    caber = lambda t, z: c.stringWidth(t, SANS_B, z) + 2 * pad <= w - 1.6 * mm
    while tam > 4.4 and not caber(texto, tam):
        tam -= 0.2
    if not caber(texto, tam):
        texto = re.sub(r"(\d{2}/\d{2}/)\d{2}(\d{2})", r"\1\2", texto)
        if not caber(texto, tam):
            return
    tw = c.stringWidth(texto, SANS_B, tam)
    alt = tam * 1.5
    x1 = ix + w - 0.8 * mm
    y0 = iy + 0.8 * mm
    c.saveState()
    c.setFillColor(colors.black)
    c.setFillAlpha(0.42)
    c.roundRect(x1 - tw - 2 * pad, y0, tw + 2 * pad, alt, 0.7 * mm, stroke=0, fill=1)
    c.setFillAlpha(1)
    c.setFillColor(colors.white)
    c.setFont(SANS_B, tam)
    c.drawRightString(x1 - pad, y0 + (alt - tam * 0.7) / 2, texto)
    c.restoreState()


FUNDO_VIDEO = colors.HexColor("#202227")   # quadro do vídeo sem poster (e as faixas em volta do poster)
QR_VIDEO = 16 * mm                         # QR do vídeo: pequeno, mas com módulos de ~0,39 mm (link curto)
MARGEM_VIDEO = 1.4 * mm


def _play(c, cx, cy, r):
    """Botão ▶ desenhado (as fontes do PDF não têm o glifo): círculo escuro translúcido, aro e triângulo brancos —
    aparece no poster claro, no escuro e impresso em preto e branco."""
    c.saveState()
    c.setFillColor(colors.black)
    c.setFillAlpha(0.5)
    c.circle(cx, cy, r, stroke=0, fill=1)
    c.setFillAlpha(1)
    c.setStrokeColor(colors.white)
    c.setLineWidth(1.1)
    c.circle(cx, cy, r, stroke=1, fill=0)
    t = r * 0.46
    p = c.beginPath()
    p.moveTo(cx - t * 0.62, cy - t)
    p.lineTo(cx - t * 0.62, cy + t)
    p.lineTo(cx + t * 0.98, cy)
    p.close()
    c.setFillColor(colors.white)
    c.drawPath(p, stroke=0, fill=1)
    c.restoreState()


def _pilula(c, x, y_topo, texto, largura, tam=6.4):
    """Rótulo branco numa tarja escura translúcida (o mesmo estilo da data sobre a foto), alinhado pelo topo."""
    pad = 0.9 * mm
    while tam > 4.6 and c.stringWidth(texto, SANS_X, tam) + 2 * pad > largura:
        tam -= 0.2
    if c.stringWidth(texto, SANS_X, tam) + 2 * pad > largura:
        return
    tw, alt = c.stringWidth(texto, SANS_X, tam), tam * 1.5
    c.saveState()
    c.setFillColor(colors.black)
    c.setFillAlpha(0.5)
    c.roundRect(x, y_topo - alt, tw + 2 * pad, alt, 0.7 * mm, stroke=0, fill=1)
    c.setFillAlpha(1)
    c.setFillColor(colors.white)
    c.setFont(SANS_X, tam)
    c.drawString(x + pad, y_topo - alt + (alt - tam * 0.7) / 2, texto, charSpace=0.3)
    c.restoreState()


def quadro_video(c, fx, fy, fw, fh, numero, data_hora="", duracao="", poster=None, url=None, link_y0=None):
    """Vídeo na grade de fotos, no mesmo tamanho de uma foto: fundo escuro (como um player) com o poster frame
    inteiro dentro, se houver (`poster` = (bytes JPEG, w, h)); ▶ no meio, "VÍDEO n · 0:42" no canto superior
    esquerdo e a data no inferior direito (marca_dagua_data). Com `url`: o quadro inteiro é link (de `link_y0`,
    padrão fy, até o topo — a legenda embaixo também) e um QR no canto superior direito (fundo branco, zona de
    silêncio de 2 módulos) leva ao mesmo endereço — funciona no papel."""
    c.saveState()
    c.setFillColor(FUNDO_VIDEO)
    c.roundRect(fx, fy, fw, fh, 1.2 * mm, stroke=0, fill=1)
    c.restoreState()
    dados = poster[0] if poster else None
    if dados:
        _, iw, ih = poster
        esc = min(fw / iw, fh / ih)
        w, h = iw * esc, ih * esc
        c.drawImage(ImageReader(BytesIO(dados)), fx + (fw - w) / 2, fy + (fh - h) / 2, w, h)
    m = MARGEM_VIDEO
    q = min(QR_VIDEO, fh - 2 * m, fw * 0.45) if url else 0
    xq = fx + fw - m - q
    r = max(2.6 * mm, min(4.4 * mm, fh * 0.15))
    cx = fx + fw / 2
    if url:   # o ▶ não encosta no QR
        cx = min(cx, xq - 1.8 * mm - r)
    _play(c, cx, fy + fh / 2, r)
    rotulo = f"VÍDEO {numero}" if numero else "VÍDEO"
    larg_rot = (xq - 1.2 * mm if url else fx + fw - m) - (fx + m)
    if duracao and pdfmetrics.stringWidth(f"{rotulo} · {duracao}", SANS_X, 5.6) + 1.8 * mm <= larg_rot:
        rotulo = f"{rotulo} · {duracao}"
    _pilula(c, fx + m, fy + fh - m, rotulo, larg_rot)
    marca_dagua_data(c, fx, fy, fw, fh, data_hora)
    if url:
        _qr(c, url, xq, fy + fh - m - q, q, borda=2, fundo=True)
        c.linkURL(url, (fx, fy if link_y0 is None else link_y0, fx + fw, fy + fh), relative=1)


class LinhaDeFotos(Flowable):
    """Até `colunas` fotos lado a lado, em cartões com legenda de 1 linha. Indivisível."""

    def __init__(self, cartoes, tipo, ambiente, colunas, prontas):
        super().__init__()
        # cartoes = [(foto, n_iguais, nº sequencial | None, chave[, tipo do cartão])]; None = espaço vazio,
        # ("vazio", texto) = quadro tracejado com o texto (ex. "SEM FOTO NA ENTRADA"),
        # ("video", vídeo, nº do vídeo, chave do poster | None, url | None[, tipo]) = quadro_video (cartao_video)
        self.cartoes, self.tipo, self.ambiente, self.colunas = cartoes, tipo.upper(), ambiente, colunas
        self.prontas = prontas
        self.larg = (LARGURA_UTIL - ESPACO * (colunas - 1)) / colunas
        dims = [prontas[c[3]][1:] for c in cartoes
                if c and (not isinstance(c[0], str) or (c[0] == "video" and c[3] and prontas.get(c[3], (None,))[0]))]
        verticais = sum(h > w for w, h in dims)
        # caixa 4:3; linha só de fotos verticais fica mais alta
        self.alt_foto = self.larg * (1.25 if dims and verticais == len(dims) else 0.75)

    def wrap(self, *_):
        return LARGURA_UTIL, self.alt_foto + LEGENDA_H + RESPIRO_LINHA

    def _resto(self, c, nome, largura):
        """" · ambiente · item" no espaço da legenda; se não couber, o item tem prioridade (o ambiente está na barra)."""
        texto = f" · {self.ambiente} · {nome}"
        if c.stringWidth(texto, SANS, _f(6.5)) > largura:
            texto = f" · {nome}"
        return _cortar(c, texto, largura, SANS, _f(6.5))

    def draw(self):
        c = self.canv
        y0 = RESPIRO_LINHA
        for i, cartao in enumerate(self.cartoes):
            x = i * (self.larg + ESPACO)
            if not cartao:
                continue
            if isinstance(cartao[0], str):
                if cartao[0] == "video":
                    self._video(c, x, y0, cartao)
                else:
                    self._vazio(c, x, y0, cartao[1])
                continue
            f, iguais, seq, k = cartao[:4]
            explicito = len(cartao) > 4 and cartao[4]
            tipo = cartao[4].upper() if explicito else self.tipo
            cor = _cor_tipo(tipo)
            dados, iw, ih = self.prontas[k]
            # foto inteira na caixa (sem recorte), cantos discretos, sem selo por cima
            fx, fy = x, y0 + LEGENDA_H
            fw, fh = self.larg, self.alt_foto
            c.setFillColor(FUNDO_FOTO)
            c.roundRect(fx, fy, fw, fh, 1.2 * mm, stroke=0, fill=1)
            esc = min(fw / iw, fh / ih)
            w, h = iw * esc, ih * esc
            ix, iy = fx + (fw - w) / 2, fy + (fh - h) / 2
            if dados:
                c.drawImage(ImageReader(BytesIO(dados)), ix, iy, w, h)
                marca_dagua_data(c, ix, iy, w, h, f.data_hora)
            else:
                c.setFont(SANS_I, _f(6.5))
                c.setFillColor(CINZA)
                c.drawCentredString(fx + fw / 2, fy + fh / 2, "foto indisponível")
            # sem selo "+N iguais" sobre a foto (Tiago, 03/11/2026): as repetidas seguem agrupadas, só não aparecem
            # legenda: #0001 · SAÍDA · 1.2 Paredes (a data e a hora vão sobre a foto, em branco)
            yb = y0 + 1.7 * mm
            xl = x + 0.4 * mm
            fim = x + self.larg - 0.4 * mm
            if seq:
                num = f"#{seq:04d}"
                c.setFont(MONO_B, _f(6.2))
                c.setFillColor(NUMERO)
                c.drawString(xl, yb, num)
                xl += c.stringWidth(num, MONO_B, _f(6.2)) + 1.3 * mm
            if explicito:
                c.setFont(SANS_X, _f(5.8))
                c.setFillColor(ESCURO)
                c.drawString(xl, yb, tipo)
                xl += c.stringWidth(tipo, SANS_X, _f(5.8)) + 1.3 * mm
            rotulo = " ".join(x for x in [str(f.item or ""), str(f.nome or "")] if x)
            c.setFont(SANS_B, _f(6.3))
            c.setFillColor(TEXTO)
            c.drawString(xl, yb, _cortar(c, rotulo, max(fim - xl, 4 * mm), SANS_B, _f(6.3)))

    def _video(self, c, x, y0, cartao):
        """Quadro do vídeo (quadro_video) + legenda "VÍDEO n · [TIPO] · 1.2 Paredes" (link também na legenda)."""
        _, v, n, k, url = cartao[:5]
        tipo = cartao[5].upper() if len(cartao) > 5 and cartao[5] else ""
        poster = self.prontas.get(k) if k else None
        quadro_video(c, x, y0 + LEGENDA_H, self.larg, self.alt_foto, n, getattr(v, "data_hora", ""),
                     duracao_video(getattr(v, "duracao_ms", None)), poster, url, link_y0=y0)
        yb, xl, fim = y0 + 1.7 * mm, x + 0.4 * mm, x + self.larg - 0.4 * mm
        num = f"VÍDEO {n}" if n else "VÍDEO"
        c.setFont(MONO_B, _f(6.2))
        c.setFillColor(NUMERO)
        c.drawString(xl, yb, num)
        xl += c.stringWidth(num, MONO_B, _f(6.2)) + 1.3 * mm
        if tipo:
            c.setFont(SANS_X, _f(5.8))
            c.setFillColor(ESCURO)
            c.drawString(xl, yb, tipo)
            xl += c.stringWidth(tipo, SANS_X, _f(5.8)) + 1.3 * mm
        rotulo = " ".join(str(x) for x in [getattr(v, "item", ""), getattr(v, "nome", "")] if x)
        c.setFont(SANS_B, _f(6.3))
        c.setFillColor(TEXTO)
        c.drawString(xl, yb, _cortar(c, rotulo, max(fim - xl, 4 * mm), SANS_B, _f(6.3)))

    def _vazio(self, c, x, y0, texto):
        """Quadro tracejado no lugar da foto (ex. item sem foto na entrada)."""
        c.saveState()
        c.setStrokeColor(CINZA_CLARO)
        c.setLineWidth(0.6)
        c.setDash(2, 1.5)
        c.roundRect(x, y0, self.larg, self.alt_foto + LEGENDA_H, 1.2 * mm, stroke=1, fill=0)
        c.restoreState()
        c.setFont(SANS_X, _f(6))
        c.setFillColor(CINZA)
        c.drawCentredString(x + self.larg / 2, y0 + (self.alt_foto + LEGENDA_H) / 2 - 1 * mm, texto.upper())


def intercalar_videos(fotos, videos, itens, item_de):
    """Põe cada vídeo logo depois das fotos do SEU item (item sem foto: depois das fotos dos itens anteriores),
    sem mexer na ordem das fotos. `itens` = itens do ambiente (ordem pelo "numero"); `item_de(x)` = nº do item da
    foto/vídeo. Vídeo de item desconhecido vai para o fim. Usado no PDF e na web (mesma ordem)."""
    ordem = {str(it.get("numero")): i for i, it in enumerate(itens or [])}
    saida = list(fotos)
    for vd in videos:
        oi = ordem.get(str(item_de(vd)))
        if oi is None:
            saida.append(vd)
            continue
        pos = 0
        for k, x in enumerate(saida):
            ox = ordem.get(str(item_de(x)))
            if ox is not None and ox <= oi:
                pos = k + 1
        saida.insert(pos, vd)
    return saida


def videos_no_fim(fotos, videos, itens, item_de):
    """Vídeos por último no ambiente (Tiago, 03/11/2026): todas as fotos primeiro, na ordem de sempre, e depois os
    vídeos na ordem dos itens (1.1 Teto, 1.2 Paredes…). Vídeo de item desconhecido vai para o fim. PDF e web usam."""
    ordem = {str(it.get("numero")): i for i, it in enumerate(itens or [])}
    fim = len(ordem)
    vids = sorted(enumerate(videos), key=lambda t: (ordem.get(str(item_de(t[1])), fim), t[0]))
    return list(fotos) + [v for _, v in vids]


def cartao_video(v, numero, chaves, link_externo, tipo=None):
    """Cartão de LinhaDeFotos para um vídeo: poster (se veio em v.imagem e foi preparado em `chaves`) e o link
    que abre o vídeo na web (link_video; None sem link_externo)."""
    k = chaves.get(id(v)) if getattr(v, "imagem", None) is not None else None
    cartao = ("video", v, numero, k, link_video(link_externo, getattr(v, "id", "")))
    return cartao + (tipo,) if tipo else cartao


# ---------------------------------------------------------------- blocos

# Nome e número do ambiente em cor (Tiago, 28/11/2026). Entrada: verde escuro; constatação: azul escuro.
# Saída e revistoria: verde escuro no ambiente sem pendência, vermelho (o do "Reprovado") no ambiente com pendência.
VERDE_AMBIENTE = colors.HexColor("#0E5E35")
AZUL_AMBIENTE = colors.HexColor("#1C4BA6")


def cor_titulo_ambiente(laudo):
    return AZUL_AMBIENTE if eh_constatacao(laudo) else VERDE_AMBIENTE


class ComecarNaPagina(ActionFlowable):
    """Os ambientes começam sempre na página 3 (Tiago, 28/11/2026): a 1 e a 2 ficam para o cabeçalho e as dicas.
    Cada instância pula no máximo uma página; use n-1 seguidas. Já na página n ou depois: não faz nada."""

    def __init__(self, n):
        ActionFlowable.__init__(self)
        self.n = n

    def apply(self, doc):
        # página ainda vazia não é pulada: nunca sobra folha em branco no meio do laudo
        if doc.page < self.n and not getattr(doc.frame, "_atTop", True):
            doc.handle_pageBreak()


class BarraAmbiente(Flowable):
    """Faixa clara do ambiente: número (monoespaçado, na cor do tipo) + nome em caixa alta + resumo à direita."""

    ALTURA = 8 * mm

    def __init__(self, numero, nome, resumo="", cor=None, cor_titulo=None):
        super().__init__()
        self.numero, self.nome, self.resumo, self.cor = str(numero), nome, resumo, cor   # cor None = destaque
        self.cor_titulo = cor_titulo   # número + nome na mesma cor (Tiago, 28/11/2026); None = marinho + grafite

    def wrap(self, *_):
        return LARGURA_UTIL, self.ALTURA

    def draw(self):
        c, h = self.canv, self.ALTURA
        cor = self.cor or TEMA.destaque
        c.setStrokeColor(LINHA)
        c.setLineWidth(0.6)
        c.line(0, 0.6 * mm, LARGURA_UTIL, 0.6 * mm)
        num = self.numero.zfill(2) if self.numero.isdigit() else self.numero
        c.setFillColor(self.cor_titulo or NUMERO)
        c.setFont(MONO_B, _f(11.5))
        c.drawString(0, 2.6 * mm, num)
        xn = c.stringWidth(num, MONO_B, _f(11.5)) + 3 * mm if num else 0   # sem número (sugestão de reparos): título na margem
        larg_res = c.stringWidth(self.resumo, SANS, _f(7.6)) + 6 * mm if self.resumo else 0
        c.setFillColor(self.cor_titulo or ESCURO)
        c.setFont(SANS_X, _f(11))
        c.drawString(xn, 2.6 * mm, _cortar(c, self.nome.upper(), LARGURA_UTIL - xn - larg_res, SANS_X, _f(11)),
                     charSpace=0.3)
        if self.resumo:
            c.setFont(SANS, _f(7.6))
            c.setFillColor(CINZA)
            c.drawRightString(LARGURA_UTIL, 2.9 * mm, self.resumo)


def _tabela_itens(itens, cor=None):
    """Tabela ITEM | DESCRIÇÃO (nº do item em monoespaçada)."""
    dados = [[Paragraph("ITEM", estilo_cab), Paragraph("DESCRIÇÃO", estilo_cab)]]
    for it in itens:
        dados.append([
            Paragraph(f'<font name="{MONO_B}" color="{_hex(cor or NUMERO)}" size="{_f(8.5)}">{it["numero"]}</font>'
                      f'<br/>{it["nome"]}',
                      estilo_item),
            Paragraph(it.get("texto") or "—", estilo_desc),
        ])
    t = Table(dados, colWidths=[40 * mm, LARGURA_UTIL - 40 * mm], repeatRows=1)
    t.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, 0), FUNDO_CLARO),
        ("LINEBELOW", (0, 0), (-1, -1), 0.5, LINHA),
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("TOPPADDING", (0, 0), (-1, -1), 1.9 * mm),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 1.9 * mm),
        ("LEFTPADDING", (0, 0), (-1, -1), 2.5 * mm),
        ("RIGHTPADDING", (0, 0), (-1, -1), 2.5 * mm),
    ]))
    return t


class BlocoLink(Flowable):
    """Quadro com QR code + texto + link clicável (visualização externa ou contestação)."""

    def __init__(self, titulo, texto, url, lado_qr=20 * mm, destaque=None):
        super().__init__()
        self.titulo, self.texto, self.url, self.lado = titulo, texto, url, lado_qr
        self.destaque = destaque if destaque is not None else titulo.upper().startswith("CONTESTA")

    def wrap(self, *_):
        return LARGURA_UTIL, self.lado + 5 * mm

    def draw(self):
        c, lado = self.canv, self.lado
        alt = lado + 5 * mm
        c.setStrokeColor(AZUL if self.destaque else LINHA)
        c.setLineWidth(1 if self.destaque else 0.6)
        c.roundRect(0, 0, LARGURA_UTIL, alt, 2 * mm, stroke=1, fill=0)
        qr = QrCodeWidget(self.url)
        x0, y0, x1, y1 = qr.getBounds()
        d = Drawing(lado, lado, transform=[lado / (x1 - x0), 0, 0, lado / (y1 - y0), 0, 0])
        d.add(qr)
        d.drawOn(c, LARGURA_UTIL - lado - 3 * mm, 2.5 * mm)
        larg_txt = LARGURA_UTIL - lado - 12 * mm
        c.setFillColor(AZUL if self.destaque else ESCURO)
        c.setFont(SANS_X, 9.5)
        c.drawString(6 * mm, alt - 7.5 * mm, _cortar(c, self.titulo, larg_txt, SANS_X, 9.5), charSpace=0.3)
        c.setFillColor(TEXTO)
        c.setFont(SANS, 8.8)
        c.drawString(6 * mm, alt - 12.8 * mm, _cortar(c, self.texto, larg_txt, SANS, 8.8))
        c.setFillColor(AZUL if self.destaque else ESCURO)
        c.setFont(MONO_B, 7.8)
        c.drawString(6 * mm, alt - 18.4 * mm, _cortar(c, self.url, larg_txt, MONO_B, 7.8))
        c.linkURL(self.url, (0, 0, LARGURA_UTIL - lado - 6 * mm, alt), relative=1)


def _qr(c, url, x, y, lado, borda=4, fundo=False):
    """QR de lado `lado` em (x, y). `borda` = zona de silêncio em módulos (padrão 4); fundo=True pinta o quadrado
    de branco antes (QR sobre o quadro escuro do vídeo)."""
    if fundo:
        c.saveState()
        c.setFillColor(colors.white)
        c.roundRect(x, y, lado, lado, 0.8 * mm, stroke=0, fill=1)
        c.restoreState()
    qr = QrCodeWidget(url, barBorder=borda)
    x0, y0, x1, y1 = qr.getBounds()
    d = Drawing(lado, lado, transform=[lado / (x1 - x0), 0, 0, lado / (y1 - y0), 0, 0])
    d.add(qr)
    d.drawOn(c, x, y)


def _icone(c, nome, x, y, t, cor):
    """Ícone de traço (estilo das vistorias de referência) num quadrado de lado t; (x, y) = canto inferior esquerdo."""
    c.saveState()
    c.setStrokeColor(cor)
    c.setFillColor(colors.white)
    c.setLineWidth(0.8)
    c.roundRect(x, y, t, t, 0.26 * t, stroke=1, fill=1)
    c.setLineWidth(1.15)
    c.setLineCap(1)
    c.setLineJoin(1)
    if nome == "foto":   # câmera
        c.roundRect(x + 0.2 * t, y + 0.27 * t, 0.6 * t, 0.42 * t, 0.07 * t, stroke=1, fill=0)
        p = c.beginPath()
        p.moveTo(x + 0.38 * t, y + 0.69 * t)
        p.lineTo(x + 0.43 * t, y + 0.77 * t)
        p.lineTo(x + 0.57 * t, y + 0.77 * t)
        p.lineTo(x + 0.62 * t, y + 0.69 * t)
        c.drawPath(p, stroke=1, fill=0)
        c.circle(x + 0.5 * t, y + 0.48 * t, 0.12 * t, stroke=1, fill=0)
    elif nome == "contestacao":   # balão de fala com "!"
        p = c.beginPath()
        p.roundRect(x + 0.2 * t, y + 0.33 * t, 0.6 * t, 0.42 * t, 0.08 * t)
        c.drawPath(p, stroke=1, fill=0)
        p = c.beginPath()
        p.moveTo(x + 0.33 * t, y + 0.33 * t)
        p.lineTo(x + 0.3 * t, y + 0.2 * t)
        p.lineTo(x + 0.45 * t, y + 0.33 * t)
        c.drawPath(p, stroke=1, fill=0)
        c.line(x + 0.5 * t, y + 0.66 * t, x + 0.5 * t, y + 0.5 * t)
        c.circle(x + 0.5 * t, y + 0.42 * t, 0.012 * t, stroke=1, fill=1)
    else:   # documento
        c.rect(x + 0.28 * t, y + 0.2 * t, 0.44 * t, 0.6 * t, stroke=1, fill=0)
        for k in (0.62, 0.5, 0.38):
            c.line(x + 0.36 * t, y + k * t, x + 0.64 * t, y + k * t)
    c.restoreState()


class CartaoLink(Flowable):
    """Cartão da 1ª página (padrão das vistorias de referência): ícone + título, número em destaque (opcional),
    texto, link clicável e um ou dois QR codes com rótulo embaixo ("VISTORIA", "FOTOS", "CONTESTAÇÃO").
    Fundo branco e linha fina; a contestação em azul (regra do padrão Renova)."""

    QR, PAD, ICONE = 22 * mm, 5 * mm, 8.5 * mm
    ESCALA = 0.9   # proporcional ao cartão do cabeçalho (Tiago, 01/11/2026)

    def __init__(self, titulo, icone, texto, url, qrs, numero=None, rotulo_numero="", destaque=False):
        super().__init__()
        self.titulo, self.icone, self.texto, self.url = titulo, icone, texto, url
        self.qrs = [q for q in qrs if q and q[0]]
        self.numero, self.rotulo_numero, self.destaque = numero, rotulo_numero, destaque

    def _larg_txt(self):
        return LARGURA_UTIL / self.ESCALA - 2 * self.PAD - len(self.qrs) * (self.QR + 4 * mm) - 2 * mm

    def wrap(self, *_):
        lt = self._larg_txt()
        self._lin = simpleSplit(self.texto, SANS, 9, lt)
        self._lk = simpleSplit(self.url or "", SANS_B, 8.4, lt)
        h = self.PAD + self.ICONE + 3 * mm + (10 * mm if self.numero is not None else 0)
        h += len(self._lin) * 4.3 * mm + 1.2 * mm + len(self._lk) * 4 * mm + self.PAD
        self._alt = max(h, self.QR + 2 * self.PAD + 5 * mm)
        return LARGURA_UTIL, self._alt * self.ESCALA

    def draw(self):
        c, alt, pad = self.canv, self._alt, self.PAD
        c.scale(self.ESCALA, self.ESCALA)
        LU = LARGURA_UTIL / self.ESCALA
        cor = AZUL if self.destaque else NUMERO
        c.setStrokeColor(AZUL if self.destaque else LINHA)
        c.setLineWidth(1 if self.destaque else 0.7)
        c.roundRect(0, 0, LU, alt, 2.5 * mm, stroke=1, fill=0)
        yi = alt - pad - self.ICONE
        _icone(c, self.icone, pad, yi, self.ICONE, cor)
        c.setFillColor(AZUL if self.destaque else ESCURO)
        c.setFont(SANS_X, 12)
        c.drawString(pad + self.ICONE + 3 * mm, yi + self.ICONE / 2 - 1.5 * mm, self.titulo)
        y = yi - 3 * mm
        if self.numero is not None:
            c.setFillColor(NUMERO)
            c.setFont(SANS_X, 22)
            n = _num(self.numero)
            c.drawString(pad, y - 7 * mm, n)
            c.setFillColor(CINZA)
            c.setFont(SANS, 9.5)
            c.drawString(pad + c.stringWidth(n, SANS_X, 22) + 2.5 * mm, y - 7 * mm, self.rotulo_numero)
            y -= 10 * mm
        c.setFillColor(TEXTO)
        c.setFont(SANS, 9)
        for ln in self._lin:
            y -= 4.3 * mm
            c.drawString(pad, y + 1.2 * mm, ln)
        y -= 1.2 * mm
        c.setFillColor(cor)
        c.setStrokeColor(cor)
        c.setLineWidth(0.4)
        y_lk_topo = y + 1 * mm
        for ln in self._lk:
            y -= 4 * mm
            c.setFont(SANS_B, 8.4)
            c.drawString(pad, y + 1.2 * mm, ln)
            c.line(pad, y + 0.7 * mm, pad + c.stringWidth(ln, SANS_B, 8.4), y + 0.7 * mm)
        if self.url:
            c.linkURL(self.url, (pad, y, pad + self._larg_txt(), y_lk_topo), relative=1)
        x = LU - pad - self.QR
        yq = (alt - self.QR) / 2 + 2 * mm
        for url, rotulo in self.qrs:
            _qr(c, url, x, yq, self.QR)
            c.linkURL(url, (x, yq, x + self.QR, yq + self.QR), relative=1)
            c.setFillColor(CINZA_CLARO)
            c.setFont(SANS_B, 6.4)
            c.drawCentredString(x + self.QR / 2, yq - 3.4 * mm, rotulo, charSpace=0.9)
            x -= self.QR + 4 * mm


def cartoes_da_vistoria(link_externo, link_contestacao, n_midias, dias, texto_fotos):
    """Cartão "Fotos e vídeos" (QR VISTORIA = laudo online, QR FOTOS = galeria) da 1ª página e, se houver link,
    o cartão "Contestação" (o laudo usa cartao_contestacao no fim, antes das assinaturas: pedido do Tiago, 29/10/2026)."""
    return cartao_fotos(link_externo, n_midias, texto_fotos) + cartao_contestacao(link_contestacao, dias)


def cartao_fotos(link_externo, n_midias, texto_fotos):
    """Cartão "Fotos e vídeos" da 1ª página."""
    story = []
    if link_externo:
        story += [CartaoLink("Fotos e vídeos", "foto", texto_fotos, link_fotos(link_externo),
                             [(link_fotos(link_externo), "FOTOS"), (link_externo, "VISTORIA")],
                             numero=n_midias, rotulo_numero="fotos e vídeos nesta vistoria"),
                  Spacer(1, 4 * mm)]
    return story


def cartao_contestacao(link_contestacao, dias):
    """Cartão "Contestação" (link + QR), no fim do laudo, logo antes das assinaturas."""
    story = []
    if link_contestacao:
        prazo = f"Você tem {_num(dias)} {'dia' if dias == 1 else 'dias'}" if dias else "Você tem o prazo indicado neste laudo"
        story += [CartaoLink("Contestação", "contestacao",
                             f"{prazo} para revisar as informações e, se necessário, registrar a sua contestação "
                             "pelo link abaixo ou pelo QR code.", link_contestacao,
                             [(link_contestacao, "CONTESTAÇÃO")], destaque=True)]
        story = [Spacer(1, 5 * mm), KeepTogether(story)]
    return story


def titulo_exibicao(titulo, tipo=None):
    """Título como aparece no laudo (página 1, faixa do topo, web): sem "LAUDO DE" — "VISTORIA DE ENTRADA",
    "VISTORIA DE SAÍDA", "VISTORIA DE CONSTATAÇÃO" e "REVISTORIA" (nunca "VISTORIA DE REVISTORIA")."""
    t = " ".join(str(titulo or "").split()).upper()
    if t.startswith("LAUDO DE "):
        t = t[len("LAUDO DE "):]
    elif t == "LAUDO":
        t = ""
    if t in ("", "VISTORIA") and tipo:
        t = f"VISTORIA DE {str(tipo).upper()}"
    if t == "VISTORIA DE REVISTORIA":
        t = "REVISTORIA"
    return t or "VISTORIA"


class TituloLaudo(Flowable):
    """Título do laudo. centralizado=True (laudos de entrada/saída/constatação/revistoria): título sem "LAUDO DE"
    no centro da página, na cor do tipo, entre dois filetes da mesma cor (o tipo já está no título, sem selo).
    Padrão (parecer): título à esquerda e selo do tipo à direita."""

    def __init__(self, titulo, tipo, cor=None, centralizado=False):
        super().__init__()
        self.centralizado = centralizado
        self.titulo = titulo_exibicao(titulo, tipo) if centralizado else titulo.upper()
        self.tipo = tipo.upper()
        self.cor = cor or _cor_tipo(self.tipo)

    def _na_capa(self):
        """Com a capa nova (faixa com logo), o título já vai na faixa: aqui não desenha nada."""
        na_capa = ((ESTILO_CAPA in ("claro", "escuro", "minimal") and LOGO_CINZA.exists())
                   or ESTILO_CAPA == "ref")
        return self.centralizado and na_capa and not (PL.tem_marca(TEMA.pers) and TEMA.logo)

    def wrap(self, *_):
        return LARGURA_UTIL, (0 if self._na_capa() else 10 * mm)

    def draw(self):
        c = self.canv
        if self._na_capa():
            return
        if self.centralizado:
            tam = 15
            while tam > 12 and c.stringWidth(self.titulo, SANS_X, tam) + tam * 0.06 * len(self.titulo) > LARGURA_UTIL - 40 * mm:
                tam -= 0.5
            esp = tam * 0.06
            tw = c.stringWidth(self.titulo, SANS_X, tam) + esp * (len(self.titulo) - 1)
            meio, y = LARGURA_UTIL / 2, 4 * mm
            c.setFillColor(self.cor)
            c.setFont(SANS_X, tam)
            c.drawString(meio - tw / 2, y, self.titulo, charSpace=esp)
            # filetes na cor do tipo, dos dois lados (mesma largura: o título fica no eixo da página)
            vao, ym = 5 * mm, y + tam * 0.36
            larg = min(28 * mm, meio - tw / 2 - vao)
            if larg > 4 * mm:
                c.setStrokeColor(LINHA)
                c.setLineWidth(0.8)
                c.setLineCap(1)
                c.line(meio - tw / 2 - vao - larg, ym, meio - tw / 2 - vao, ym)
                c.line(meio + tw / 2 + vao, ym, meio + tw / 2 + vao + larg, ym)
            return
        selo = self.tipo
        sw = c.stringWidth(selo, SANS_X, 9.5) + 8 * mm
        c.setFillColor(self.cor)
        c.roundRect(LARGURA_UTIL - sw, 3 * mm, sw, 7 * mm, 3.5 * mm, stroke=0, fill=1)
        c.setFillColor(colors.white)
        c.setFont(SANS_X, 9.5)
        c.drawCentredString(LARGURA_UTIL - sw / 2, 5.4 * mm, selo, charSpace=0.8)
        c.setFillColor(self.cor)
        c.setFont(SANS_X, 18)
        c.drawString(0, 4 * mm, _cortar(c, self.titulo, LARGURA_UTIL - sw - 4 * mm, SANS_X, 18))


class CartaoDestaque(Flowable):
    """Cartão do cabeçalho: o essencial do laudo em negrito, prazo realçado e resumo numérico. Com
    d["imobiliaria"] = {"nome"}, a 1ª faixa é IMOBILIÁRIA (logo + nome, maior que os demais campos) com o código
    do laudo à direita, e o imóvel vem logo abaixo na largura toda. Filete à esquerda: d["cor"] (cor do tipo)."""

    PAD = 5 * mm
    FAIXA = 1.5 * mm      # filete azul à esquerda
    ROT = 3.9 * mm        # espaço do rótulo acima do valor
    SEP = 3.2 * mm        # entre faixas (com linha fina no meio)
    JUNTA = 1.8 * mm      # entre duas faixas de dados do mesmo grupo (sem linha no meio)
    COL_COD = 52 * mm
    ALT_BASE = 16 * mm    # faixa do prazo + números
    LARG_PRAZO = 62 * mm
    ALT_FAX = 6 * mm      # faixa do "faxinado"
    ALT_FORA = 3.6 * mm   # linha discreta "Concluída a X do endereço"
    ALT_IMOB = 9.5 * mm   # logo/nome da imobiliária
    ESCALA = 0.9          # o cartão inteiro, proporcional (Tiago, 01/11/2026): textos, filetes e espaços

    def __init__(self, d):
        super().__init__()
        self.d = d

    def wrap(self, *_):
        d, P = self.d, self.PAD
        self.LU = LARGURA_UTIL / self.ESCALA   # largura interna: depois de escalar, o cartão tem a largura útil
        self.x0 = self.FAIXA + P
        self.larg = self.LU - self.x0 - P
        self.p_end = Paragraph(d["imovel"] or "—", estilo_endereco)
        self.imob = d.get("imobiliaria")
        larg_end = self.larg if self.imob else self.larg - self.COL_COD - 4 * mm
        _, h_end = self.p_end.wrap(larg_end, 999)
        self.h1 = self.ROT + max(h_end, 6 * mm)
        self.h0 = self.ROT + self.ALT_IMOB if self.imob else 0
        self.lc = (self.larg - 2 * 4 * mm) / 3
        # faixas de 3 colunas: (rótulo, parágrafo)
        self.linhas = []
        self.junta = set(d.get("linhas_juntas") or [])
        n_partes = self.n_partes = d.get("n_faixas_partes", 0)
        self.lcs = []
        for k, linha in enumerate(d["linhas"]):
            cel = [(r, v if isinstance(v, NomesDoPapel) else Paragraph(v or "—", est)) for r, v, est in linha]
            # duas partes na faixa (locadores e locatários): meia largura cada, em vez de 1/3 com a 3ª coluna vazia
            lc = {1: self.larg, 2: (self.larg - 4 * mm) / 2}.get(len(cel), self.lc) if k < n_partes else self.lc   # faixas das partes: 1 item = largura toda, 2 = metade
            self.lcs.append(lc)
            self.linhas.append((cel, self.ROT + max(p.wrap(lc, 999)[1] for _, p in cel)))
        self.extras = []
        for r, v in d["extras"]:
            p = Paragraph(v or "—", estilo_extra)
            self.extras.append((r, p, p.wrap(self.lc, 999)[1]))
        self.h4s = [self.ROT - 0.6 * mm + max(h for *_, h in self.extras[i:i + 3])
                    for i in range(0, len(self.extras), 3)]
        self.base = bool(d.get("numeros"))   # faixa prazo + números (o parecer não usa)
        self.altura = (2 * P + self.h1 + (self.h0 + self.SEP if self.imob else 0)
                       + sum((self.JUNTA if k in self.junta else self.SEP) + h for k, (_, h) in enumerate(self.linhas))
                       + (self.SEP + self.ALT_BASE if self.base else 0)
                       + (self.SEP * 0.8 + self.ALT_FAX if d["faxinado"] is not None else 0)
                       + sum(self.SEP * 0.8 + h for h in self.h4s)
                       + (self.SEP * 0.8 + self.ALT_FORA if d.get("fora_local") else 0))
        return LARGURA_UTIL, self.altura * self.ESCALA

    def _divisor(self, y):
        c = self.canv
        c.setStrokeColor(LINHA)
        c.setLineWidth(0.6)
        c.line(self.x0, y, self.x0 + self.larg, y)

    def draw(self):
        c, d, x0 = self.canv, self.d, self.x0
        c.scale(self.ESCALA, self.ESCALA)
        c.setStrokeColor(LINHA)
        c.setLineWidth(0.6)
        c.roundRect(0, 0, self.LU, self.altura, 2 * mm, stroke=1, fill=0)
        y = self.altura - self.PAD
        xc = x0 + self.larg - self.COL_COD
        alto = self.h0 if self.imob else self.h1

        if self.imob:
            # 0) IMOBILIÁRIA: logo + nome em destaque (maior que os demais campos)
            _rotulo(c, x0, y - 2.6 * mm, "Imobiliária")
            yb = y - self.h0
            # Nome à esquerda; logo pequeno no canto direito da faixa, longe do nome (Tiago, 15/11/2026).
            lw = 0
            if TEMA.logo:
                _, iw, ih = TEMA.logo
                la = self.ALT_IMOB + 1.2 * mm
                lw = min(38 * mm, iw * la / ih)
                _desenhar_logo(c, xc - 10 * mm - lw, yb - 0.7 * mm, lw, la, alinhar="centro")
            c.setFont(SANS_X, 14)
            c.setFillColor(ESCURO)
            c.drawString(x0, yb + 2.3 * mm, _cortar(c, self.imob["nome"], xc - (20 * mm + lw if lw else 6 * mm) - x0, SANS_X, 14))
        else:
            # 1) imóvel (bem visível) ao lado do código
            _rotulo(c, x0, y - 2.6 * mm, _cortar(c, d["rotulo_imovel"].upper(), self.larg - self.COL_COD - 8 * mm,
                                                 SANS_B, 6.6))
            self.p_end.drawOn(c, x0, y - self.h1)
        c.setStrokeColor(LINHA)
        c.line(xc - 3 * mm, y - alto, xc - 3 * mm, y)
        _rotulo(c, xc, y - 2.6 * mm, d.get("rotulo_codigo") or "Código do laudo")
        c.setFont(MONO_B, 11.5)
        c.setFillColor(ESCURO)
        c.drawString(xc, y - self.ROT - 4.6 * mm, _cortar(c, d["codigo"], self.COL_COD, MONO_B, 11.5))
        y -= alto
        if self.imob:
            # 1) imóvel na largura toda
            y -= self.SEP / 2
            self._divisor(y)
            y -= self.SEP / 2
            _rotulo(c, x0, y - 2.6 * mm, _cortar(c, d["rotulo_imovel"].upper(), self.larg, SANS_B, 6.6))
            self.p_end.drawOn(c, x0, y - self.h1)
            y -= self.h1
        # 2) faixas de 3 colunas (vistoria, vistoriador, solicitante; laudo, impressão, metragem)
        for k, (cel, h_linha) in enumerate(self.linhas):
            if k in self.junta:
                y -= self.JUNTA
            else:
                y -= self.SEP / 2
                self._divisor(y)
                y -= self.SEP / 2
            lc = self.lcs[k]
            for i, (r, p) in enumerate(cel):
                x = x0 + i * (lc + 4 * mm)
                _rotulo(c, x, y - 2.6 * mm, r, cor=cor_papel(r) if k < self.n_partes else CINZA)
                _, h = p.wrap(lc, 999)
                p.drawOn(c, x, y - self.ROT - h)
            y -= h_linha
        if self.base:
            y = self._faixa_base(c, d, x0, y)
        self._resto(c, d, x0, y)

    def _faixa_base(self, c, d, x0, y):
        y -= self.SEP / 2
        self._divisor(y)
        y -= self.SEP / 2
        # 3) prazo de contestação (realce azul) + resumo numérico
        ab, lp = self.ALT_BASE, self.LARG_PRAZO
        yb = y - ab
        c.setStrokeColor(AZUL)
        c.setLineWidth(1)
        c.roundRect(x0, yb, lp, ab, 1.6 * mm, stroke=1, fill=0)
        _rotulo(c, x0 + 3.5 * mm, y - 4 * mm, "Prazo de contestação", AZUL)
        c.setFont(SANS_X, 14)
        c.setFillColor(AZUL)
        c.drawString(x0 + 3.5 * mm, y - 10.4 * mm, _cortar(c, (d["prazo"] or "—").upper(), lp - 7 * mm, SANS_X, 14))
        if d["prazo_obs"]:
            c.setFillColor(CINZA)
            c.setFont(SANS, 7)
            c.drawString(x0 + 3.5 * mm, y - 14.8 * mm, _cortar(c, d["prazo_obs"], lp - 7 * mm, SANS, 7))
        xs = x0 + lp + 4 * mm
        ls = (x0 + self.larg - xs) / len(d["numeros"])
        for i, (r, v) in enumerate(d["numeros"]):
            x = xs + i * ls
            if i:
                c.setStrokeColor(LINHA)
                c.line(x, yb + 2 * mm, x, y - 2 * mm)
            px = x + (3.5 * mm if i else 1 * mm)
            _rotulo(c, px, y - 4 * mm, r)
            tam = 15
            while tam > 10 and c.stringWidth(str(v), SANS_X, tam) > ls - 5 * mm:
                tam -= 0.5   # texto longo (ex. duração) encolhe em vez de cortar
            c.setFont(SANS_X, tam)
            c.setFillColor(ESCURO)
            c.drawString(px, y - 11 * mm, _cortar(c, str(v), ls - 5 * mm, SANS_X, tam))
        return yb

    def _resto(self, c, d, x0, y):
        # 4) faxinado: selo verde (sim) / laranja (não) + frase
        if d["faxinado"] is not None:
            y -= self.SEP * 0.4
            self._divisor(y)
            y -= self.SEP * 0.4
            sim = bool(d["faxinado"])
            selo = "FAXINADO" if sim else "NÃO FAXINADO"
            sw = c.stringWidth(selo, SANS_X, 7.5) + 0.4 * len(selo) + 2 * mm
            c.setFillColor(ESCURO)
            c.setFont(SANS_X, 7.5)
            c.drawString(x0, y - self.ALT_FAX / 2 - 1.1 * mm, selo, charSpace=0.4)
            frase = ("Este imóvel foi faxinado para a realização da vistoria." if sim
                     else "Este imóvel não foi faxinado para a realização da vistoria.")
            c.setFont(SANS, 8.4)
            c.setFillColor(TEXTO)
            c.drawString(x0 + sw + 1 * mm, y - self.ALT_FAX / 2 - 1.1 * mm, "· " + frase)
            y -= self.ALT_FAX
        # 5) dados secundários
        for n, h4 in enumerate(self.h4s):
            y -= self.SEP * 0.4
            self._divisor(y)
            y -= self.SEP * 0.4
            for i, (r, p, h) in enumerate(self.extras[n * 3:n * 3 + 3]):
                x = x0 + i * (self.lc + 4 * mm)
                _rotulo(c, x, y - 2.6 * mm, r, tam=6)
                p.drawOn(c, x, y - self.ROT + 0.6 * mm - h)
            y -= h4
        # 6) conclusão fora do endereço: linha discreta (ponto laranja + texto cinza)
        if d.get("fora_local"):
            y -= self.SEP * 0.4
            self._divisor(y)
            y -= self.SEP * 0.4
            yb = y - self.ALT_FORA + 1 * mm
            c.setFillColor(CINZA)
            c.circle(x0 + 0.9 * mm, yb + 0.8 * mm, 0.6 * mm, stroke=0, fill=1)
            c.setFont(SANS_I, 7.5)
            c.setFillColor(CINZA)
            c.drawString(x0 + 3 * mm, yb, d["fora_local"])


def _dias_prazo(valor):
    """10, "10" ou "10 dias" -> 10 (None se não houver número)."""
    if isinstance(valor, int):
        return valor
    dig = "".join(ch for ch in str(valor or "") if ch.isdigit())
    return int(dig) if dig else None


def _destaques(laudo, n_amb, n_itens, n_midias, pers=None):
    """Separa os dados do cabeçalho (chaves próprias ou rótulos de "info") dos secundários. Com o nome da
    imobiliária (personalização ou solicitante), ela ganha a 1ª faixa do cartão e sai da faixa de 3 colunas."""
    extras = list(laudo.get("info", []))

    def tirar(chave, *prefixos):
        achado = ""
        for par in list(extras):
            if par[0].strip().lower().startswith(prefixos):
                extras.remove(par)
                achado = achado or par[1]
        return laudo.get(chave) or achado

    imovel = tirar("imovel", "imóvel", "imovel", "endereço")
    tipo_imovel = tirar("tipo_imovel", "tipo de imóvel", "tipo do imóvel")
    rot = " · ".join(x for x in ["Imóvel vistoriado",
                                 f"Cód. {laudo['imovel_codigo']}" if laudo.get("imovel_codigo") else "",
                                 tipo_imovel] if x)
    dias = _dias_prazo(tirar("prazo_contestacao", "prazo"))
    metragem = tirar("metragem", "metragem", "área")
    data_hora = tirar("data_hora", "data e hora", "data da vistoria")
    vistoriador = tirar("vistoriador", "vistoriador")
    # vistoria em equipe: um vistoriador por linha (o líder primeiro); o rótulo vai para o plural
    rot_vist = "Vistoriadores" if "\n" in str(vistoriador or "") else "Vistoriador(a)"
    vistoriador = "<br/>".join(x for x in str(vistoriador or "").split("\n") if x.strip())
    solicitante = tirar("solicitante", "solicitante")
    data_laudo = tirar("data_laudo", "data do laudo")
    impresso = laudo.get("impresso_em") or datetime.now().strftime("%d/%m/%Y %H:%M")
    garantia = tirar("garantia", "garantia")
    # garantia locatícia: sempre no cartão da entrada e da saída ("—" sem informação); nos demais, só se houver
    com_garantia = bool(garantia) or _sem_acento(laudo.get("tipo") or "") in ("entrada", "saida")
    nome_imob = ((pers or {}).get("nome_exibicao") or "").strip() or unescape(solicitante or "")
    if nome_imob:
        tirar("revisao", "revisão", "revisao")   # quem revisou não vai no laudo impresso
        resto = ([("Data do laudo", data_laudo, estilo_destaque)]
                 + ([("Garantia", garantia, estilo_destaque)] if com_garantia else []))
        linhas = [[("Data e hora da vistoria", data_hora, estilo_destaque),
                   (rot_vist, vistoriador, estilo_destaque), ("Metragem", metragem, estilo_metragem)]]
        linhas += [resto[i:i + 3] for i in range(0, len(resto), 3)]
    else:
        linhas = [[("Data e hora da vistoria", data_hora, estilo_destaque),
                   (rot_vist, vistoriador, estilo_destaque), ("Solicitante", solicitante, estilo_destaque)],
                  [("Data do laudo", data_laudo, estilo_destaque), ("Metragem", metragem, estilo_metragem)]]
        if com_garantia:
            linhas.append([("Garantia", garantia, estilo_destaque)])
    # partes do contrato na 1ª faixa (Locador, Locatário, Fiador…), como no padrão antigo do Tiago (30/10/2026)
    # um nome por linha, com um marcador na cor do papel (dois locadores não se confundem com um só)
    partes = [(r, NomesDoPapel(v, cor_papel(r), estilo_destaque), estilo_destaque)
              for r, v in laudo.get("partes_cabecalho") or []]
    # 2 partes (locadores e locatários) na mesma faixa; 3 ou mais seguem em faixas de 3
    por_faixa = 2 if len(partes) == 2 else 3
    n_partes = len(range(0, len(partes), por_faixa))
    linhas = [partes[i:i + por_faixa] for i in range(0, len(partes), por_faixa)] + linhas
    # as duas faixas de dados da vistoria (data/vistoriador/metragem e laudo/impressão/garantia) ficam juntas, sem linha
    juntas = [n_partes + 1] if len(linhas) > n_partes + 1 else []
    return {
        "linhas_juntas": juntas,
        "n_faixas_partes": n_partes,
        # cartão: código do CONTRATO (o da imobiliária); o código da Renova fica no título e no rodapé (25/11/2026)
        "codigo": laudo.get("codigo_contrato") or "—",
        "rotulo_codigo": "Código do contrato",
        "imovel": imovel,
        "rotulo_imovel": rot,
        "imobiliaria": {"nome": PL.nome_imobiliaria(nome_imob)} if nome_imob else None,
        "cor": _cor_tipo(laudo.get("tipo") or "Entrada"),
        "linhas": linhas,
        # constatação não tem contestação (Tiago, 28/11/2026): sem prazo, sem link e sem QR
        "prazo": "Não se aplica" if eh_constatacao(laudo) else f"{dias} {'dia' if dias == 1 else 'dias'}" if dias else "",
        "prazo_obs": "a constatação não tem contestação" if eh_constatacao(laudo)
                     else laudo.get("prazo_obs", "corridos, a contar da posse do imóvel"),
        # a duração da vistoria é só interna (Tiago, 30/10/2026): fica no painel, não vai ao laudo
        "numeros": [("Ambientes", _num(n_amb)), ("Itens", _num(n_itens)), ("Fotos/vídeos", _num(n_midias))],
        "faxinado": laudo.get("faxinado"),
        "extras": extras,
        "fora_local": _texto_fora_local(laudo.get("concluida_fora_do_local")),
    }


def _distancia(m):
    """850 -> "850 m"; 1200 -> "1,2 km"; 15400 -> "15 km"."""
    m = float(m)
    if m < 1000:
        return f"{round(m):.0f} m"
    km = m / 1000
    return (f"{km:.1f}".replace(".", ",") if km < 10 else f"{km:.0f}") + " km"


def _texto_fora_local(dado):
    """{"distancia_m": 1200} -> "Concluída a 1,2 km do endereço do imóvel." (None/sem distância -> "")."""
    if not dado:
        return ""
    dist = dado.get("distancia_m") if isinstance(dado, dict) else dado
    try:
        return f"Vistoria concluída a {_distancia(dist)} do endereço do imóvel."
    except (TypeError, ValueError):
        return "Vistoria concluída fora do endereço do imóvel."


# ---------------------------------------------------------------- páginas

def _canvas_numerado(codigo, estat, rotulo="Laudo", gerado_em=""):
    """Canvas que conhece o total de páginas para escrever "Página X de Y"."""

    class Numerado(rl_canvas.Canvas):
        def __init__(self, *a, **k):
            super().__init__(*a, **k)
            self._paginas = []
            self._tarde = []   # desenhos que dependem do total de páginas (TextoComPaginas), por página

        def showPage(self):
            self._paginas.append(dict(self.__dict__))
            self._tarde = []
            self._startPage()

        def save(self):
            total = len(self._paginas)
            estat["paginas"] = total
            for estado in self._paginas:
                self.__dict__.update(estado)
                for desenhar in self._tarde:
                    desenhar(self, total)
                self._rodape(total)
                super().showPage()
            super().save()

        def _rodape(self, total):
            self.saveState()
            self.setStrokeColor(LINHA)
            self.setLineWidth(0.5)
            self.line(MARGEM, 10.5 * mm, A4[0] - MARGEM, 10.5 * mm)
            pag = f"Página {self._pageNumber} de {total}"
            larg_txt = LARGURA_UTIL - self.stringWidth(f"{rotulo} {codigo} · {pag}", MONO_B, 7) - 4 * mm
            linha_imob = TEMA.pers.get("rodape") or ""
            if linha_imob:
                # linha da imobiliária (contato) + atribuição Renova, menor, logo abaixo
                self.setFont(SANS_B, 7)
                self.setFillColor(TEXTO)
                self.drawString(MARGEM, 6.8 * mm, _cortar(self, linha_imob, larg_txt, SANS_B, 7))
                self.setFont(SANS, 6)
                self.setFillColor(CINZA)
                self.drawString(MARGEM, 3.6 * mm, _cortar(self, "Vistoria realizada por " + RODAPE, LARGURA_UTIL,
                                                          SANS, 6))
            else:
                self.setFont(SANS, 7)
                self.setFillColor(CINZA)
                self.drawString(MARGEM, 6.8 * mm, _cortar(self, RODAPE_EMPRESA, larg_txt, SANS, 7))
                self.setFont(SANS_B, 7)
                self.setFillColor(TEXTO)
                self.drawString(MARGEM, 3.6 * mm, RODAPE_EMAIL)
            self.setFont(MONO_B, 7)
            self.setFillColor(ESCURO)
            self.drawRightString(A4[0] - MARGEM, 6.8 * mm, pag)
            self.setFont(MONO, 7)
            self.setFillColor(CINZA)
            self.drawRightString(A4[0] - MARGEM - self.stringWidth(pag, MONO_B, 7), 6.8 * mm, f"{rotulo} {codigo} · ")
            if gerado_em:   # quando este PDF foi gerado (identifica a versão); discreto, abaixo do nº da página
                self.setFont(SANS, 6)
                self.drawRightString(A4[0] - MARGEM, 3.6 * mm, f"Gerado em {gerado_em}")
            self.restoreState()

    return Numerado


def _cabecalho_marca(c, laudo):
    """1ª página white-label: faixa na cor principal com o logo da imobiliária (placa branca) e o nome de
    exibição; atribuição discreta "Vistoria realizada por RENOVA" à direita (sempre presente)."""
    alt = ALTURA_FAIXA
    topo = A4[1]
    c.setFillColor(TEMA.marca)
    c.rect(0, topo - alt, A4[0], alt, stroke=0, fill=1)
    c.setFillColor(TEMA.destaque)
    c.rect(0, topo - alt - 1.2 * mm, A4[0], 1.2 * mm, stroke=0, fill=1)
    # placa branca com o logo (qualquer logo fica legível, com ou sem fundo transparente)
    pw, ph = 52 * mm, 24 * mm
    px, py = MARGEM, topo - alt + (alt - ph) / 2
    c.setFillColor(colors.white)
    c.roundRect(px, py, pw, ph, 2.5 * mm, stroke=0, fill=1)
    _desenhar_logo(c, px + 3 * mm, py + 3 * mm, pw - 6 * mm, ph - 6 * mm, alinhar="centro")
    xn = px + pw + 7 * mm
    larg = A4[0] - MARGEM - xn
    nome = TEMA.pers.get("nome_exibicao") or laudo.get("solicitante") or ""
    c.setFillColor(colors.white)
    c.setFont(SANS_X, 16)
    c.drawString(xn, topo - alt / 2 + 1.5 * mm, _cortar(c, nome, larg, SANS_X, 16))
    c.setFont(SANS_B, 8.5)
    c.setFillColor(_clarear(TEMA.marca, 0.7))
    c.drawString(xn, topo - alt / 2 - 4.5 * mm, _cortar(c, titulo_exibicao(laudo.get("titulo"), laudo.get("tipo")), larg,
                                                        SANS_B, 8.5), charSpace=0.6)
    # atribuição Renova (discreta, sempre presente)
    c.setFont(SANS_X, 8)
    c.setFillColor(colors.white)
    c.drawRightString(A4[0] - MARGEM, topo - alt + 4.2 * mm, "RENOVA", charSpace=2.2)
    w = c.stringWidth("RENOVA", SANS_X, 8) + 2.2 * 6
    c.setFont(SANS, 6.5)
    c.setFillColor(_clarear(TEMA.marca, 0.7))
    c.drawRightString(A4[0] - MARGEM - w - 1.5 * mm, topo - alt + 4.2 * mm, "Vistoria realizada por")


ALTURA_FAIXA = 36 * mm   # faixa da 1ª página (o banner original tem 51 mm)
_FAIXA_CACHE = {}


def _faixa_renova():
    """Banner Renova mais baixo, sem distorcer: logo e ícones à esquerda, prédios à direita e o meio preenchido
    esticando uma fatia do próprio fundo (gradiente vertical + linha azul). Cacheado por processo."""
    if "img" in _FAIXA_CACHE:
        return _FAIXA_CACHE["img"]
    img = None
    try:
        b = Image.open(BANNER).convert("RGB")
        w, h = b.size
        alvo = round(h * A4[0] / ALTURA_FAIXA)
        if alvo <= w:
            img = b
        else:
            corte = int(w * 0.815)   # entre "TECNOLOGIA" e os prédios
            esq, dir_ = b.crop((0, 0, corte, h)), b.crop((corte, 0, w, h))
            meio_w = alvo - esq.width - dir_.width
            fatia = b.crop((corte - 2, 0, corte + 2, h)).resize((meio_w, h))
            img = Image.new("RGB", (alvo, h))
            img.paste(esq, (0, 0))
            img.paste(fatia, (esq.width, 0))
            img.paste(dir_, (esq.width + meio_w, 0))
        buf = BytesIO()
        img.save(buf, "JPEG", quality=88)
        buf.seek(0)
        img = ImageReader(buf)
    except Exception:   # noqa: BLE001 — sem banner: faixa lisa
        img = None
    _FAIXA_CACHE["img"] = img
    return img


# Padrão (29/10/2026, aprovado pelo Tiago): ref — cabeçalho compacto da vistoria de referência, em vetor: logo, menu
# com ícones, tipo e código da vistoria à direita, linha azul. Outras: cabecalho_claro (prédios) | banner (faixa escura
# antiga) | claro | escuro | banner_cheio | minimal | faixa_fina
ESTILO_CAPA = os.environ.get("LAUDO_CAPA", "ref")
LOGO_CINZA, LOGO_BRANCO = ASSETS / "logo_renova_cinza.png", ASSETS / "logo_renova_branco.png"


def _logo_renova(c, x, y, alt, branco=False):
    """Logo Renova (prédios) com altura `alt`; devolve a largura usada (0 sem o arquivo)."""
    arq = LOGO_BRANCO if branco else LOGO_CINZA
    if not arq.exists():
        return 0
    img = ImageReader(str(arq))
    iw, ih = img.getSize()
    w = alt * iw / ih
    c.drawImage(img, x, y, w, alt, mask="auto")
    return w


def _capa_renova(c, escuro=False, laudo=None):
    """Cabeçalho da 1ª página. Escuro: faixa preta lisa, logo branco (detalhe azul), RENOVA + "VISTORIAS ·
    SEGURANÇA · TECNOLOGIA", filete vertical e, à direita, o tipo da vistoria (na cor do tipo) e o código; linha
    azul fina embaixo (como no banner antigo). Claro: o mesmo em fundo branco com linha cinza."""
    laudo = laudo or {}
    alt = ALTURA_CAPA
    topo = A4[1]
    base = topo - alt
    if escuro:
        c.setFillColor(ESCURO)
        c.rect(0, base, A4[0], alt, stroke=0, fill=1)
        c.setFillColor(AZUL)
        c.rect(0, base, A4[0], 0.9 * mm, stroke=0, fill=1)
    lh = 18 * mm
    yl = base + (alt - lh) / 2 + 0.4 * mm
    w = _logo_renova(c, MARGEM, yl, lh, branco=escuro)
    xt = MARGEM + w + 5.5 * mm
    meio = yl + lh / 2
    c.setFillColor(colors.white if escuro else ESCURO)
    c.setFont(SANS_X, 21)
    c.drawString(xt, meio - 0.6 * mm, "RENOVA", charSpace=6)
    larg_nome = c.stringWidth("RENOVA", SANS_X, 21) + 6 * 5
    c.setFillColor(CINZA_CLARO if escuro else CINZA)
    c.setFont(SANS, 6.4)
    c.drawString(xt + 0.5 * mm, meio - 5.6 * mm, "VISTORIAS  ·  SEGURANÇA  ·  TECNOLOGIA", charSpace=1.2)
    # à direita: tipo do laudo + código, separados por um filete vertical
    tipo = laudo.get("tipo") or ""
    titulo = titulo_exibicao(laudo.get("titulo"), tipo)
    codigo = str(laudo.get("codigo") or "")
    xd = A4[0] - MARGEM
    c.setFont(SANS_X, 11)
    tw = c.stringWidth(titulo, SANS_X, 11) + 0.8 * len(titulo)
    c.setFont(MONO_B, 9)
    cw = c.stringWidth(codigo, MONO_B, 9)
    xs = xd - max(tw, cw) - 7 * mm
    if xs > xt + larg_nome + 8 * mm:
        c.setStrokeColor(colors.Color(1, 1, 1, 0.22) if escuro else LINHA)
        c.setLineWidth(0.6)
        c.line(xs, meio - 7 * mm, xs, meio + 7 * mm)
    cor = _cor_tipo(tipo)
    c.setFillColor(_clarear(cor, 0.25) if escuro else cor)
    c.setFont(SANS_X, 11)
    c.drawRightString(xd, meio + 0.6 * mm, titulo, charSpace=0.8)
    c.setFillColor(colors.white if escuro else ESCURO)
    c.setFont(MONO_B, 9)
    c.drawRightString(xd, meio - 5.2 * mm, codigo)
    if not escuro:
        c.setStrokeColor(LINHA)
        c.setLineWidth(0.6)
        c.line(MARGEM, base, A4[0] - MARGEM, base)


ALTURA_CAPA = 32 * mm


def _capa_minimal(c, laudo):
    """Branco e editorial: logo cinza + RENOVA à esquerda; à direita o tipo do laudo grande e o código; filete."""
    topo = A4[1]
    y = topo - 24 * mm
    w = _logo_renova(c, MARGEM, y - 1 * mm, 13 * mm)
    c.setFillColor(ESCURO)
    c.setFont(SANS_X, 13)
    c.drawString(MARGEM + w + 3.5 * mm, y + 4.2 * mm, "RENOVA", charSpace=4)
    c.setFillColor(CINZA)
    c.setFont(SANS, 5.8)
    c.drawString(MARGEM + w + 3.6 * mm, y + 0.6 * mm, "VISTORIAS · SEGURANÇA · TECNOLOGIA", charSpace=1)
    tipo = laudo.get("tipo") or ""
    titulo = titulo_exibicao(laudo.get("titulo"), tipo)
    c.setFillColor(_cor_tipo(tipo))
    c.setFont(SANS_X, 15)
    c.drawRightString(A4[0] - MARGEM, y + 4 * mm, titulo, charSpace=0.6)
    c.setFillColor(CINZA)
    c.setFont(MONO_B, 8.5)
    c.drawRightString(A4[0] - MARGEM, y - 0.4 * mm, str(laudo.get("codigo") or ""))
    c.setStrokeColor(LINHA)
    c.setLineWidth(0.6)
    c.line(MARGEM, y - 5 * mm, A4[0] - MARGEM, y - 5 * mm)


AZUL_MARCA = colors.HexColor("#045CFB")   # azul da linha do cabeçalho (mesmo da marca)
DIVISOR_CAPA = colors.HexColor("#B4B8C1")


def _svg_path(c, d, T):
    """Caminho no formato SVG simples (M/L/C/Z, coordenadas absolutas) para o canvas, com T(x, y) -> pontos."""
    p = c.beginPath()
    for cmd, args in re.findall(r"([MLCZ])([^MLCZ]*)", d):
        n = [float(v) for v in re.findall(r"-?\d+(?:\.\d+)?", args)]
        if cmd == "M":
            p.moveTo(*T(*n[:2]))
        elif cmd == "L":
            for i in range(0, len(n), 2):
                p.lineTo(*T(*n[i:i + 2]))
        elif cmd == "C":
            for i in range(0, len(n), 6):
                p.curveTo(*T(*n[i:i + 2]), *T(*n[i + 2:i + 4]), *T(*n[i + 4:i + 6]))
        else:
            p.close()
    return p


CINZA_LOGO, TORRE_LOGO = colors.HexColor("#5E5F61"), colors.HexColor("#044DCD")
AZUL_ICONE, TEXTO_MENU = colors.HexColor("#1A6EFA"), colors.HexColor("#4B4F57")


def _marca_renova(c, x, y_topo, alt):
    """Logo Renova em vetor (prédios + torre azul + RENOVA), com a altura `alt`; devolve a largura.
    Coordenadas do desenho original: x 100–474, y 78–422 (y para baixo)."""
    k = alt / 344
    T = lambda X, Y: (x + (X - 100) * k, y_topo - (Y - 78) * k)   # noqa: E731
    c.saveState()
    c.setStrokeColor(CINZA_LOGO)
    c.setLineJoin(0)
    c.setLineWidth(4.6 * k)
    for d in ("M186,344 C182,300 187,245 183,197 L248,167.5", "M248,209 L248,124 L329,81 L325,344",
              "M327.5,194 L381,221 L381,344"):
        c.drawPath(_svg_path(c, d, T), stroke=1, fill=0)
    c.setLineWidth(7.5 * k)
    c.drawPath(_svg_path(c, "M248,167 L248,210", T), stroke=1, fill=0)
    c.setLineWidth(4 * k)
    c.setLineJoin(1)
    c.setFillColor(TORRE_LOGO)
    c.drawPath(_svg_path(c, "M232,209 L262,209 C257,232 252,256 252.5,276 C253,300 255,322 256.5,344 L236,344 "
                            "C237.5,322 240,300 240.5,276 C241,256 237,232 232,209 Z", T), stroke=1, fill=1)
    # RENOVA: Poppins Medium, caixa de 370 de largura a partir de x 102, linha de base 420
    tam = 78 * k
    w = c.stringWidth("RENOVA", SANS_B, tam)
    esp = (370 * k - w) / 5
    c.setFillColor(colors.HexColor("#292F36"))
    c.setFont(SANS_B, tam)
    c.drawString(*T(100, 420), "RENOVA", charSpace=esp)
    c.restoreState()
    return 374 * k


def _icone_menu(c, qual, cx, cy, alt):
    """Ícones do menu (contorno azul): vistorias (escudo), seguranca (engrenagem), tecnologia (rede)."""
    k = alt / 62
    c.saveState()
    c.setStrokeColor(AZUL_ICONE)
    c.setLineWidth(5 * k)
    c.setLineJoin(1)
    c.setLineCap(1)
    if qual == "vistorias":
        T = lambda X, Y: (cx + (X - 633.5) * k, cy - (Y - 318.5) * k)   # noqa: E731
        c.drawPath(_svg_path(c, "M633.5,288 C624,294.5 615,297.5 608.5,297.5 L608.5,318 C608.5,334 619,344.5 "
                                "633.5,349.5 C648,344.5 658.5,334 658.5,318 L658.5,297.5 C652,297.5 643,294.5 "
                                "633.5,288 Z", T), stroke=1, fill=0)
        c.drawPath(_svg_path(c, "M622,318.5 L630.5,327 L646,310.5", T), stroke=1, fill=0)
    elif qual == "seguranca":
        p = c.beginPath()
        for i in range(32):
            a = 2 * math.pi * i / 32 - math.pi / 2
            r = (31.5 if i % 4 in (1, 2) else 24.5) * k
            (p.lineTo if i else p.moveTo)(cx + r * math.cos(a), cy - r * math.sin(a))
        p.close()
        c.drawPath(p, stroke=1, fill=0)
        c.circle(cx, cy, 10 * k, stroke=1, fill=0)
    else:
        rn = 7.5
        for dx, dy in ((-22.5, -22.5), (22.5, -22.5), (-22.5, 22.5), (22.5, 22.5)):
            a = math.atan2(dy, dx)
            c.line(cx + math.cos(a) * rn * k, cy - math.sin(a) * rn * k,
                   cx + (dx - math.cos(a) * rn) * k, cy - (dy - math.sin(a) * rn) * k)
            c.circle(cx + dx * k, cy - dy * k, rn * k, stroke=1, fill=0)
        c.circle(cx, cy, (rn + 1) * k, stroke=1, fill=0)
    c.restoreState()


AZUL_MARCA = colors.HexColor("#045CFB")   # azul da linha do cabeçalho (mesmo da marca)
DIVISOR_CAPA = colors.HexColor("#B4B8C1")
MENU_CAPA = (("vistorias", "VISTORIAS"), ("seguranca", "SEGURANÇA"), ("tecnologia", "TECNOLOGIA"))


def _capa_ref(c, laudo):
    """Cabeçalho compacto (modelo de referência), todo em vetor: logo Renova, divisor, VISTORIAS / SEGURANÇA /
    TECNOLOGIA com o ícone em cima; à direita a identificação da vistoria (tipo na cor do tipo e o código); linha
    azul na largura útil."""
    topo, xd = A4[1], A4[0] - MARGEM
    alt = 18.5 * mm
    y_topo = topo - 7 * mm
    larg = _marca_renova(c, MARGEM, y_topo, alt)
    meio = y_topo - alt / 2
    xdiv = MARGEM + larg + 7 * mm
    c.setStrokeColor(DIVISOR_CAPA)
    c.setLineWidth(0.6)
    c.line(xdiv, meio - 8 * mm, xdiv, meio + 8 * mm)
    passo = 24 * mm
    for i, (qual, nome) in enumerate(MENU_CAPA):
        cx = xdiv + 15 * mm + i * passo
        _icone_menu(c, qual, cx, meio + 2.6 * mm, 7.2 * mm)
        c.setFont(SANS_B, 6.6)
        c.setFillColor(TEXTO_MENU)
        esp = 0.7
        c.drawString(cx - (c.stringWidth(nome, SANS_B, 6.6) + esp * (len(nome) - 1)) / 2, meio - 6.4 * mm, nome,
                     charSpace=esp)
    fim_menu = xdiv + 15 * mm + 2 * passo + 10 * mm
    tipo = laudo.get("tipo") or ""
    titulo = titulo_exibicao(laudo.get("titulo"), tipo)
    codigo = str(laudo.get("codigo") or "")
    livre = xd - fim_menu - 8 * mm
    tam = 13
    while tam > 9 and c.stringWidth(titulo, SANS_X, tam) + 0.05 * tam * len(titulo) > livre:
        tam -= 0.5
    tw = c.stringWidth(titulo, SANS_X, tam) + 0.05 * tam * (len(titulo) - 1)
    cw = c.stringWidth(codigo, MONO_B, 10)
    c.setFillColor(_cor_tipo(tipo))
    c.setFont(SANS_X, tam)
    c.drawRightString(xd, meio + 1 * mm, titulo, charSpace=0.05 * tam)
    c.setFillColor(ESCURO)
    c.setFont(MONO_B, 10)
    c.drawRightString(xd, meio - 4.8 * mm, codigo)
    xs = xd - max(tw, cw) - 6 * mm
    if xs > fim_menu:
        c.setStrokeColor(DIVISOR_CAPA)
        c.line(xs, meio - 8 * mm, xs, meio + 8 * mm)
    yl = topo - 30 * mm
    c.setStrokeColor(AZUL_MARCA)
    c.setLineWidth(1)
    c.line(MARGEM, yl, xd, yl)


def _capa_faixa_fina(c):
    """Faixa preta fina (16 mm): logo branco + RENOVA à esquerda, slogan à direita, linha azul embaixo."""
    alt, topo = 16 * mm, A4[1]
    c.setFillColor(ESCURO)
    c.rect(0, topo - alt, A4[0], alt, stroke=0, fill=1)
    c.setFillColor(AZUL)
    c.rect(0, topo - alt, A4[0], 0.8 * mm, stroke=0, fill=1)
    w = _logo_renova(c, MARGEM, topo - alt + 3.2 * mm, 10 * mm, branco=True)
    c.setFillColor(colors.white)
    c.setFont(SANS_X, 12)
    c.drawString(MARGEM + w + 3 * mm, topo - alt + 6.2 * mm, "RENOVA", charSpace=4)
    c.setFillColor(CINZA_CLARO)
    c.setFont(SANS, 6.2)
    c.drawRightString(A4[0] - MARGEM, topo - alt + 6.6 * mm, "VISTORIAS  ·  SEGURANÇA  ·  TECNOLOGIA", charSpace=1.2)


def _topo(laudo):
    def primeira(c, _doc):
        c.saveState()
        faixa = _faixa_renova() if BANNER.exists() and ESTILO_CAPA == "banner" else None
        if PL.tem_marca(TEMA.pers) and TEMA.logo:
            _cabecalho_marca(c, laudo)
        elif ESTILO_CAPA in ("claro", "escuro") and LOGO_CINZA.exists():
            _capa_renova(c, escuro=ESTILO_CAPA == "escuro", laudo=laudo)
        elif ESTILO_CAPA == "ref":
            _capa_ref(c, laudo)
        elif ESTILO_CAPA == "cabecalho_claro" and CABECALHO_CLARO.exists():
            img = ImageReader(str(CABECALHO_CLARO))   # largura da página, sem distorcer
            iw, ih = img.getSize()
            c.drawImage(img, 0, A4[1] - A4[0] * ih / iw, A4[0], A4[0] * ih / iw)
        elif ESTILO_CAPA == "banner_cheio" and BANNER.exists():
            img = ImageReader(str(BANNER))
            iw, ih = img.getSize()
            c.drawImage(img, 0, A4[1] - A4[0] * ih / iw, A4[0], A4[0] * ih / iw)
        elif ESTILO_CAPA == "minimal" and LOGO_CINZA.exists():
            _capa_minimal(c, laudo)
        elif ESTILO_CAPA == "faixa_fina" and LOGO_BRANCO.exists():
            _capa_faixa_fina(c)
        elif faixa:
            c.drawImage(faixa, 0, A4[1] - ALTURA_FAIXA, A4[0], ALTURA_FAIXA)
        else:
            c.setFillColor(ESCURO)
            c.rect(0, A4[1] - ALTURA_FAIXA, A4[0], ALTURA_FAIXA, stroke=0, fill=1)
        c.restoreState()

    def demais(c, _doc):
        # cabeçalho fino e claro: marca à esquerda, título · código à direita, filete na cor de destaque
        c.saveState()
        y = A4[1] - 8.5 * mm
        if PL.tem_marca(TEMA.pers) and TEMA.logo:   # white-label: nome da imobiliária no lugar de RENOVA
            c.setFont(SANS_X, 8.5)
            c.setFillColor(TEMA.marca)
            c.drawString(MARGEM, y, _cortar(c, (TEMA.pers.get("nome_exibicao") or "").upper(), 80 * mm, SANS_X, 8.5),
                         charSpace=1)
        else:
            lw = _logo_renova(c, MARGEM, y - 1.2 * mm, 5 * mm) if ESTILO_CAPA != "banner" else 0
            c.setFont(SANS_X, 9)
            c.setFillColor(ESCURO)
            c.drawString(MARGEM + (lw + 1.8 * mm if lw else 0), y, "RENOVA", charSpace=3)
        codigo = laudo.get("codigo", "")
        c.setFont(MONO_B, 7.5)
        c.setFillColor(ESCURO)
        c.drawRightString(A4[0] - MARGEM, y, codigo)
        c.setFont(SANS, 7)
        c.setFillColor(CINZA)
        c.drawRightString(A4[0] - MARGEM - c.stringWidth(codigo, MONO_B, 7.5) - 2 * mm, y,
                          titulo_exibicao(laudo.get("titulo"), laudo.get("tipo")).capitalize() + "  ·")
        c.setStrokeColor(LINHA)
        c.setLineWidth(0.5)
        c.line(MARGEM, y - 3 * mm, A4[0] - MARGEM, y - 3 * mm)
        c.restoreState()

    return primeira, demais


# ---------------------------------------------------------------- textos-padrão

EXTENSO = ["zero", "um", "dois", "três", "quatro", "cinco", "seis", "sete", "oito", "nove", "dez", "onze", "doze",
           "treze", "quatorze", "quinze", "dezesseis", "dezessete", "dezoito", "dezenove", "vinte"]
MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro",
         "novembro", "dezembro"]   # minúsculas: "1 de novembro de 2026" (norma culta)

CONSIDERACOES_PADRAO = (
    "O locatário terá <b>{prazo} dias corridos</b>, a contar da posse do imóvel, para contestar este laudo; "
    "somente será aceita a contestação feita pelo link disponibilizado neste documento. Não havendo manifestação "
    "do locatário nesse prazo, fica caracterizada sua concordância com os itens descritos neste relatório, sem "
    "possibilidade de contestação na rescisão do contrato. O locatário é responsável por testar todas as tomadas "
    "do imóvel antes de ligar qualquer aparelho elétrico, eximindo o locador e a administradora de qualquer "
    "responsabilidade por danos causados pelo uso indevido da eletricidade. Também cabe ao locatário trocar os "
    "segredos das fechaduras principais, para maior segurança, eximindo o locador e a administradora de qualquer "
    "responsabilidade.")

CUIDADOS_PADRAO = [
    ("Aquecedor", "faça a manutenção preventiva anual com técnico habilitado e mantenha o ambiente ventilado, "
                  "sem obstruir as saídas de ar e o duto de exaustão."),
    ("Ar-condicionado", "limpe os filtros a cada 30 dias e faça a higienização completa com técnico habilitado "
                        "ao menos uma vez por ano."),
    ("Cortina de vidro", "mantenha os trilhos limpos e lubrificados; abra e feche as folhas com suavidade, sem "
                         "forçar travas e roldanas."),
    ("Banheiros", "ventile o ambiente após o banho para evitar mofo e não descarte papel, absorventes ou outros "
                  "objetos no vaso sanitário."),
    ("Calhas, ralos e sifões", "limpe periodicamente para evitar entupimentos, infiltrações e mau cheiro, "
                               "principalmente antes da época de chuvas."),
    ("Hidromassagem e piscina", "mantenha o tratamento da água e a limpeza em dia; nunca ligue a bomba da "
                                "hidromassagem com a água abaixo dos bicos."),
    ("Pisos e mobília", "use protetores nos pés dos móveis, evite arrastá-los e limpe com produtos neutros, sem "
                        "materiais abrasivos."),
    ("Portas, azulejos e rejunte", "evite pregos e fitas adesivas, limpe o rejunte com produto adequado e não "
                                   "deixe as portas baterem com o vento."),
    ("Quintal e jardim", "regue e pode as plantas com frequência, recolha as folhas e mantenha os ralos externos "
                         "desobstruídos."),
    ("Teto", "observe sinais de umidade, manchas ou trincas e comunique a administradora assim que surgirem, "
             "evitando danos maiores."),
    ("Tela de proteção", "verifique periodicamente a fixação e o estado da tela; não apoie objetos nela nem "
                         "permita que crianças ou animais se pendurem."),
]
TELAS_PADRAO = ("O LOCADOR não assume responsabilidade pelas telas de proteção instaladas no imóvel, cabendo ao "
                "locatário verificar periodicamente suas condições de segurança e providenciar manutenção ou "
                "substituição sempre que necessário.")

GLOSSARIO = [   # termos oficiais (docs/PADRAO_IA_v1.md)
    ("Pintura nova", "pintura em primeiro uso, recém-aplicada, sem marcas."),
    ("Pintura em bom estado", "pintura já usada, com marcas leves de uso, sem necessidade imediata de repintura."),
    ("Pintura velha", "pintura desgastada pelo tempo, com perda de cor, manchas ou falhas de cobertura."),
    ("Novo", "sem uso, em perfeito estado."),
    ("Em bom estado", "com marcas normais de uso, como sujeira leve ou pequenos riscos, sem prejuízo ao uso."),
    ("Com desgastes", "com desgaste visível pelo uso (riscos, lascas, descascados), ainda em condições de uso."),
    ("Danificado", "sem condições de uso ou com defeito muito aparente, descrito no próprio item."),
]
# Região de Piracicaba (Tiago, 30/11/2026): o terceiro estado da pintura é "usada", não "velha".
GLOSSARIO_PIRACICABA = [(("Pintura usada", d) if t == "Pintura velha" else (t, d)) for t, d in GLOSSARIO]


def glossario_da_regiao(regiao):
    """Glossário do laudo para a região da imobiliária; None = o padrão."""
    return GLOSSARIO_PIRACICABA if _sem_acento(str(regiao or "")).strip().upper() == "PIRACICABA" else None


GLOSSARIO_CONSTATACAO = [   # só no laudo de constatação (Tiago, 28/11/2026)
    ("Manutenção", "avaliação da qualidade ou da necessidade de reparos durante a locação."),
    ("Benfeitorias", "melhorias ou adequações feitas no imóvel para aprimorar a funcionalidade, o conforto ou a estética."),
    ("Renovação de contrato", "registro das condições atuais do imóvel, usado como base para prorrogar o contrato de "
                              "locação vigente."),
    ("Sugestão de reparos", "indicação de melhorias ou correções necessárias para manter o imóvel em condições "
                            "adequadas de uso e habitabilidade."),
]
TITULO_GLOSSARIO_CONSTATACAO = "NA CONSTATAÇÃO: O QUE CADA TERMO SIGNIFICA"


def eh_constatacao(laudo):
    return "constata" in str((laudo or {}).get("tipo") or "").lower()


TEXTO_LEGAL_PADRAO = (
    "Este laudo foi elaborado nos termos da Lei nº 8.245/91 (Lei do Inquilinato), art. 22, inciso V, e art. 23, "
    "inciso III. Tem caráter estético e de acabamento: registra o estado aparente do imóvel no momento da vistoria, "
    "sem avaliar estrutura, fundações, instalações embutidas ou vícios ocultos.")


def _extenso(n):
    return EXTENSO[n] if 0 <= n < len(EXTENSO) else str(n)


def _agora_sp():
    """Agora no horário de Brasília (o servidor roda em UTC: sem isso o carimbo sairia 3 h adiantado)."""
    from zoneinfo import ZoneInfo
    return datetime.now(ZoneInfo("America/Sao_Paulo"))


def _data_extenso(d):
    return f"{d.day} de {MESES[d.month - 1]} de {d.year}"


# Figuras pequenas do quadro "Dicas para uma locação tranquila" (Tiago, 28/11/2026): traço fino numa grade 24×24
# (y para baixo, como SVG). 'l' = linha, 'c' = círculo, 'r' = retângulo (x, y, largura, altura), 'p' = linha quebrada
# (pontos, fecha?). A mesma lista está em painel/src/externo/iconesDicas.ts — mude nos dois.
ICONES_DICAS = {
    "chama": [("p", [(12, 3), (16, 9), (17, 14), (15, 19), (12, 21), (9, 19), (7, 14), (9, 10), (10.5, 12.5)], True)],
    "neve": [("l", 12, 3, 12, 21), ("l", 4.2, 7.5, 19.8, 16.5), ("l", 4.2, 16.5, 19.8, 7.5),
             ("p", [(9.5, 4.5), (12, 7), (14.5, 4.5)], False), ("p", [(9.5, 19.5), (12, 17), (14.5, 19.5)], False)],
    "janela": [("r", 4, 3, 16, 18), ("l", 12, 3, 12, 21), ("l", 4, 12, 20, 12)],
    "gota": [("p", [(12, 3), (17, 11), (18, 15), (16, 19), (12, 21), (8, 19), (6, 15), (7, 11)], True)],
    "ralo": [("c", 12, 12, 9), ("l", 8, 8.5, 16, 8.5), ("l", 6.5, 12, 17.5, 12), ("l", 8, 15.5, 16, 15.5)],
    "ondas": [("p", [(3, 8), (6, 6), (9, 8), (12, 6), (15, 8), (18, 6), (21, 8)], False),
              ("p", [(3, 13), (6, 11), (9, 13), (12, 11), (15, 13), (18, 11), (21, 13)], False),
              ("p", [(3, 18), (6, 16), (9, 18), (12, 16), (15, 18), (18, 16), (21, 18)], False)],
    "sofa": [("r", 7, 5, 10, 6), ("r", 4, 11, 16, 6), ("l", 6, 17, 6, 20), ("l", 18, 17, 18, 20)],
    "porta": [("r", 6, 3, 12, 18), ("c", 15, 12.5, 0.9), ("l", 3, 21, 21, 21)],
    "folha": [("l", 12, 21, 12, 11), ("p", [(12, 11), (7, 9.5), (6, 4), (11, 5)], True),
              ("p", [(12, 15), (17, 13.5), (19, 8), (14, 9)], True)],
    "casa": [("p", [(3, 11.5), (12, 4), (21, 11.5)], False), ("p", [(6, 9.5), (6, 20), (18, 20), (18, 9.5)], False)],
    "tela": [("r", 4, 4, 16, 16), ("l", 9.3, 4, 9.3, 20), ("l", 14.7, 4, 14.7, 20), ("l", 4, 9.3, 20, 9.3),
             ("l", 4, 14.7, 20, 14.7)],
    "raio": [("p", [(13, 3), (6, 13), (11, 13), (10, 21), (18, 10), (13, 10)], True)],
    "chave": [("c", 8, 12, 4), ("l", 12, 12, 21, 12), ("l", 18, 12, 18, 15.5), ("l", 21, 12, 21, 14.5)],
    "certo": [("c", 12, 12, 9), ("p", [(8, 12), (11, 15), (16, 9)], False)],
}
# rótulo da dica (sem acento, minúsculo) → figura; a primeira palavra-chave que aparecer vale; nenhuma = "certo"
ICONE_DA_DICA = [
    ("chama", ("aquecedor", "gas", "fogao", "lareira", "churrasqueira")),
    ("neve", ("ar-condicionado", "ar condicionado", "climatiz")),
    ("tela", ("tela", "rede de protecao")),
    ("janela", ("cortina", "vidro", "janela", "persiana")),
    ("gota", ("banheiro", "chuveiro", "box", "vaso")),
    ("ralo", ("calha", "ralo", "sifao", "esgoto", "caixa de gordura")),
    ("ondas", ("hidro", "piscina", "banheira", "caixa d")),
    ("sofa", ("piso", "mobilia", "movel", "moveis", "armario")),
    ("porta", ("porta", "azulejo", "rejunte", "parede", "pintura")),
    ("folha", ("quintal", "jardim", "planta", "grama")),
    ("casa", ("teto", "telhado", "forro", "laje")),
    ("raio", ("eletric", "tomada", "luz", "lampada", "chuveiro eletrico")),
    ("chave", ("chave", "fechadura", "portao", "controle")),
]


def icone_da_dica(rotulo):
    t = "".join(c for c in unicodedata.normalize("NFD", str(rotulo or "").lower()) if unicodedata.category(c) != "Mn")
    for nome, chaves in ICONE_DA_DICA:
        if any(k in t for k in chaves):
            return nome
    return "certo"


class IconeDica(Flowable):
    """Figura pequena de uma dica: traço fino na cor de destaque."""

    def __init__(self, nome, cor, tam=4.6 * mm):
        super().__init__()
        self.nome, self.cor, self.tam = nome, cor, tam
        self.width = self.height = tam

    def wrap(self, *_):
        return self.tam, self.tam

    def draw(self):
        c, e = self.canv, self.tam / 24.0
        c.saveState()
        c.setStrokeColor(self.cor)
        c.setLineWidth(max(0.6, 1.5 * e))
        c.setLineCap(1)
        c.setLineJoin(1)
        y = lambda v: (24 - v) * e
        for f in ICONES_DICAS.get(self.nome) or ICONES_DICAS["certo"]:
            if f[0] == "l":
                c.line(f[1] * e, y(f[2]), f[3] * e, y(f[4]))
            elif f[0] == "c":
                c.circle(f[1] * e, y(f[2]), f[3] * e, stroke=1, fill=0)
            elif f[0] == "r":
                c.roundRect(f[1] * e, y(f[2] + f[4]), f[3] * e, f[4] * e, 1.2 * e, stroke=1, fill=0)
            else:
                pth = c.beginPath()
                pth.moveTo(f[1][0][0] * e, y(f[1][0][1]))
                for px, py in f[1][1:]:
                    pth.lineTo(px * e, y(py))
                if f[2]:
                    pth.close()
                c.drawPath(pth, stroke=1, fill=0)
        c.restoreState()


class TituloSecao(Flowable):
    """Título de seção: caixa alta em Lato Black e linha fina (sem a linha: `filete=False`, como em AMBIENTES)."""

    def __init__(self, texto, filete=True):
        super().__init__()
        self.texto = texto.upper()
        self.filete = filete

    def wrap(self, *_):
        return LARGURA_UTIL, 10 * mm

    def draw(self):
        c = self.canv
        c.setFillColor(ESCURO)
        c.setFont(SANS_X, _f(10.5))
        c.drawString(0, 4 * mm, self.texto, charSpace=1)
        if self.filete:
            c.setStrokeColor(LINHA)
            c.setLineWidth(0.5)
            c.line(0, 2 * mm, LARGURA_UTIL, 2 * mm)


# ---------------------------------------------------------------- folha final: ASSINATURAS

class TextoComPaginas(Flowable):
    """Parágrafo que cita o total de páginas ("{paginas}"), só conhecido no fim: reserva o espaço medindo com "999"
    e desenha quando o canvas numerado salva (_canvas_numerado chama os pendentes de cada página com o total)."""

    def __init__(self, html, estilo):
        super().__init__()
        self.html, self.estilo = html, estilo

    def wrap(self, larg, alt):
        self._larg = larg
        _, self._alt = Paragraph(self.html.replace("{paginas}", "999"), self.estilo).wrap(larg, alt)
        return larg, self._alt

    def draw(self):
        x, y = self.canv.absolutePosition(0, 0)
        html, estilo, larg, alt = self.html, self.estilo, self._larg, self._alt

        def desenhar(c, total):
            p = Paragraph(html.replace("{paginas}", str(total)), estilo)
            _, a = p.wrap(larg, alt + 50)
            p.drawOn(c, x, y + alt - a)
        pend = getattr(self.canv, "_tarde", None)
        if pend is None:   # canvas sem numeração: sai sem o total
            p = Paragraph(html.replace("com {paginas} páginas e ", "com "), estilo)
            _, a = p.wrap(larg, alt + 50)
            p.drawOn(self.canv, 0, alt - a)
        else:
            pend.append(desenhar)


class CabecalhoPartes(Flowable):
    """LOCADOR / LOCATÁRIOS / OUTRAS PARTES: caixa alta espaçada, azul-escuro (cor dos numerais), linha fina abaixo."""
    ALTURA = 8 * mm

    def __init__(self, texto):
        super().__init__()
        self.texto = texto.upper()

    def wrap(self, *_):
        return LARGURA_UTIL, self.ALTURA

    def draw(self):
        c = self.canv
        # padrão aprovado (docs/PADRAO_LAUDO_IMPRESSO.md): azul-escuro só nos numerais; rótulos em preto forte
        c.setFillColor(ESCURO)
        c.setFont(SANS_X, _f(8.8))
        c.drawString(0, 2.6 * mm, self.texto, charSpace=1.4)
        c.setStrokeColor(LINHA)
        c.setLineWidth(0.5)
        c.line(0, 1.2 * mm, LARGURA_UTIL, 1.2 * mm)


def _check(c, x, y, tam, cor):
    """✓ desenhado (a Poppins não tem o glifo)."""
    c.saveState()
    c.setStrokeColor(cor)
    c.setLineWidth(1.1)
    c.setLineCap(1)
    c.setLineJoin(1)
    p = c.beginPath()
    p.moveTo(x, y + tam * 0.45)
    p.lineTo(x + tam * 0.35, y + tam * 0.1)
    p.lineTo(x + tam, y + tam * 0.85)
    c.drawPath(p, stroke=1, fill=0)
    c.restoreState()


def _desenhar_assinatura(c, tracos, x, y, larg, alt):
    """Assinatura desenhada (traços com x, y entre 0 e 1, y para baixo, caixa 3:1) acima da linha de assinar."""
    if not tracos:
        return
    w = min(larg, alt * 3.0)
    h = w / 3.0
    c.saveState()
    c.setStrokeColor(colors.HexColor("#14233F"))
    c.setLineWidth(0.9)
    c.setLineCap(1)
    c.setLineJoin(1)
    for tr in tracos:
        if not tr:
            continue
        p = c.beginPath()
        p.moveTo(x + tr[0][0] * w, y + (1 - tr[0][1]) * h)
        if len(tr) == 1:
            p.lineTo(x + tr[0][0] * w + 0.3, y + (1 - tr[0][1]) * h)
        for px, py in tr[1:]:
            p.lineTo(x + px * w, y + (1 - py) * h)
        c.drawPath(p, stroke=1, fill=0)
    c.restoreState()


class LinhaAssinaturas(Flowable):
    """Até dois blocos de assinatura lado a lado, sem moldura: espaço para assinar, linha, nome em negrito (nome longo
    quebra em até 2 linhas, sem "…"), o PAPEL em destaque (LOCADOR, LOCATÁRIO, FIADOR… em caixa alta, negrito, na cor
    de destaque — pedido do Tiago, 30/10/2026) seguido de "· CPF ***.456.789-**" e, para quem já assinou pelo link,
    "✓ Assinado digitalmente em ..." em verde."""
    VAO = 12 * mm
    ESPACO_ASSINAR = 20 * mm   # espaço para assinar (pedido do Tiago: mais folga entre as linhas)
    TAM_NOME = 10.2
    TAM_PAPEL = 8.6

    def __init__(self, blocos):
        super().__init__()
        self.blocos = blocos[:2]
        self.assinado = any(b.get("assinado") for b in self.blocos)
        self.larg = (LARGURA_UTIL - self.VAO) / 2
        # espaço em branco (folha "física"): duas linhas de campos para escrever à mão (nome/CPF e qualidade)
        self.nomes = [["", ""] if b.get("em_branco") else self._linhas_nome(b.get("nome")) for b in self.blocos]

    def _linhas_nome(self, nome):
        if not nome:
            return []
        t, tam = unescape(nome), _f(self.TAM_NOME)
        linhas = simpleSplit(t, SANS_X, tam, self.larg)
        if len(linhas) > 2:
            linhas = [linhas[0], " ".join(linhas[1:])]
        def caber(x):   # 3ª linha em diante: junta na 2ª e corta só se ainda não couber
            if pdfmetrics.stringWidth(x, SANS_X, tam) <= self.larg:
                return x
            while x and pdfmetrics.stringWidth(x + "…", SANS_X, tam) > self.larg:
                x = x[:-1]
            return x + "…"
        return [caber(x) for x in linhas]

    def wrap(self, *_):
        extra = max((len(n) for n in self.nomes), default=1)
        return LARGURA_UTIL, self.ESPACO_ASSINAR + (16 if self.assinado else 11.5) * mm + max(0, extra - 1) * 4.4 * mm

    def draw(self):
        c = self.canv
        larg = self.larg
        _, alt = self.wrap()
        y_linha = alt - self.ESPACO_ASSINAR
        for i, b in enumerate(self.blocos):
            x = i * (larg + self.VAO)
            c.setStrokeColor(ESCURO)
            c.setLineWidth(0.7)
            c.line(x, y_linha, x + larg, y_linha)
            _desenhar_assinatura(c, b.get("tracos"), x, y_linha + 0.6 * mm, min(larg * 0.72, 54 * mm), self.ESPACO_ASSINAR - 2.2 * mm)
            y = y_linha - 4.6 * mm
            if b.get("em_branco"):
                # folha física: campos com traço para preencher à mão
                c.setFont(SANS, _f(8.4))
                c.setFillColor(CINZA)
                c.setStrokeColor(LINHA)
                c.setLineWidth(0.4)
                for rot, x2 in (("Nome:", larg), ("CPF:", larg * 0.6), ("Locador · Locatário · Outro:", larg)):
                    c.drawString(x, y, rot)
                    w = c.stringWidth(rot, SANS, _f(8.4)) + 1.5 * mm
                    c.line(x + w, y - 0.6 * mm, x + x2, y - 0.6 * mm)
                    y -= 5 * mm
                continue
            for ln in self.nomes[i]:
                c.setFillColor(ESCURO)
                c.setFont(SANS_X, _f(self.TAM_NOME))
                c.drawString(x, y, ln)
                y -= 4.4 * mm
            # papel em destaque + o resto da linha (CPF) discreto
            linha = unescape(b.get("linha") or "")
            papel, _, resto = linha.partition(" · ")
            tp = _f(self.TAM_PAPEL)
            # "p.p. Fulano" (assina por procuração; Tiago, 28/11/2026) fica como foi escrito, sem caixa alta
            pp = papel.lower().startswith("p.p.")
            esp = 0 if pp else 0.6
            papel = _cortar(c, papel if pp else papel.upper(), larg, SANS_X, tp)
            c.setFillColor(TEMA.destaque)
            c.setFont(SANS_X, tp)
            c.drawString(x, y, papel, charSpace=esp)
            wp = c.stringWidth(papel, SANS_X, tp) + esp * len(papel)
            if resto:
                c.setFillColor(CINZA)
                c.setFont(SANS, _f(8.4))
                c.drawString(x + wp, y, _cortar(c, f"  ·  {resto}", max(larg - wp, 10), SANS, _f(8.4)))
            if b.get("assinado"):
                y -= 4.6 * mm
                _check(c, x, y - 0.2 * mm, 2.6 * mm, VERDE)
                c.setFillColor(VERDE)
                c.setFont(SANS_B, _f(8.2))
                c.drawString(x + 3.8 * mm, y, f"Assinado digitalmente em {b['assinado']}")


class EmpresaParte(Flowable):
    """Empresa (sem moldura): "RAZÃO SOCIAL · CNPJ ..." em negrito + "Pessoa jurídica, representada pelos sócios
    abaixo"; os blocos de assinatura dos sócios vêm logo depois."""

    def __init__(self, titulo, texto, assinado=""):
        super().__init__()
        self.titulo, self.texto, self.assinado = titulo, texto, assinado

    def wrap(self, *_):
        return LARGURA_UTIL, (14 if self.assinado else 10) * mm

    def draw(self):
        c = self.canv
        _, alt = self.wrap()
        c.setFillColor(ESCURO)
        c.setFont(SANS_X, _f(10.2))
        c.drawString(0, alt - 4.2 * mm, _cortar(c, unescape(self.titulo), LARGURA_UTIL, SANS_X, _f(10.2)))
        c.setFillColor(CINZA)
        c.setFont(SANS, _f(8.4))
        c.drawString(0, alt - 8.4 * mm, _cortar(c, unescape(self.texto), LARGURA_UTIL, SANS, _f(8.4)))
        if self.assinado:
            _check(c, 0, alt - 12.8 * mm, 2.6 * mm, VERDE)
            c.setFillColor(VERDE)
            c.setFont(SANS_B, _f(8.2))
            c.drawString(3.8 * mm, alt - 12.6 * mm, f"Assinado digitalmente em {self.assinado}")


estilo_ass_titulo = ParagraphStyle("asst", fontName=SANS_X, fontSize=_f(12), leading=_f(15), textColor=ESCURO)
estilo_ass_sub = ParagraphStyle("asss", fontName=SANS, fontSize=_f(8), leading=_f(11), textColor=CINZA)
estilo_ass_decl = ParagraphStyle("assd", fontName=SANS, fontSize=_f(10.2), leading=_f(15), textColor=TEXTO,
                                 alignment=TA_JUSTIFY)
estilo_ass_rodape = ParagraphStyle("assr", fontName=SANS, fontSize=7.6, leading=10.6, textColor=CINZA_CLARO)
RODAPE_ASSINATURAS = ("Assinaturas digitais registradas com data, hora, IP e o código deste laudo. Quem não assinou "
                      "digitalmente pode assinar nesta folha impressa. Os dados das partes servem só a este laudo e "
                      "não ficam em cadastro.")


def declaracao_assinaturas(fotos, prazo, paginas="{paginas}"):
    """Texto da declaração (paginas=None: sem o nº de páginas, como na versão web)."""
    n = int(fotos or 0)
    fotos_txt = f"{_num(n)} {'foto' if n == 1 else 'fotos'}"
    com = f"com {paginas} páginas e {fotos_txt}" if paginas else f"com {fotos_txt}"
    dias = _dias_prazo(prazo) or 0
    return (f"As partes declaram ter recebido este laudo, {com}, e concordam que ele retrata o estado do imóvel na "
            f"data da vistoria. Em caso de desacordo, terão {dias} {'dia' if dias == 1 else 'dias'} para se "
            "manifestar pelo link de contestação.")


def pagina_assinaturas(laudo, abertura=None):
    """Bloco final ASSINATURAS (laudo["assinaturas"], montado por snapshot_para_laudo.assinaturas_do_laudo): segue
    sempre em página nova, numa folha só de assinaturas (pedido do Tiago, 19/11/2026; antes seguia na mesma página
    e a empresa ficava numa página e a linha do sócio na seguinte). `abertura` (a data do laudo) abre essa folha,
    junto do título. Cada grupo e cada empresa com os seus sócios ficam inteiros na mesma página. Título, referência do laudo e os grupos LOCADOR / LOCATÁRIO / OUTRAS PARTES em duas colunas, sem
    molduras, com bastante espaço para assinar. [] se não houver o bloco (ou o PDF foi pedido sem assinaturas)."""
    ass = laudo.get("assinaturas")
    if not isinstance(ass, dict) or not ass.get("grupos"):
        return []
    from xml.sax.saxutils import escape
    story = [Spacer(1, 5 * mm), Paragraph("ASSINATURAS", estilo_ass_titulo), Spacer(1, 1 * mm)]
    if ass.get("subtitulo"):
        story += [Paragraph(escape(unescape(ass["subtitulo"])), estilo_ass_sub)]
    # sem a declaração e sem o rodapé (pedido do Tiago, 28/10/2026): só as partes e as linhas para assinar
    story += [Spacer(1, 6 * mm)]
    for n_grupo, g in enumerate(ass["grupos"]):
        if n_grupo:
            story.append(Spacer(1, 6 * mm))   # só ENTRE os grupos: um espaço depois do último puxava uma página em branco
        if g.get("em_branco"):   # ninguém cadastrado: a folha fica em branco, só com o título (04/12/2026)
            bloco = [Spacer(1, 150 * mm)]
        else:
            bloco = [CabecalhoPartes(g["titulo"]), Spacer(1, 1 * mm)] if g.get("titulo") else [Spacer(1, 2 * mm)]
        soltos = []   # pessoas seguidas: duas por linha

        def fechar():
            for i in range(0, len(soltos), 2):
                bloco.append(LinhaAssinaturas(soltos[i:i + 2]))
            soltos.clear()
        for it in g["itens"]:
            if it.get("tipo") == "empresa":
                fechar()
                # a empresa nunca se separa das linhas dos sócios que assinam por ela
                emp = [Spacer(1, 4 * mm), EmpresaParte(it["titulo"], it["texto"], it.get("assinado") or "")]
                socios = it.get("socios") or []
                for i in range(0, len(socios), 2):
                    emp.append(LinhaAssinaturas(socios[i:i + 2]))
                bloco.append(KeepTogether(emp))
            else:
                soltos.append(it)
        fechar()
        # quebra de página: o grupo inteiro (título + linhas) fica junto; grupo maior que a página quebra entre linhas.
        # O 1º grupo leva junto a data e o título ASSINATURAS (nada fica órfão no fim da página).
        if not n_grupo:
            # folha nova (sem criar página em branco se já estiver no topo); data, título e o 1º grupo juntos
            story = [PageBreakIfNotEmpty(), KeepTogether(list(abertura or []) + story + bloco)]
        else:
            story += [KeepTogether(bloco)]
    return story


def _itens_texto(itens, cor=None):   # cor: a do ambiente (nº do item na mesma cor do título)
    """Itens em texto corrido: "1.1 - Teto: ..." (nº mono azul, nome em negrito); nível 2 recuado."""
    saida = []
    for it in itens:
        num = str(it["numero"])
        nivel = it.get("nivel") or (2 if num.count(".") >= 2 else 1)
        txt = (f'<font name="{MONO_B}" color="{_hex(cor or NUMERO)}" size="{_f(11.5)}">{num}</font>&nbsp;&nbsp;'
               f'<b>{it["nome"]}:</b> {it.get("texto") or "—"}')
        saida.append(Paragraph(txt, estilo_subitem if nivel >= 2 else estilo_item_txt))
    return saida


def _consideracoes_iniciais(laudo, dias, txt=None):
    """Texto editável da imobiliária (ou o padrão Renova) + parágrafo legal fixo do prazo de contestação
    (txt = PL.textos). `laudo["consideracoes_iniciais"]` explícito (legado) substitui tudo."""
    story = [TituloSecao("Considerações iniciais"), Spacer(1, 1.5 * mm)]
    texto = laudo.get("consideracoes_iniciais")
    prazo = f"{dias} (<b>{_extenso(dias)}</b>)" if dias else "—"
    if texto is None and txt is not None:
        story += [Paragraph(h, estilo_corrido) for h in txt["iniciais"] + txt["legal_iniciais"]]
        texto = ""
    elif texto is None:
        texto = CONSIDERACOES_PADRAO
    if texto:
        story.append(Paragraph(texto.replace("{prazo}", prazo), estilo_corrido))
    if eh_constatacao(laudo):   # glossário próprio da constatação, logo abaixo do texto de abertura
        story += [Spacer(1, 3 * mm), KeepTogether([_glossario(laudo, GLOSSARIO_CONSTATACAO, TITULO_GLOSSARIO_CONSTATACAO)]),
                  Spacer(1, 3 * mm)]
    cuidados = laudo.get("cuidados")
    # as dicas de locação (e o aviso das telas) são só da entrada: a constatação não leva (Tiago, 28/11/2026)
    cuidados = [] if eh_constatacao(laudo) else CUIDADOS_PADRAO if cuidados is None else cuidados
    if cuidados:
        # Em destaque (pedido do Tiago, 29/10/2026): fundo branco com filete azul à esquerda, título e
        # rótulos ("Aquecedor:", "Banheiros:"…) em negrito na cor de destaque (azul Renova ou a da imobiliária).
        cor = TEMA.destaque
        hexa = "#" + cor.hexval()[2:]
        titulo_cuidados = Paragraph(
            f'<font color="{hexa}">DICAS PARA UMA LOCAÇÃO TRANQUILA</font>',
            ParagraphStyle("cui_t", parent=estilo_subtitulo, fontName=SANS_X, fontSize=_f(11.5), leading=_f(15),
                           textColor=cor, spaceBefore=0, spaceAfter=0))
        # cada dica com uma figura pequena na frente (Tiago, 28/11/2026)
        cel = []
        for r, t in cuidados:
            cel += [IconeDica(icone_da_dica(r), cor), Paragraph(f'<font name="{SANS_X}" color="{hexa}">{r}:</font> {t}', estilo_cuidado)]
        if len(cel) % 4:
            cel += ["", ""]
        borda = 5 * mm
        fig = 6.6 * mm
        meia = (LARGURA_UTIL - 2 * borda - 1.5 * mm) / 2
        t = Table([cel[i:i + 4] for i in range(0, len(cel), 4)], colWidths=[fig, meia - fig, fig, meia - fig], spaceBefore=0)
        t.setStyle(TableStyle([("VALIGN", (0, 0), (-1, -1), "TOP"),
                               ("LEFTPADDING", (0, 0), (-1, -1), 0), ("RIGHTPADDING", (0, 0), (-1, -1), 0),
                               ("RIGHTPADDING", (1, 0), (1, -1), 4 * mm),
                               ("TOPPADDING", (0, 0), (-1, -1), 0.6 * mm),
                               ("TOPPADDING", (0, 0), (0, -1), 1.1 * mm), ("TOPPADDING", (2, 0), (2, -1), 1.1 * mm),
                               ("BOTTOMPADDING", (0, 0), (-1, -1), 2.2 * mm)]))
        quadro = Table([[titulo_cuidados], [t]], colWidths=[LARGURA_UTIL])
        quadro.setStyle(TableStyle([
            ("LINEBEFORE", (0, 0), (0, -1), 3, cor),
            ("LEFTPADDING", (0, 0), (-1, -1), borda), ("RIGHTPADDING", (0, 0), (-1, -1), borda),
            ("TOPPADDING", (0, 0), (0, 0), 3.6 * mm), ("BOTTOMPADDING", (0, 0), (0, 0), 2.4 * mm),
            ("TOPPADDING", (0, 1), (0, 1), 0), ("BOTTOMPADDING", (0, 1), (0, 1), 1.6 * mm)]))
        story += [Spacer(1, 2.5 * mm), KeepTogether([quadro])]
        if any(r.lower().startswith("tela") for r, _ in cuidados):
            story += [Spacer(1, 1.5 * mm), Paragraph(laudo.get("aviso_telas") or TELAS_PADRAO, estilo_corrido)]
    return story


def _nao_possui(m):
    """Medidor inexistente no imóvel (ex. gás): possui=False ou ligado="NÃO POSSUI"."""
    return m.get("possui") is False or (isinstance(m.get("ligado"), str)
                                        and _sem_acento(m["ligado"]).startswith("nao possui"))


def _medidores(medidores):
    """Tabela Energia/Água/Gás: situação, nº do medidor e última leitura."""
    dados = [[Paragraph(x, estilo_cab) for x in ("MEDIDOR", "SITUAÇÃO", "Nº DO MEDIDOR", "ÚLTIMA LEITURA")]]
    for m in medidores:
        tipo = str(m.get("tipo", ""))
        masc = _sem_acento(tipo).startswith("gas")
        lig = m.get("ligado")
        if _nao_possui(m):
            dados.append([Paragraph(tipo.upper(), estilo_termo),
                          Paragraph(f'<font name="{SANS_X}" color="{_hex(CINZA)}">NÃO POSSUI</font>', estilo_def),
                          Paragraph("—", estilo_def), Paragraph("—", estilo_def)])
            continue
        if lig is None:
            sit, cor = "NÃO INFORMADO", "#6B6F78"
        else:
            sit = ("LIGADO" if masc else "LIGADA") if lig else ("DESLIGADO" if masc else "DESLIGADA")
            cor = _hex(VERDE if lig else LARANJA)
        dados.append([
            Paragraph(tipo.upper(), estilo_termo),
            Paragraph(f'<font name="{SANS_X}" color="{cor}">{sit}</font>', estilo_def),
            Paragraph(valor_medidor(m.get("numero")), estilo_def),
            Paragraph(valor_medidor(m.get("leitura"), feminino=True), estilo_def),
        ])
    larg = [34 * mm, 38 * mm, 55 * mm, LARGURA_UTIL - 127 * mm]
    t = Table(dados, colWidths=larg, repeatRows=1)
    t.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, 0), FUNDO_CLARO),
        # sem linhas entre as linhas (Tiago, 27/11/2026): limpo como o texto dos ambientes
        ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
        ("TOPPADDING", (0, 0), (-1, -1), 1.8 * mm), ("BOTTOMPADDING", (0, 0), (-1, -1), 1.8 * mm),
        ("LEFTPADDING", (0, 0), (-1, -1), 2.5 * mm), ("RIGHTPADDING", (0, 0), (-1, -1), 2.5 * mm),
    ]))
    return t


def _como_foto(x, nome=""):
    """Aceita Foto ou só a imagem (caminho/bytes/PIL) nas fotos de medidores e chaves."""
    return x if isinstance(x, Foto) else Foto(x, "", nome, "")


class FotosMini(Flowable):
    """Grade pequena (6 por linha) para fotos de medidores e chaves. Cartão = (foto|None, nº, chave, legenda);
    foto None vira um quadro tracejado "FOTO NÃO ENVIADA" (deixa evidente a falta de foto obrigatória)."""

    COLUNAS = 6
    GAP = 3 * mm
    LEG = 4.4 * mm

    def __init__(self, cartoes, prontas):
        super().__init__()
        self.cartoes, self.prontas = cartoes, prontas
        self.larg = (LARGURA_UTIL - self.GAP * (self.COLUNAS - 1)) / self.COLUNAS
        self.alt = self.larg * 0.75

    def wrap(self, *_):
        return LARGURA_UTIL, self.alt + self.LEG + 2.4 * mm

    def draw(self):
        c, y0 = self.canv, 2.4 * mm
        for i, (f, seq, k, legenda) in enumerate(self.cartoes):
            x = i * (self.larg + self.GAP)
            fx, fy, fw, fh = x, y0 + self.LEG, self.larg, self.alt
            dados, iw, ih = self.prontas.get(k, (None, 4, 3)) if f is not None else (None, 4, 3)
            c.setFillColor(FUNDO_FOTO)
            c.roundRect(fx, fy, fw, fh, 1 * mm, stroke=0, fill=1)
            if dados:
                esc = min(fw / iw, fh / ih)
                w, h = iw * esc, ih * esc
                ix, iy = fx + (fw - w) / 2, fy + (fh - h) / 2
                c.drawImage(ImageReader(BytesIO(dados)), ix, iy, w, h)
                marca_dagua_data(c, ix, iy, w, h, getattr(f, "data_hora", ""), tam=5.4)
            else:
                c.saveState()
                c.setStrokeColor(LARANJA)
                c.setDash(2, 1.5)
                c.rect(fx + 1 * mm, fy + 1 * mm, fw - 2 * mm, fh - 2 * mm, stroke=1, fill=0)
                c.restoreState()
                c.setFont(SANS_X, _f(5.8))
                c.setFillColor(LARANJA)
                c.drawCentredString(fx + fw / 2, fy + fh / 2 + 0.6 * mm, "FOTO NÃO ENVIADA")
            xl = x + 0.3 * mm
            if dados and seq:
                num = f"#{seq:04d}"
                c.setFont(MONO_B, _f(5.6))
                c.setFillColor(NUMERO)
                c.drawString(xl, y0 + 1.5 * mm, num)
                xl += c.stringWidth(num, MONO_B, _f(5.2)) + 1.2 * mm
            c.setFont(SANS_B, _f(5.9))
            c.setFillColor(TEXTO)
            c.drawString(xl, y0 + 1.5 * mm, _cortar(c, legenda, x + self.larg - xl, SANS_B, _f(5.9)))


class LinhaSelo(Flowable):
    """Selo colorido (pílula) + texto ao lado, num quadro claro com filete — usado em CHAVES e reparos vazios."""

    def __init__(self, selo, cor, texto, larg_selo=None):
        super().__init__()
        self.selo, self.cor = selo, cor
        self.p = Paragraph(texto, estilo_desc)
        self.larg_selo = larg_selo

    def wrap(self, *_):
        # sem selo (chaves entregues): o texto começa na margem do quadro
        self.sw = (self.larg_selo or (pdfmetrics.stringWidth(self.selo, SANS_X, _f(6.8)) + 0.4 * len(self.selo) + 8 * mm)
                   if self.selo else -4 * mm)
        _, h = self.p.wrap(LARGURA_UTIL - self.sw - 12 * mm, 999)
        self.h = max(h, 5 * mm) + 5 * mm
        return LARGURA_UTIL, self.h

    def draw(self):
        c, h = self.canv, self.h
        c.setStrokeColor(LINHA)
        c.setLineWidth(0.6)
        c.roundRect(0, 0, LARGURA_UTIL, h, 1.6 * mm, stroke=1, fill=0)
        if self.selo:
            c.setFillColor(self.cor)
            c.setFont(SANS_X, _f(6.8))
            c.drawString(4 * mm, h - 5.75 * mm, self.selo, charSpace=0.4)
        _, ph = self.p.wrap(LARGURA_UTIL - self.sw - 12 * mm, 999)
        self.p.drawOn(c, self.sw + 8 * mm, h - 2.5 * mm - max(ph, 5 * mm) + (max(ph, 5 * mm) - ph) / 2)


def _grade_mini(cartoes, prontas):
    return [FotosMini(cartoes[i:i + FotosMini.COLUNAS], prontas) for i in range(0, len(cartoes), FotosMini.COLUNAS)]


def resumo_ambiente(n_itens, n_fotos):
    """"2 itens · 5 fotos" / "1 item · 1 foto" / "1 item · sem fotos" (barra do ambiente, PDF e web)."""
    itens = f"{n_itens} {'item' if n_itens == 1 else 'itens'}"
    fotos = "sem fotos" if not n_fotos else f"{_num(n_fotos)} {'foto' if n_fotos == 1 else 'fotos'}"
    return f"{itens} · {fotos}"


def valor_medidor(v, feminino=False):
    """Nº/leitura do medidor: o valor em mono negrito; vazio = "não informado(a)" discreto (não em caixa alta)."""
    v = str(v or "").strip()
    if v.lower().startswith("sem acesso"):   # "Sem acesso: caixa trancada" (motivo do vistoriador), texto comum
        return f'<font name="{SANS}" size="{_f(9)}" color="{_hex(TEXTO)}">{v}</font>'
    if v and not v.upper().startswith("NÃO INFORMAD"):
        return f'<font name="{MONO_B}">{v}</font>'
    return f'<font name="{SANS}" size="{_f(9)}" color="{_hex(CINZA_CLARO)}">não informad{"a" if feminino else "o"}</font>'


# ---- Chaves: quantidade lida da descrição, frase sem repetir "com chaves" (Tiago, 30/10/2026) ----
# No app a quantidade nasce em 1 e o vistoriador escreve a contagem na descrição ("cinco simples", "uma simples e uma
# gorja"); o laudo saía "Com chaves: 1 chave (cinco simples)". Agora o número escrito na descrição vale; a quantidade
# do campo só entra quando a descrição não traz número.
_NUM_CHAVE = {"um": 1, "uma": 1, "dois": 2, "duas": 2, "tres": 3, "quatro": 4, "cinco": 5, "seis": 6, "sete": 7,
              "oito": 8, "nove": 9, "dez": 10, "onze": 11, "doze": 12, "treze": 13, "catorze": 14, "quatorze": 14,
              "quinze": 15, "dezesseis": 16, "dezessete": 17, "dezoito": 18, "dezenove": 19, "vinte": 20}
# o número antes destes não é chave ("um controle do portão", "um chaveiro com três chaves")
_NAO_CHAVE = re.compile(r"^(controles?|cart(ao|oes)|tags?|chaveiros?|molhos?|argolas?|cadeados?|crach[aá]s?|"
                        r"senhas?|pares?|portas?|port[oõ]es?|fechaduras?)$")
_ADJ_SING = {"tetras": "tetra", "gorjas": "gorja", "yales": "yale", "pantografadas": "pantografada"}


def _palavras(desc):
    return re.findall(r"[0-9]+|[A-Za-zÀ-ÿ-]+", str(desc or ""))


def _numeros_chaves(desc):
    """[(posição, valor, conta_como_chave)] dos números da descrição (algarismo ou por extenso)."""
    ws = _palavras(desc)
    out = []
    for i, w in enumerate(ws):
        b = _sem_acento(w.lower())
        v = int(b) if b.isdigit() else _NUM_CHAVE.get(b)
        if v is None or v > 99:
            continue
        prox = _sem_acento(ws[i + 1].lower()) if i + 1 < len(ws) else ""
        out.append((i, v, not _NAO_CHAVE.match(prox)))
    return out


def contar_chaves(desc):
    """Quantas chaves a descrição diz ("cinco simples" 5; "duas tetras e sete simples" 9; "uma simples e uma gorja" 2;
    "duas chaves e um controle do portão" 2). None quando não há número."""
    nums = [v for _i, v, conta in _numeros_chaves(desc) if conta]
    return sum(nums) if nums else None


def quantidade_chaves(qtd, desc):
    """Quantidade que vale no laudo: a maior entre o campo e a contagem escrita na descrição. O campo nasce em 1 no app
    ("1" + "cinco simples" = 5); quando o campo é maior, ele conta também o que a descrição não numera (controle do
    portão, cópias), e vale ele."""
    n = contar_chaves(desc)
    try:
        q = int(qtd)
    except (TypeError, ValueError):
        q = 0
    m = max(n or 0, q)
    return m if m > 0 else None


def _n_chaves(n):
    return f"{n} {'chave' if n == 1 else 'chaves'}"


def frase_chaves(qtd, desc):
    """Texto das chaves, sem repetir: "5 chaves simples" / "9 chaves: duas tetras e sete simples" / "Duas chaves simples
    e um controle do portão" / "2 chaves" (desc já escapada; sem ponto final)."""
    desc = str(desc or "").strip().rstrip(".").strip()
    if desc and desc.upper() == desc:
        desc = desc[:1] + desc[1:].lower()     # TUDO MAIÚSCULO -> frase
    n = quantidade_chaves(qtd, desc)
    if not desc:
        return f"<b>{_n_chaves(n)}</b>" if n else "<b>Chaves entregues</b> (quantidade não informada)"
    nums = _numeros_chaves(desc)
    ws = _palavras(desc)
    if len(nums) == 1 and nums[0][0] == 0 and nums[0][2] and nums[0][1] == n:
        # "cinco simples" / "3 chaves tetra": número no começo e nada mais contado -> "5 chaves simples"
        resto = desc[re.search(re.escape(ws[0]), desc).end():].strip(" ,:-")
        resto = re.sub(r"^(chaves?)\b\s*", "", resto, flags=re.I).strip()
        resto = " ".join(_ADJ_SING.get(w.lower(), w) for w in resto.split())
        return f"<b>{_n_chaves(n)}{(' ' + resto) if resto else ''}</b>"
    if nums and re.search(r"\bchaves?\b", desc, re.I) and contar_chaves(desc) == n:
        return f"<b>{desc[:1].upper() + desc[1:]}</b>"      # "Duas chaves simples e um controle do portão"
    if n and not nums and len(ws) <= 2:
        return f"<b>{_n_chaves(n)} {' '.join(_ADJ_SING.get(w.lower(), w.lower()) for w in desc.split())}</b>"   # "2 chaves tetra"
    if n:
        return f"<b>{_n_chaves(n)}</b>: {desc[:1].lower() + desc[1:] if not desc[:2].isupper() else desc}"
    return f"<b>{desc[:1].upper() + desc[1:]}</b>"


# Com quem estão as chaves (Tiago, 13/11/2026): as quatro opções do app e do painel saem no laudo como "Chaves em
# posse do locatário" (e locador, imobiliária, portaria). Texto livre continua fora do laudo (regra de 30/10/2026).
_POSSE_CHAVES = (
    (re.compile(r"\b(locatari[oa]s?|inquilin[oa]s?)\b"), "do locatário"),
    (re.compile(r"\b(locador(a|es)?|proprietari[oa]s?)\b"), "do locador"),
    (re.compile(r"\bimobiliaria\b"), "da imobiliária"),
    (re.compile(r"\bportaria\b"), "da portaria"),
)


def posse_chaves(texto):
    """'do locatário' | 'do locador' | 'da imobiliária' | 'da portaria' quando o texto é uma das opções de "com quem
    estão" ("Com o locatário", "Com a imobiliária"…, também as antigas "Com o inquilino", "Com o proprietário",
    "Entregues na imobiliária"); '' para texto livre."""
    t = _sem_acento(str(texto or "").strip().lower()).rstrip(".")
    if not t or len(t.split()) > 6:
        return ""
    if not re.match(r"^(chaves? )?(estao |ficaram |entregues? )?(com|na|no|em posse d[oae])\b", t):
        return ""
    achados = [quem for rx, quem in _POSSE_CHAVES if rx.search(t)]
    return achados[0] if len(achados) == 1 else ""


def linha_chaves(chaves):
    """(selo, cor, html) da linha CHAVES — a mesma no PDF e na web (textos já escapados). Chaves num lugar só (Tiago,
    30/10/2026): quantidade e descrição (também o texto de um ambiente "Chaves", chaves["no_ambiente"]) e as fotos
    logo abaixo. Com chaves não leva selo (o título da seção já diz CHAVES) nem cor; selo só no que pede atenção:
    SEM CHAVES e NÃO INFORMADO. "Onde estão" (chaves["onde"]) só sai quando é uma das opções de posse (posse_chaves:
    "Chaves em posse do locatário."); texto livre não sai (Tiago, 30/10 e 13/11/2026)."""
    amb = (chaves or {}).get("no_ambiente") or []
    partes = [str(x.get("texto") or "").strip().rstrip(".") for x in amb]
    partes = [(t[:1] + t[1:].lower() if t.upper() == t else t) for t in partes if t]   # TUDO MAIÚSCULO -> frase
    desc_amb = "; ".join(partes)
    if not chaves or chaves.get("com_chaves") is None:
        if desc_amb:
            return "", TEXTO, f"{frase_chaves(None, desc_amb)}."
        return ("NÃO INFORMADO", CINZA, "A informação sobre as chaves é obrigatória em toda vistoria.")
    if chaves.get("com_chaves"):
        desc = chaves.get("descricao") or desc_amb
        posse = posse_chaves(chaves.get("onde"))
        return "", TEXTO, f"{frase_chaves(chaves.get('quantidade'), desc)}." + (f" Chaves em posse {posse}." if posse else "")
    motivo = str(chaves.get("motivo") or "").strip().rstrip(".")
    posse = posse_chaves(motivo)
    return "SEM CHAVES", LARANJA, f"Motivo: {('chaves em posse ' + posse) if posse else (motivo or 'não informado')}."


def _bloco_chaves(chaves, cartoes, prontas):
    """CHAVES (obrigatório): com chaves (quantidade + descrição + fotos), sem chaves (motivo) ou não informado;
    texto em linha_chaves (o mesmo da web)."""
    selo, cor, html = linha_chaves(chaves)
    saida = [LinhaSelo(selo, cor, html)]
    if cartoes:   # fotos das chaves sempre que existem (também as do ambiente "Chaves")
        saida += [Spacer(1, 1 * mm)] + _grade_mini(cartoes, prontas)
    return saida


def _bloco_reparos(reparos, seq_por_id):
    """Tabela da SUGESTÃO DE REPAROS (Nº, local = ambiente + item, defeito, reparo, fotos); vazia -> "Nenhum defeito"."""
    if not reparos:
        return [LinhaSelo("OK", VERDE, "<b>Nenhum defeito constatado.</b> Todos os itens foram verificados "
                                       "nesta vistoria.")]

    def ref(f):
        if isinstance(f, Foto):
            f = seq_por_id.get(id(f))
        return f"#{int(f):04d}" if str(f).isdigit() else (str(f) if f else "")

    # Ambiente e item numa coluna só ("LOCAL": ambiente em cima, item embaixo) — com colunas estreitas separadas as
    # palavras quebravam no meio ("Calç-ada"); fotos duas por linha
    dados = [[Paragraph(x, estilo_cab) for x in ("Nº", "LOCAL", "DEFEITO CONSTATADO")]
             + [Paragraph(f'<font color="{_hex(REPARO_TEXTO)}">REPARO SUGERIDO</font>', estilo_cab), Paragraph("FOTOS", estilo_cab)]]
    for r in reparos:
        fotos = [x for x in dict.fromkeys(ref(f) for f in (r.get("fotos") or [])) if x]   # sem repetir (agrupadas)
        linhas_fotos = ["&nbsp;&nbsp;".join(fotos[i:i + 2]) for i in range(0, len(fotos), 2)]
        local = f'{r.get("ambiente") or "—"}<br/><font name="{SANS}" size="{_f(9)}" color="{_hex(CINZA)}">{r.get("item") or "—"}</font>'
        dados.append([
            Paragraph(f'<font name="{MONO_B}" color="{_hex(NUMERO)}">{r.get("numero", "")}</font>', estilo_item),
            Paragraph(local, estilo_rep_local),
            Paragraph(r.get("defeito") or "—", estilo_rep),
            Paragraph(f'<font name="{SANS_X}" color="{_hex(REPARO_TEXTO)}">{r.get("reparo") or "—"}</font>', estilo_rep),
            Paragraph(f'<font name="{MONO}" size="{_f(7.5)}">{"<br/>".join(linhas_fotos) or "—"}</font>', estilo_rep),
        ])
    larg = [14 * mm, 38 * mm, 0, 0, 25 * mm]
    resto = LARGURA_UTIL - sum(larg)
    larg[2], larg[3] = resto * 0.56, resto * 0.44
    t = Table(dados, colWidths=larg, repeatRows=1)
    t.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, 0), REPARO_FUNDO),
        ("LINEBELOW", (0, 0), (-1, -1), 0.5, LINHA),
        ("VALIGN", (0, 0), (-1, -1), "TOP"),
        ("TOPPADDING", (0, 0), (-1, -1), 1.8 * mm), ("BOTTOMPADDING", (0, 0), (-1, -1), 1.8 * mm),
        ("LEFTPADDING", (0, 0), (-1, -1), 2.2 * mm), ("RIGHTPADDING", (0, 0), (-1, -1), 2.2 * mm),
    ]))
    return [t]


def nivel_do_termo(termo):
    """Termo do glossário → (barras cheias, total) da figura de nível; None = termo fora da escala.
    Pintura: nova 3/3, em bom estado 2/3, velha ou usada 1/3. Estado: novo 4/4, bom 3/4, desgastes 2/4, danificado 1/4."""
    t = "".join(c for c in unicodedata.normalize("NFD", str(termo or "").lower()) if unicodedata.category(c) != "Mn")
    if "pintura" in t:
        return (3, 3) if "nova" in t else (2, 3) if "bom" in t else (1, 3) if ("velha" in t or "usada" in t) else None
    return (4, 4) if t.startswith("nov") else (3, 4) if "bom estado" in t else (2, 4) if "desgaste" in t else \
        (1, 4) if "danificad" in t else None


class IconeNivel(Flowable):
    """Figura de nível do glossário: barras em escada; as cheias na cor de destaque, as outras em cinza claro."""

    def __init__(self, cheias, total, cor, tam=4.6 * mm):
        super().__init__()
        self.cheias, self.total, self.cor, self.tam = cheias, total, cor, tam
        self.width = self.height = tam

    def wrap(self, *_):
        return self.tam, self.tam

    def draw(self):
        c, n = self.canv, self.total
        vao = self.tam * 0.09
        larg = (self.tam - vao * (n - 1)) / n
        c.saveState()
        for k in range(n):
            alt = self.tam * (0.35 + 0.65 * (k + 1) / n) * 0.82
            c.setFillColor(self.cor if k < self.cheias else colors.HexColor("#D4D9E1"))
            c.roundRect(k * (larg + vao), self.tam * 0.08, larg, alt, min(0.5 * mm, larg / 3), stroke=0, fill=1)
        c.restoreState()


def _glossario(laudo, itens=None, titulo_txt="GLOSSÁRIO: O QUE CADA TERMO SIGNIFICA"):
    """Glossário em destaque, no mesmo visual das "Dicas para uma locação tranquila" (Tiago, 28/11/2026): filete na cor
    de destaque, título e termos coloridos, uma figura de nível por termo; pintura numa coluna, estado na outra."""
    itens = list(itens or laudo.get("glossario") or GLOSSARIO)
    cor = TEMA.destaque
    hexa = "#" + cor.hexval()[2:]
    borda, fig = 5 * mm, 6.6 * mm
    meia = (LARGURA_UTIL - 2 * borda - 1.5 * mm) / 2

    def coluna(lista):
        linhas = []
        for termo, definicao in lista:
            nv = nivel_do_termo(termo)
            ico = IconeNivel(nv[0], nv[1], cor) if nv else IconeDica("certo", cor)
            linhas.append([ico, Paragraph(f'<font name="{SANS_X}" color="{hexa}">{termo}:</font> {definicao}', estilo_cuidado)])
        if not linhas:
            return ""
        t = Table(linhas, colWidths=[fig, meia - fig - 4 * mm])
        t.setStyle(TableStyle([("VALIGN", (0, 0), (-1, -1), "TOP"),
                               ("LEFTPADDING", (0, 0), (-1, -1), 0), ("RIGHTPADDING", (0, 0), (-1, -1), 0),
                               ("TOPPADDING", (0, 0), (-1, -1), 0.6 * mm), ("TOPPADDING", (0, 0), (0, -1), 1.1 * mm),
                               ("BOTTOMPADDING", (0, 0), (-1, -1), 2.2 * mm)]))
        return t

    pint = [x for x in itens if "pintura" in str(x[0]).lower()]
    resto = [x for x in itens if x not in pint]
    if not pint or not resto:   # glossário próprio sem os dois grupos: metade em cada coluna
        m = (len(itens) + 1) // 2
        pint, resto = itens[:m], itens[m:]
    corpo = Table([[coluna(pint), coluna(resto)]], colWidths=[meia, meia])
    corpo.setStyle(TableStyle([("VALIGN", (0, 0), (-1, -1), "TOP"), ("LEFTPADDING", (0, 0), (-1, -1), 0),
                               ("RIGHTPADDING", (0, 0), (-1, -1), 0), ("TOPPADDING", (0, 0), (-1, -1), 0),
                               ("BOTTOMPADDING", (0, 0), (-1, -1), 0)]))
    titulo = Paragraph(f'<font color="{hexa}">{titulo_txt}</font>',
                       ParagraphStyle("glo_t", parent=estilo_subtitulo, fontName=SANS_X, fontSize=_f(11.5), leading=_f(15),
                                      textColor=cor, spaceBefore=0, spaceAfter=0))
    quadro = Table([[titulo], [corpo]], colWidths=[LARGURA_UTIL])
    quadro.setStyle(TableStyle([
        ("LINEBEFORE", (0, 0), (0, -1), 3, cor),
        ("LEFTPADDING", (0, 0), (-1, -1), borda), ("RIGHTPADDING", (0, 0), (-1, -1), borda),
        ("TOPPADDING", (0, 0), (0, 0), 3.6 * mm), ("BOTTOMPADDING", (0, 0), (0, 0), 2.4 * mm),
        ("TOPPADDING", (0, 1), (0, 1), 0), ("BOTTOMPADDING", (0, 1), (0, 1), 1.0 * mm)]))
    return quadro


# ---------------------------------------------------------------- montagem

def personalizacao_do(laudo, personalizacao=None):
    """Personalização (white-label) já mesclada com o padrão: argumento, laudo["personalizacao"] ou padrão."""
    bruto = personalizacao if personalizacao is not None else laudo.get("personalizacao")
    return PL.mesclar(bruto, imob_nome=unescape(str(laudo.get("solicitante") or "")))


def textos_do(laudo, pers, dias, prazo_obs=""):
    """Parágrafos das considerações (editáveis + legais) com os placeholders do laudo."""
    ctx = PL.contexto(pers, laudo.get("tipo", "Entrada"), dias, unescape(str(laudo.get("imovel") or "")),
                      unescape(str(laudo.get("codigo") or "")), prazo_obs)
    return PL.textos(pers, laudo.get("tipo", "Entrada"), ctx)


def gerar_laudo(laudo: dict, saida, colunas=4, cache=None, processos=None, estilo_itens="texto",
                fotos_no_pdf=None, personalizacao=None):
    """Gera o PDF. Formato do dict no topo do módulo. Devolve {"paginas", "fotos_pdf", "fotos_total",
    "personalizacao_versao"}. `personalizacao` (ou laudo["personalizacao"]): docs/WHITE_LABEL.md."""
    pers = personalizacao_do(laudo, personalizacao)
    with usar_tema(pers):
        estat = _gerar_laudo(laudo, saida, pers, colunas, cache, processos, estilo_itens, fotos_no_pdf)
    estat["personalizacao_versao"] = pers["versao"]
    return estat


def _gerar_laudo(laudo, saida, pers, colunas, cache, processos, estilo_itens, fotos_no_pdf):
    agora = _agora_sp()
    tipo = laudo.get("tipo", "Entrada")
    if fotos_no_pdf is None:
        fotos_no_pdf = laudo.get("fotos_no_pdf", True)
    ambientes = laudo["ambientes"]
    todas = [f for a in ambientes for f in a.get("fotos", [])]
    n_total = sum(1 + f.repetidas for f in todas)
    n_midias = laudo.get("total_midias") or n_total + sum(int(a.get("videos", 0)) for a in ambientes)
    n_itens = sum(len(a.get("itens", [])) for a in ambientes)
    destaques = _destaques(laudo, len(ambientes), n_itens, n_midias, pers)
    dias = _dias_prazo(laudo.get("prazo_contestacao")) or _dias_prazo(destaques["prazo"])
    txt = textos_do(laudo, pers, dias)
    cor_tipo = _cor_tipo(tipo)

    # 1) agrupa repetidas e reduz só as representantes (em paralelo); vídeos: o poster frame, se houver
    grupos = [_agrupar(a.get("fotos", [])) for a in ambientes]
    reps = [f for g in grupos for f, _ in g] if fotos_no_pdf else []
    videos = [[_como_video(v) for v in (a.get("videos_lista") or [])] if fotos_no_pdf else [] for a in ambientes]
    posters = [v for vs in videos for v in vs if getattr(v, "imagem", None) is not None]
    lado = int(LADO_MAX_PX * 3 / colunas)
    chaves, prontas = preparar_fotos(reps + posters, lado=lado, cache=cache, processos=processos)

    # fotos de medidores (2 por medidor) e de chaves: grade pequena, reduzidas pela metade
    medidores = laudo.get("medidores") or []
    dados_chaves = laudo.get("chaves")
    fotos_med = [[_como_foto(x, m.get("tipo", "")) for x in (m.get("fotos") or [])] for m in medidores]
    fotos_chv = ([_como_foto(x, "Chaves") for x in (dados_chaves.get("fotos") or [])]
                 if dados_chaves else [])
    minis = [f for fs in fotos_med for f in fs] + fotos_chv if fotos_no_pdf else []
    chaves_mini, prontas_mini = preparar_fotos(minis, lado=LADO_MAX_PX // 2, cache=cache, processos=processos)

    estat = {"fotos_pdf": len(reps) + len(minis), "fotos_total": n_total + len(minis),
             "videos_pdf": sum(len(vs) for vs in videos)}
    primeira, demais = _topo(laudo)
    doc = BaseDocTemplate(saida, pagesize=A4, leftMargin=MARGEM, rightMargin=MARGEM,
                          title=f"{titulo_exibicao(laudo.get('titulo'), tipo).capitalize()} {laudo.get('codigo', '')}",
                          author="Renova Vistorias", subject=f"personalizacao v{pers['versao']}")
    f1 = Frame(MARGEM, BASE, LARGURA_UTIL, A4[1] - TOPO_P1 - BASE, id="p1", leftPadding=0, rightPadding=0,
               topPadding=0, bottomPadding=0)
    f2 = Frame(MARGEM, BASE, LARGURA_UTIL, A4[1] - TOPO - BASE, id="pn", leftPadding=0, rightPadding=0,
               topPadding=0, bottomPadding=0)
    doc.addPageTemplates([
        PageTemplate(id="primeira", frames=[f1], onPage=primeira, autoNextPageTemplate="demais"),
        PageTemplate(id="demais", frames=[f2], onPage=demais),
    ])

    # cabeçalho
    story = [TituloLaudo(laudo.get("titulo", ""), tipo, centralizado=True), CartaoDestaque(destaques),
             Spacer(1, 4 * mm)]
    if laudo.get("introducao"):
        story += [Paragraph(laudo["introducao"], estilo_texto), Spacer(1, 3 * mm)]
    if fotos_no_pdf:
        agrupadas = n_total - len(reps)
        texto = (f"{_num(len(reps))} fotos neste PDF" + (f" ({_num(agrupadas)} repetidas agrupadas)" if agrupadas else "")
                 + ". As fotos e os vídeos em resolução cheia estão no link abaixo; o laudo completo, no QR VISTORIA.")
    else:
        texto = "Este PDF traz o descritivo. As fotos e os vídeos em resolução cheia estão no link abaixo."
    story += cartao_fotos(laudo.get("link_externo"), n_midias, texto)
    story += _consideracoes_iniciais(laudo, dias, txt)

    # Medidores: tabela + 2 fotos de cada. Posição por imobiliária (personalização "medidores_posicao"): no começo
    # (antes dos ambientes — a numeração das fotos "#0001" começa por eles) ou no fim (padrão, depois dos ambientes).
    def bloco_medidores(seq_ini):
        seq_m = seq_ini
        if not medidores:
            return [], seq_m
        cartoes = []
        for m, fs in zip(medidores, fotos_med):
            if _nao_possui(m) and not fs:
                continue
            nome = str(m.get("tipo", "")).upper()
            alvo = len(fs)   # sem foto, não entra nada (sem quadro "FOTO NÃO ENVIADA"; Tiago, 17/11/2026)
            for i in range(alvo):
                f = fs[i] if i < len(fs) else None
                if f is not None and fotos_no_pdf:
                    seq_m += 1
                    cartoes.append((f, seq_m, chaves_mini[id(f)], f"{nome} · {i + 1}/{alvo}"))
                elif fotos_no_pdf:
                    cartoes.append((None, 0, None, f"{nome} · {i + 1}/{alvo}"))
        bloco = [TituloSecao("Medidores"), Spacer(1, 2.5 * mm), _medidores(medidores)]
        grade = _grade_mini(cartoes, prontas_mini)
        if grade:
            bloco += [Spacer(1, 2 * mm)] + grade
        return [KeepTogether(bloco), Spacer(1, 5 * mm)], seq_m

    med_no_inicio = pers.get("medidores_posicao") == "inicio"
    seq_inicial = 0
    if med_no_inicio:
        parte, seq_inicial = bloco_medidores(0)
        story += parte

    # ambientes (descritivo + fotos)
    # sem a linha antes do 1º ambiente (Tiago, 30/10/2026): a barra do ambiente já separa
    if not eh_constatacao(laudo):   # entrada: páginas 1 e 2 para o cabeçalho e as dicas; ambientes a partir da 3
        story += [ComecarNaPagina(3), ComecarNaPagina(3)]
    story += [Spacer(1, 5 * mm), CondPageBreak(42 * mm), TituloSecao("Ambientes", filete=False), Spacer(1, 3 * mm)]
    seq = seq_inicial
    seq_por_id = {}   # id(Foto) -> nº "#0001" no PDF (fotos agrupadas apontam para a representante)
    n_video = 0       # "VÍDEO 1", "VÍDEO 2"… no laudo todo (a web numera igual: snapshot_para_laudo._web_laudo)
    for amb, grupo, vids in zip(ambientes, grupos, videos):
        itens = amb.get("itens", [])
        n_fotos_amb = sum(1 + f.repetidas for f in amb.get("fotos", [])) + int(amb.get("videos", 0))
        barra = BarraAmbiente(amb["numero"], amb["nome"], resumo_ambiente(len(itens), n_fotos_amb),
                              cor=cor_tipo, cor_titulo=cor_titulo_ambiente(laudo))
        linhas = []
        seq_grupo, cartoes = {}, []
        for f, iguais in grupo:
            seq += 1
            seq_por_id[id(f)] = seq
            if f.grupo:
                seq_grupo[f.grupo] = seq
            if fotos_no_pdf:
                cartoes.append((f, iguais, seq, chaves[id(f)]))
        for f in amb.get("fotos", []):
            if id(f) not in seq_por_id and f.grupo in seq_grupo:
                seq_por_id[id(f)] = seq_grupo[f.grupo]
        cart_vid = []   # vídeos na mesma grade, no fim do ambiente, na ordem dos itens (vazio sem fotos_no_pdf)
        for v in vids:
            n_video += 1
            cart_vid.append(cartao_video(v, n_video, chaves, laudo.get("link_externo")))
        cartoes = videos_no_fim(cartoes, cart_vid, itens,
                                    lambda c: getattr(c[1] if c[0] == "video" else c[0], "item", ""))
        if fotos_no_pdf:
            linhas = [LinhaDeFotos(cartoes[i:i + colunas], tipo, amb["nome"], colunas, prontas)
                      for i in range(0, len(cartoes), colunas)]
        cabeca = [barra, Spacer(1, RESPIRO_TOPO)]
        topo_h = BarraAmbiente.ALTURA + RESPIRO_TOPO
        if itens and estilo_itens == "tabela":
            tabela = _tabela_itens(itens, cor_titulo_ambiente(laudo))
            _, alt_tab = tabela.wrap(LARGURA_UTIL, A4[1])
            if alt_tab < 110 * mm:
                story += [CondPageBreak(topo_h + alt_tab + 1), KeepTogether(cabeca + [tabela])]
            else:
                # tabela longa quebra (repete o cabeçalho); garante barra + cabeçalho + 2 itens juntos
                story += [CondPageBreak(topo_h + sum(tabela._rowHeights[:3]) + 1)] + cabeca + [tabela]
            story.append(Spacer(1, 2 * mm))
        elif itens:
            pars = _itens_texto(itens, cor_titulo_ambiente(laudo))
            # barra presa aos 2 primeiros itens; o resto corre livre (parágrafo pode quebrar)
            story += [CondPageBreak(topo_h + 30 * mm), KeepTogether(cabeca + pars[:2])] + pars[2:]
            story.append(Spacer(1, RESPIRO_FOTOS))
        else:
            story.append(CondPageBreak(topo_h + (linhas[0].wrap()[1] if linhas else 0) + 1))
            story += cabeca
        story += linhas
        story.append(Spacer(1, 9 * mm))   # respiro maior entre a última linha de fotos e o próximo ambiente

    # sugestão de reparos: logo após os ambientes (de onde vêm os nº de item e de foto citados), como um
    # "ambiente" extra; vazia, documenta que nenhum defeito foi constatado. A imobiliária pode ocultar a seção
    # do laudo impresso (personalização mostrar_sugestao_reparos=False); a numeração das fotos não muda.
    if pers["mostrar_sugestao_reparos"]:
        reparos = laudo.get("reparos") or []
        resumo = (f"{len(reparos)} {'reparo' if len(reparos) == 1 else 'reparos'}" if reparos
                  else "nenhum defeito")
        # sem o "!" na frente; título em vermelho e negrito (Tiago, 01/12/2026)
        cab_rep = [BarraAmbiente("", "Sugestão de reparos", resumo, cor=REPARO, cor_titulo=REPARO_TEXTO), Spacer(1, 2 * mm),
                   Paragraph("Defeitos constatados nesta vistoria, com o reparo indicado para cada um. Ficam "
                             "registrados para evitar cobranças indevidas no futuro.", estilo_texto), Spacer(1, 2 * mm)]
        corpo_rep = _bloco_reparos(reparos, seq_por_id)
        story += [CondPageBreak(BarraAmbiente.ALTURA + 45 * mm), KeepTogether(cab_rep + corpo_rep[:1])]
        story += corpo_rep[1:]
        story.append(Spacer(1, 7 * mm))

    # medidores (tabela + 2 fotos por medidor): no fim (padrão) ou no começo, conforme a imobiliária
    seq_mini = seq
    if not med_no_inicio:
        parte, seq_mini = bloco_medidores(seq)
        story += parte
    cartoes_chv = []
    if fotos_no_pdf:
        for i, f in enumerate(fotos_chv):
            seq_mini += 1
            cartoes_chv.append((f, seq_mini, chaves_mini[id(f)], f"CHAVES · {i + 1}/{len(fotos_chv)}"))
    story += [KeepTogether([TituloSecao("Chaves"), Spacer(1, 2.5 * mm)]
                           + _bloco_chaves(dados_chaves, cartoes_chv, prontas_mini)), Spacer(1, 6 * mm)]

    # considerações finais
    # título + glossário num bloco só: o glossário nunca quebra entre páginas (pedido do Tiago, 29/10/2026)
    # sem o título "Considerações finais" (Tiago, 28/11/2026): o quadro do glossário abre o fecho do laudo
    story += [Spacer(1, 4 * mm), KeepTogether([_glossario(laudo)]), Spacer(1, 4 * mm)]
    if laudo.get("texto_legal"):   # legado: texto legal explícito
        story.append(Paragraph(laudo["texto_legal"], estilo_corrido))
    else:   # texto editável da imobiliária + parágrafo legal fixo (Lei 8.245/91)
        story += [Paragraph(h, estilo_corrido) for h in txt["finais"] + txt["legal_finais"]]
    fecho = Paragraph(f"{laudo.get('cidade_emissao') or 'Sorocaba'}, {_data_extenso(agora)}.", estilo_fecho)
    story += cartao_contestacao(laudo.get("link_contestacao"), dias)   # no fim, antes das assinaturas
    ass_story = pagina_assinaturas(laudo, abertura=[Spacer(1, 6 * mm), fecho])
    story += ass_story if ass_story else [Spacer(1, 6 * mm), fecho]

    a85 = rl_config.useA85
    rl_config.useA85 = 0   # JPEG entra cru (sem ASCII85, que incha 25%)
    try:
        doc.build(story, canvasmaker=_canvas_numerado(laudo.get("codigo", ""), estat,
                                                    gerado_em=laudo.get("impresso_em") or _agora_sp().strftime("%d/%m/%Y %H:%M")))
    finally:
        rl_config.useA85 = a85
    return estat
