"""Laudo FINAL: snapshot do app (app_vistorias.snapshot) + correções do painel + revisão -> dicionário de entrada
de laudo_pdf.gerar_laudo (entrada/constatação) ou saida_pdf.gerar_saida (saída e revistoria), e o MESMO conteúdo
em JSON para a versão web do laudo (painel/src/externo/LaudoWeb.tsx).

Funções puras (sem rede, sem banco): quem chama baixa as fotos (painel/api/laudo_pdf.py) e preenche
`Foto.imagem` com os bytes.

    conv = converter(snapshot, correcoes, revisao, imobiliaria, codigo_rv,
                     fotos_servidor=None, entrada=None, links=None, nomes=None, agora=None, personalizacao=None,
                     agendamento=None, partes=None)
    # -> {"gerador": "laudo"|"saida", "tipo": "entrada"|"saida"|"constatacao"|"revistoria", "laudo": {...}}
    for f in fotos_do_laudo(conv): f.imagem = baixar(f.caminho)      # Foto de laudo_pdf (+ .id, .caminho)
    for v in posters_do_laudo(conv): v.imagem = baixar_se_houver(v.caminho_poster)   # opcional (None = escuro)
    estat = gerar_pdf(conv, "laudo.pdf", processos=0)                 # escapa os textos e chama o gerador certo
    web = para_web(conv)                                              # JSON da página web (mesmo conteúdo)

Entradas:
- snapshot: formato de app/lib/dados/snapshot_vistoria.dart (exportarVistoria): {versao, vistoria, ambientes,
  itens, medidores, fotos}; fotos com id, item_id, midia, oculta, grupo_id, marcacao, capturada_em, storage_path
  (vídeo: midia "video", duracao_ms). Fotos de medidor têm item_id "medidor:<vistoria>:<energia|agua|gas>"; das
  chaves, "chaves:<vistoria>".
- Vídeos (videos_lista do ambiente/item): objetos Foto com .id, .caminho (.mp4), .duracao_ms e .caminho_poster
  (poster_do_video: `<mesmo caminho>.mini.jpg`, a regra da miniatura das fotos). No PDF viram um quadro com ▶, link e
  QR que abrem o vídeo na web (laudo_pdf.quadro_video); com o poster baixado em .imagem, o quadro mostra a "cara"
  do vídeo. Na web, o visualizador toca (para_web: video=True, video_n = o nº "VÍDEO n" do PDF).
- correcoes: linhas de rv_correcoes. Texto vigente do item = a mais recente (`em`) com situacao 'aplicada' ou
  'aceita' (o mesmo critério do painel: painel/src/dados/snapshot.ts textoEfetivo); sem ela, o texto do app.
- revisao: {situacao, revisor_email, revisor_nome?, liberada_em}. Só 'liberada' ou posterior gera laudo
  (senao NaoLiberada). revisor_email 'IA' = "Liberado pela Nova"; senão "Revisado por <nome> em <data>".
- imobiliaria: nome (str) ou {"nome", "prazo_contestacao"?, "cidade"?}. Vira o "Solicitante".
- codigo_rv: código da Renova (REVIST-…, portal_agenda.codigo_rv) — no título, na faixa e no rodapé. O cartão mostra o
  código do CONTRATO, o da imobiliária, que vem em agendamento["codigo_contrato"] (vazio = "—").
- fotos_servidor: linhas de app_fotos JÁ CONFIRMADAS (id, storage_path, ...) — prevalece o storage_path delas e
  foto do snapshot que não está na lista fica de fora (não chegou ao Storage). None = usa o snapshot inteiro.
- entrada: origem da saída/revistoria: {"snapshot", "fotos_servidor"?, "codigo_rv"?, "correcoes"?}.
- links: {"externo": url da página web do laudo, "contestacao": url} (QR codes do PDF).
- nomes: {email: nome} (revisor e vistoriador).
- agendamento: {"garantia": código, "m2": número} do agendamento (portal_agenda, via app_vistorias.agenda_id; a
  garantia cai para a da locação — rv_locacoes — quando o agendamento não tem). O snapshot do app não traz a
  garantia locatícia: ela vai no cartão como "Garantia" (fianca → "Seguro fiança", caucao → "Caução", fiador →
  "Fiador", titulo → "Título de capitalização", sem → "Sem garantia"). m2 é a metragem quando o app não informou.
- partes: partes do contrato (painel-laudo-dados `partes`: rv_vistoria_partes — sem cadastro de pessoas):
  [{papel, papel_livre?, tipo: "pf"|"pj", nome, documento?, procurador_de?, socios?: [{nome, documento?, cargo?, pp?}],
  assinado_em?}]. Vão para laudo["assinaturas"] (assinaturas_do_laudo): a folha final ASSINATURAS do PDF e o mesmo
  bloco na versão web, com o CPF mascarado (***.456.789-**) e o CNPJ por inteiro. Sem partes, a folha sai com
  linhas em branco para o locador e o locatário.
- personalizacao: white-label da imobiliária (docs/WHITE_LABEL.md) — linha de rv_personalizacao / JSON de
  rpc rv_personalizacao, com "logo" (bytes) já baixado se houver. None = padrão Renova (versão 0). Vai mesclada em
  laudo["personalizacao"] (tools/personalizacao_laudo.py) e os geradores/para_web a aplicam.

Numeração dos itens igual ao painel/app: ambiente.item, subitem logo abaixo do item principal (3.2.1).
"""
import hashlib
import html
import json
import re
import sys
import unicodedata
from datetime import datetime, timedelta, timezone
from pathlib import Path
from xml.sax.saxutils import escape

sys.path.insert(0, str(Path(__file__).parent))   # laudo_pdf / saida_pdf ao lado (tools/ ou painel/api/_laudo/)

import personalizacao_laudo as PL  # noqa: E402

VERSAO_CONVERSOR = 51   # 51: vistoriador nunca aparece no cabeçalho (os PDFs guardados são refeitos no próximo pedido); 50: sem partes, folha de assinaturas só com o título, em branco; 48: sem partes, a folha de assinaturas volta a sair em branco (linhas sem nome); 47: item sem marcação não é "conforme" (selo cinza "sem comparação com a entrada") e tira a faixa de liberada; 46: pendências em cima e itens conformes embaixo; faxina sem foto aparece no ambiente; 45: faixa verde "liberada para entrega de chaves" (saída/revistoria sem pendência), item conforme sem "SAÍDA: —", ✓ nos selos positivos e sem folha de assinaturas quando ninguém assina; 44: nomes de ambientes e itens sem caixa alta, sempre no mesmo padrão; 43: saída completa com os itens sem pendência (fotos e vídeos) e faxina item a item ("Realizar limpeza"); 42: sugestão de reparos opcional (ligada em Opções ou na personalização), título e reparo em vermelho; 39: sugestão de reparos e assinaturas do vistoriador/Renova fora do automático; 38: glossário por região (Piracicaba: "pintura usada"); 37: classificação da saída conferida pelo revisor (já constava na entrada, alteração); 36: ritmo único de espaçamento no início e entre os itens do ambiente (entrada ~3,5 mm; saída ~5,3 mm); 35: cor no nome/nº do ambiente e dos itens, ambientes da entrada a partir da pág. 3, constatação com texto próprio e sem contestação, contestação da entrada na saída; 34: empresa assinando por procuração (p.p.); 33: selos novos da saída, reparos por responsável e nome de quem assina pela Renova; 32: dois códigos — o da Renova (REVIST) no título e no rodapé, e o código do contrato (da imobiliária) no cartão; 31: assinaturas sempre em folha nova, empresa junto dos sócios; 30: medidor sem foto não mostra o quadro "FOTO NÃO ENVIADA"; 29: assinatura desenhada do vistoriador e da Renova na folha de assinaturas; 28: vistoriadores da equipe no cartão e assinaturas automáticas da Renova e do(s) vistoriador(es); 27: metragem do agendamento vale mais que a digitada no app; 26: chaves corrigidas no painel valem mais que a descrição e o ambiente "Chaves" do app; 25: "Chaves em posse do locatário" (e locador, imobiliária, portaria) quando é uma das opções de com quem estão; 24: capa sem o horário de término quando o "fim" é de outro dia ou passa de 5 h do início; 23: chaves sem repetir "com chaves", sem selo verde e sem "Onde estão", quantidade lida da descrição ("cinco simples" = 5); 22: partes (locador, locatário, fiador) no cabeçalho; 21: assinaturas com o papel em destaque e nome longo em 2 linhas; 20: sem a duração (só interna); 19: chaves num lugar só (ambiente "Chaves" vai para a seção CHAVES, com "Onde estão"); 18: sem a linha abaixo de AMBIENTES; 17: reparo pelo que o defeito descreve (vidro, ventilador, tanque…), trecho com sujeito; 16: vídeos no PDF (quadro com ▶, link e QR que abrem o vídeo na web); 15: glossário inteiro
#                         numa página; 14: textos do corpo 7% maiores, "Cuide" com fundo branco
FUSO = timezone(timedelta(hours=-3))   # Brasília (sem horário de verão desde 2019)
LIBERADAS = ("liberada", "em_contestacao", "encerrada")
ROTULOS = {"entrada": "Entrada", "saida": "Saída", "constatacao": "Constatação", "revistoria": "Revistoria"}
ORDEM_MEDIDORES = [("energia", "Energia"), ("agua", "Água"), ("gas", "Gás")]
PRAZO_PADRAO = {"entrada": 10, "constatacao": 10, "saida": 5, "revistoria": 5}
PRAZO_OBS = {"entrada": "corridos, a contar da posse do imóvel",
             "constatacao": "corridos, a contar da posse do imóvel",
             "saida": "corridos, a contar da entrega do laudo",
             "revistoria": "corridos, a contar da entrega do laudo"}
GARANTIAS = {"fianca": "Seguro fiança", "caucao": "Caução", "fiador": "Fiador",
             "titulo": "Título de capitalização", "credaluga": "Credaluga", "loft": "Loft", "credpago": "CredPago",
             "garantidora": "Garantidora",
             "sem": "Sem garantia"}
FAXINA_PADRAO = "Realizar faxina completa no ambiente e em todos os seus itens."


class NaoLiberada(ValueError):
    """A revisão ainda não foi liberada: o laudo final não pode ser gerado."""


# ---------------------------------------------------------------- utilidades


# Cidades da região sem acento no cadastro (o painel guarda "PAULINIA", "TIETE"): como escrever no laudo.
_CIDADES = {
    "PAULINIA": "Paulínia", "TIETE": "Tietê", "COSMOPOLIS": "Cosmópolis", "SAO PAULO": "São Paulo", "JUNDIAI": "Jundiaí",
    "SUMARE": "Sumaré", "HORTOLANDIA": "Hortolândia", "SANTA BARBARA D'OESTE": "Santa Bárbara d'Oeste",
    "SANTA BARBARA DOESTE": "Santa Bárbara d'Oeste", "SAO PEDRO": "São Pedro", "AGUAS DE SAO PEDRO": "Águas de São Pedro",
    "IRACEMAPOLIS": "Iracemápolis", "TATUI": "Tatuí", "ARACOIABA DA SERRA": "Araçoiaba da Serra", "IPERO": "Iperó",
    "SAO ROQUE": "São Roque", "ALUMINIO": "Alumínio", "CESARIO LANGE": "Cesário Lange", "JAGUARIUNA": "Jaguariúna",
    "MOGI GUACU": "Mogi Guaçu", "IPEUNA": "Ipeúna", "CORUMBATAI": "Corumbataí", "CORDEIROPOLIS": "Cordeirópolis",
    "ITUPEVA": "Itupeva", "SALTO DE PIRAPORA": "Salto de Pirapora", "BOITUVA": "Boituva", "MONTE MOR": "Monte Mor",
    "SAO JOSE DOS CAMPOS": "São José dos Campos", "SAO CARLOS": "São Carlos", "ARARAQUARA": "Araraquara",
    "SAO JOAO DA BOA VISTA": "São João da Boa Vista", "ANHEMBI": "Anhembi", "SALTINHO": "Saltinho",
}
_MINUSCULAS = {"de", "da", "do", "das", "dos", "e"}


def cidade_bonita(nome):
    """"PIRACICABA" -> "Piracicaba", "RIO DAS PEDRAS" -> "Rio das Pedras", "PAULINIA" -> "Paulínia".
    Já escrita com minúsculas (como o cadastro mandou) fica como está."""
    t = re.sub(r"\s+", " ", str(nome or "")).strip(" ,.-")
    if not t:
        return ""
    if t != t.upper():
        return t
    chave = "".join(ch for ch in unicodedata.normalize("NFD", t.upper()) if unicodedata.category(ch) != "Mn")
    if chave in _CIDADES:
        return _CIDADES[chave]
    partes = []
    for i, w in enumerate(t.lower().split(" ")):
        partes.append(w if i and w in _MINUSCULAS else w[:1].upper() + w[1:])
    return " ".join(partes)


def cidade_do_imovel(cidade_agenda, endereco):
    """Cidade do fecho (local da assinatura): a que estava cadastrada quando a vistoria nasceu (Tiago, 03/11/2026) —
    a do endereço gravado na vistoria, que o app monta com rua, bairro e cidade do agendamento ("…, Bairro,
    PIRACICABA"). Só sem ela vale a cidade atual do agendamento (vistoria antiga ou endereço digitado sem cidade)."""
    partes = [x.strip() for x in str(endereco or "").split(",") if x.strip()]
    if len(partes) >= 3:
        ult = re.sub(r"\s*[-/]\s*[A-Za-z]{2}$", "", partes[-1]).strip()
        if ult and not re.search(r"\d", ult) and len(ult) > 2:
            return cidade_bonita(ult)
    return cidade_bonita(cidade_agenda)

def _txt(v):
    return "" if v is None else str(v).strip()


# Nomes sempre no mesmo padrão no laudo (Tiago, 01/12/2026): nada em CAIXA ALTA. Ambiente: cada palavra com inicial
# maiúscula ("Hall Dormitórios", "Varanda Suíte 3"), conectivos em minúscula. Item: só a 1ª letra maiúscula e as palavras
# digitadas em caixa alta voltam para minúsculas. Siglas curtas (TV, WC, LED, II) ficam como estão.
_CONECTIVOS = {"de", "da", "do", "das", "dos", "e", "em", "na", "no", "nas", "nos", "com", "para", "a", "o", "ao", "à"}
_SIGLAS = {"TV", "WC", "BWC", "LED", "AC", "DCE", "PNE", "GLP", "PVC", "MDF", "II", "III", "IV", "VI", "VII", "A/C"}


def nome_padrao(nome, titulo=False):
    t = " ".join(_txt(nome).split())
    if not t:
        return t
    partes = re.split(r"(\s+|[-–/()])", t)
    saida, primeira = [], True
    for p in partes:
        if not p or not any(c.isalpha() for c in p):
            saida.append(p)
            continue
        if p.upper() in _SIGLAS and p == p.upper():
            pass
        elif not primeira and p.lower() in _CONECTIVOS:
            p = p.lower()
        elif titulo:
            p = p[:1].upper() + p[1:].lower()
        elif p == p.upper() and len(p) > 1:
            p = p.lower()
        if primeira:
            p = p[:1].upper() + p[1:]
        primeira = False
        saida.append(p)
    return "".join(saida)


def _int(v, padrao=0):
    try:
        return int(v)
    except (TypeError, ValueError):
        return padrao


def _bool(v):
    """1/0/True/False/None do SQLite -> True/False/None."""
    if v is None or v == "":
        return None
    if isinstance(v, str):
        return v.strip().lower() in ("1", "true", "sim")
    return bool(v)


def _sem_acento(t):
    return unicodedata.normalize("NFKD", str(t or "")).encode("ascii", "ignore").decode().strip().lower()


def _data(v):
    """ISO (com Z/offset ou sem) -> datetime no fuso de Brasília; None se vazio/ilegível."""
    if not v:
        return None
    if isinstance(v, datetime):
        d = v
    else:
        try:
            d = datetime.fromisoformat(str(v).strip().replace("Z", "+00:00"))
        except ValueError:
            return None
    if d.tzinfo is None:
        d = d.replace(tzinfo=timezone.utc)   # o app grava em UTC (toUtc().toIso8601String())
    return d.astimezone(FUSO)


def _dia(v):
    """Data sem hora ("2026-11-15", rv_revisoes.data_laudo) -> datetime ao meio-dia de Brasília (sem virar o dia)."""
    m = re.match(r"^\s*(\d{4})-(\d{2})-(\d{2})\s*$", str(v or ""))
    return datetime(int(m[1]), int(m[2]), int(m[3]), 12, tzinfo=FUSO) if m else _data(v)


def _dmy(d):
    return d.strftime("%d/%m/%Y") if d else ""


def _hm(d):
    return d.strftime("%H:%M") if d else ""


DURACAO_MAXIMA = timedelta(hours=5)   # acima disso o "fim" é a hora em que tocaram em "concluir", não o fim da visita


def _fim_confiavel(ini, fim):
    """O horário de término só vai à capa se for do mesmo dia (Brasília) do início e a vistoria durou até 5 horas.
    O "fim" é o momento em que o vistoriador tocou em "concluir" — às vezes horas depois, ou no dia seguinte — e a
    capa só mostra HH:MM (Tiago, 11/11/2026: laudo saiu "13:50 às 09:06"). Fora disso, mostra só o início."""
    if not ini or not fim:
        return False
    ini, fim = ini.astimezone(FUSO), fim.astimezone(FUSO)
    return ini.date() == fim.date() and timedelta(0) <= fim - ini <= DURACAO_MAXIMA


def _duracao(ini, fim):
    if not ini or not fim or fim <= ini:
        return ""
    minutos = int((fim - ini).total_seconds() // 60)
    h, m = divmod(minutos, 60)
    return f"{h}h{m:02d}min" if h else f"{m}min"


def _metragem(v):
    try:
        m = float(v)
    except (TypeError, ValueError):
        return ""
    if m <= 0:
        return ""
    return f"{m:,.2f}".replace(",", "X").replace(".", ",").replace("X", ".") + " m²"


def garantia_rotulo(codigo):
    """"fianca" -> "Seguro fiança" (código desconhecido: o próprio texto; vazio: "")."""
    c = _sem_acento(codigo)
    return GARANTIAS.get(c, _txt(codigo))


def _ficha(v):
    if isinstance(v, dict):
        return v
    try:
        j = json.loads(v) if v else {}
    except (TypeError, ValueError):
        return {}
    return j if isinstance(j, dict) else {}


def codigo_padrao(vistoria_id, data):
    """Sem código do agendamento: o mesmo fallback do painel (REVIST-<5 últimos do id>-<aammdd>)."""
    d = data or datetime.now(FUSO)
    return f"REVIST-{str(vistoria_id).replace('-', '')[-5:].upper()}-{d.strftime('%y%m%d')}"


# ---------------------------------------------------------------- correções

def texto_vigente(original, correcoes):
    """Texto que vale para o item: correção mais recente 'aplicada'/'aceita'. Desde 29/10/2026 a IA intervém: a
    correção dela (escrita e fato) já entra aplicada e o revisor aceita ou desfaz; a liberação espera o aceite do fato
    (bloqueio 'correcoes_ia'). 'sugerida' (modelo antigo), 'rejeitada', 'desfeita' e 'substituida' não contam."""
    vig = [c for c in correcoes or [] if (c.get("situacao") or "aplicada") in ("aplicada", "aceita")]
    if not vig:
        return original
    vig.sort(key=lambda c: str(c.get("em") or ""))
    return _txt(vig[-1].get("texto_corrigido")) or original


# ---------------------------------------------------------------- reparos (porte de app/lib/dominio/reparos.dart)

_DEFEITOS = {
    "mancha": r"manchas?|manchad[oa]s?",
    "furo": r"furos?|furad[oa]s?|buracos?",
    "trinca": r"trincas?|trincad[oa]s?|rachaduras?|rachad[oa]s?|fissuras?",
    "descascado": r"descascad[oa]s?|descascando|bolhas?",
    "umidade": r"umidade|infiltra[cç](ão|ões)|mofo|bolor",
    "quebrado": r"quebrad[oa]s?|danificad[oa]s?|lascad[oa]s?",
    "risco": r"riscos?|riscad[oa]s?|arranh(ão|ões|ad[oa]s?)",
    "sujeira": r"sujeiras?|suj[oa]s?|encardid[oa]s?",
    "vazamento": r"vazamentos?|vazando|goteira",
    "desgaste": r"desgastes?|desgastad[oa]s?",
    "não funciona": r"não funciona|não acende|não aquece|queimad[oa]s?",
}
_PREFIXO_DEFEITO = "Defeito: "


def _re_defeito(padrao):
    return re.compile(f"(?<![a-zà-ú])({padrao})(?![a-zà-ú])", re.IGNORECASE)

_TODOS_DEFEITOS = re.compile(f"(?<![a-zà-ú])({'|'.join(_DEFEITOS.values())})(?![a-zà-ú])", re.IGNORECASE)
_LIGA_NEGACAO = {"nem", "ou", "e", "nenhum", "nenhuma", "nenhuns", "nenhumas", "qualquer"}


def _negado_em(t, pos):
    """O defeito que começa em `pos` está negado? "sem manchas", "sem nenhum risco ou mancha", "sem riscos nem manchas":
    voltando palavra a palavra, só valem ligações (nem, ou, e, nenhum) e outros defeitos até chegar em "sem"."""
    palavras = re.findall(r"[a-zà-ú]+|[,;.]", t[:pos])
    for w in reversed(palavras):
        if w == "sem":
            return True
        if w in _LIGA_NEGACAO or _TODOS_DEFEITOS.fullmatch(w):
            continue
        return False
    return False


def defeitos_no_texto(texto):
    """Defeitos citados de forma afirmativa ("sem manchas" não conta), na ordem de _DEFEITOS."""
    t = (texto or "").lower()
    saida = []
    for nome, padrao in _DEFEITOS.items():
        ms = list(_re_defeito(padrao).finditer(t))
        if not ms:
            continue
        negado = all(_negado_em(t, m.start()) for m in ms)
        if not negado:
            saida.append(nome)
    return saida


def trecho_do_defeito(texto, defeito, estender=True):
    """Oração do texto onde o defeito aparece. Oração sem sujeito ("não funciona", "com trincas") volta uma oração para
    dizer de quem se fala ("um ventilador de teto com três pás, não funciona") — pedido do Tiago, 30/10/2026."""
    padrao = _DEFEITOS.get(defeito)
    if not padrao:
        return defeito
    m = _re_defeito(padrao).search(texto)
    if not m:
        return defeito
    ini = max(texto.rfind(x, 0, m.start()) for x in ",;.")
    ini = 0 if ini < 0 else ini + 1
    if estender and ini > 0 and all(w.lower() in _LIGACAO for w in texto[ini:m.start()].split()):
        # volta ao começo do bloco (";"/".") — o componente inteiro; bloco muito longo: só a oração anterior
        bloco = max(texto.rfind(x, 0, ini - 1) for x in ";.")
        bloco = 0 if bloco < 0 else bloco + 1
        if m.start() - bloco <= 180:
            ini = bloco
        else:
            antes = max(texto.rfind(x, 0, ini - 1) for x in ",;.")
            ini = 0 if antes < 0 else antes + 1
    fins = [i for i in (texto.find(x, m.end()) for x in ",;.") if i >= 0]
    fim = min(fins) if fins else len(texto)
    t = texto[ini:fim].strip()
    return t or defeito


# Palavras que não dizem de quem se fala: oração só com elas antes do defeito ("com trincas", "que não funciona") volta
# uma oração. "uma mancha", "furo de bucha" já têm sujeito.
_LIGACAO = {"com", "e", "que", "mas", "porém", "porem", "está", "esta", "estão", "estao", "apresenta", "apresentam",
            "apresentando", "também", "tambem", "ainda", "porque", "pois"}


# O reparo sai do que o DEFEITO descreve (vidro, ventilador, tanque…), não do nome do item: "Teto" com ventilador que
# não funciona não é "Trocar a lâmpada"; vidro trincado não leva "pintura" (Tiago, 30/10/2026). Ordem = prioridade.
_COMPONENTES = [
    ("vidro", r"vidros?|espelhos?|blindex"),
    ("ventilador", r"ventilador(es)?|exaustor(es)?|ar[- ]condicionados?|coifas?"),
    ("chuveiro", r"chuveiros?|duchas?|aquecedor(es)?"),
    ("eletrico", r"tomadas?|interruptor(es)?|campainhas?|interfones?|disjuntor(es)?|fia[cç][aã]o"),
    ("lampada", r"l[aâ]mpadas?|lumin[aá]rias?|plafons?|spots?|lustres?|arandelas?|refletor(es)?|pendentes?"),
    ("torneira", r"torneiras?|misturador(es)?|monocomando"),
    ("hidraulica", r"sif[aã]o|sif[oõ]es|flex[ií]ve(l|is)|registros?|descargas?|v[aá]lvulas?|caixa acoplada|engates?|canos?|encanamentos?"),
    ("louca", r"cubas?|tanques?|pias?|vasos?|lavat[oó]rios?|bancadas?|granito|m[aá]rmore|bacias?"),
    ("revestimento", r"pisos?|azulejos?|cer[aâ]micas?|porcelanatos?|pastilhas?|revestimentos?|rodap[eé]s?|soleiras?|ladrilhos?|rejuntes?"),
    ("calcada", r"cal[cç]adas?|cimentados?|contrapisos?|concreto|asfalto|paralelep[ií]pedos?"),
    ("pintado", r"paredes?|tetos?|forros?|muros?|fachadas?|reboco|massa corrida|pintura|gesso|alvenaria|laje"),
]
_RE_COMPONENTES = [(g, re.compile(f"(?<![a-zà-ú])({p})(?![a-zà-ú])", re.IGNORECASE)) for g, p in _COMPONENTES]


def componente_do_defeito(texto):
    """Grupo do que o trecho descreve (vidro, ventilador, lampada, louca, pintado…) ou None."""
    for g, r in _RE_COMPONENTES:
        if r.search(texto or ""):
            return g
    return None


def _componente(defeito, trecho, item):
    """O que tem o defeito: o que vem ANTES do defeito no trecho ("vidro ondulado com trinca…"); senão o item
    ("uma mancha próxima ao rodapé" em Paredes = parede); senão o trecho todo ("trinca no vidro da janela")."""
    t = trecho or ""
    padrao = _DEFEITOS.get(defeito)
    m = _re_defeito(padrao).search(t) if padrao else None
    antes = t[:m.start()] if m else ""
    return componente_do_defeito(antes) or componente_do_defeito(item) or componente_do_defeito(t)


def reparo_para(defeito, item, trecho=""):
    t = (trecho or "").lower()
    comp = _componente(defeito, t, item)
    if defeito == "descascado":
        return "Fazer pintura"
    if defeito == "mancha":
        return "Fazer pintura" if comp in ("pintado", None) else "Fazer reparo"
    if defeito == "sujeira":
        return "Fazer faxina"
    if defeito == "quebrado":
        if comp == "vidro":
            return "Trocar o espelho" if "espelho" in t else "Trocar o vidro"
        if comp == "torneira":
            return "Trocar torneira"
        return "Fazer substituição"
    if defeito == "não funciona":
        if comp == "lampada" or re.search(r"n[aã]o acende|queimad", t):
            return "Trocar a lâmpada"
        if comp == "torneira":
            return "Trocar torneira"
        return "Fazer reparo"
    if defeito == "vazamento":
        return "Trocar torneira" if comp == "torneira" else "Fazer reparo"
    if defeito == "umidade":
        return ("Fazer reparo (verificar infiltração) e pintura" if comp in ("pintado", None)
                else "Fazer reparo (verificar infiltração)")
    if defeito in ("furo", "trinca"):
        if comp == "vidro":
            return "Trocar o espelho" if "espelho" in t else "Trocar o vidro"
        if comp == "revestimento":
            return "Trocar as peças danificadas"
        return "Fazer reparo e pintura" if comp == "pintado" else "Fazer reparo"
    if defeito == "risco":
        return "Fazer pintura" if comp == "pintado" else "Fazer reparo"
    return "Fazer reparo"


def reparo_para_texto(defeito, item):
    """Reparo para um defeito escrito livre ("tomada danificada", "lâmpada que não acende")."""
    cats = defeitos_no_texto(defeito)
    if cats:
        return reparo_para(cats[0], item, defeito)
    if "faltando" in (defeito or "").lower():
        return "Fazer substituição"
    return "Fazer reparo"


_FORA_DA_PINTURA = ("vidro", "louca", "revestimento", "calcada", "torneira", "hidraulica", "eletrico", "ventilador",
                    "chuveiro", "lampada")


def reparo_coerente(reparo, defeito, item):
    """Reparo sugerido (pela IA) que contradiz o defeito volta para a regra: "Trocar a lâmpada" sem lâmpada nem "não
    acende" no defeito; "pintura" em vidro, louça, piso, aparelho."""
    r, d = (reparo or "").lower(), (defeito or "").lower()
    cats = defeitos_no_texto(d)
    comp = _componente(cats[0] if cats else "", d, item)
    if "lâmpada" in r and comp != "lampada" and not re.search(r"l[aâ]mpada|n[aã]o acende|queimad", d):
        return reparo_para_texto(defeito, item)
    if "pintura" in r and comp in _FORA_DA_PINTURA:
        return reparo_para_texto(defeito, item)
    return reparo


def categoria_da_marcacao(marcacao):
    """"Defeito: Trinca" → "trinca" (categoria de _DEFEITOS, para casar a foto marcada com o defeito do texto)."""
    d = (marcacao or "")[len(_PREFIXO_DEFEITO):].strip().lower() if (marcacao or "").startswith(_PREFIXO_DEFEITO) else ""
    cats = defeitos_no_texto(d)
    return cats[0] if cats else d


def _chave_defeito(d):
    d = re.sub(r"\(ver foto\)", "", d.lower())
    d = re.sub(r"^(uma?|duas?|\d+)\s+", "", d.strip())
    return d.strip()


def reparos_do_item(item, texto, marcacoes):
    """Sugestão de reparos de um item (entrada/constatação): defeitos do texto, da IA, fotos marcadas e reparos
    manuais, com os ajustes do vistoriador (reparo trocado/removido). -> [(defeito, reparo, origem, chave_defeito)]."""
    ficha = _ficha(item.get("ficha"))
    ajustes = ficha.get("_reparos") if isinstance(ficha.get("_reparos"), dict) else {}
    nome = _txt(item.get("nome"))
    lista, vistos = [], []

    def add(defeito, reparo, origem, chave_def="", antigo=""):
        k = _chave_defeito(defeito)
        if not k or any(v in k or k in v for v in vistos):
            return
        vistos.append(k)
        aj = ajustes.get(f"{origem}:{k}")
        if not isinstance(aj, dict) and antigo:   # ajuste feito antes do trecho ganhar o sujeito (30/10/2026)
            aj = ajustes.get(f"{origem}:{_chave_defeito(antigo)}")
        aj = aj if isinstance(aj, dict) else {}
        if aj.get("removido") is True:
            return
        trocado = _txt(aj.get("reparo"))
        lista.append((defeito, trocado or reparo, origem, chave_def))

    if not item.get("entrada_item_id") and not _txt(item.get("entrada_texto")):
        for d in defeitos_no_texto(texto):
            trecho = trecho_do_defeito(texto, d)
            add(trecho, reparo_para(d, nome, trecho), "texto", d, trecho_do_defeito(texto, d, estender=False))
    for d in ficha.get("_defeitos") or []:
        if isinstance(d, dict) and _txt(d.get("descricao")):
            desc = _txt(d["descricao"])
            rep = _txt(d.get("reparo"))
            add(desc, reparo_coerente(rep, desc, nome) if rep else reparo_para_texto(desc, nome), "ia")
    do_texto = set(defeitos_no_texto(texto)) if not item.get("entrada_item_id") and not _txt(item.get("entrada_texto")) else set()
    for m in marcacoes:
        if m and m.startswith(_PREFIXO_DEFEITO):
            d = m[len(_PREFIXO_DEFEITO):].strip()
            if categoria_da_marcacao(m) in do_texto:
                continue   # o texto já descreve este defeito ("rachaduras"); a foto marcada vai junto dele
            add(f"{d} (ver foto)", reparo_para(categoria_da_marcacao(m), nome, d), "foto", d)
    for d in ficha.get("_reparos_manuais") or []:
        if isinstance(d, dict) and _txt(d.get("descricao")):
            lista.append((_txt(d["descricao"]), _txt(d.get("reparo")) or "Fazer reparo", "manual", ""))
    return lista


# ---------------------------------------------------------------- estrutura

def _novo_foto(linha, numero, nome_item, servidor):
    from laudo_pdf import Foto   # só a dataclass (o import registra as fontes do PDF)
    fid = _txt(linha.get("id"))
    sv = servidor.get(fid) or {}
    caminho = _txt(sv.get("storage_path")) or _txt(linha.get("storage_path"))
    f = Foto(None, numero, nome_item, _dmy(_data(linha.get("capturada_em"))) + " " + _hm(_data(linha.get("capturada_em"))),
             grupo=_txt(linha.get("grupo_id")) or None)
    f.data_hora = f.data_hora.strip()
    f.id, f.caminho, f.marcacao = fid, caminho, _txt(linha.get("marcacao"))
    f.confirmada = bool(sv.get("confirmada", True)) if sv else True
    return f


def poster_do_video(caminho):
    """Poster frame ("a cara") do vídeo no Storage, ao lado dele: `{vistoria}/{id}.mp4` -> `{vistoria}/{id}.mini.jpg`
    (a regra da miniatura das fotos: app miniaturaNoServidor, painel-laudo-dados `mini`). Quem gerar o poster grava
    aqui; sem ele o PDF mostra o quadro escuro."""
    c = _txt(caminho)
    if not c:
        return ""
    return re.sub(r"\.[^./]*$", "", c) + ".mini.jpg"


def _novo_video(linha, numero, nome_item, servidor):
    """Vídeo do item: o mesmo objeto Foto (imagem = poster, baixado à parte: posters_do_laudo) + duração e poster."""
    f = _novo_foto(linha, numero, nome_item, servidor)
    f.duracao_ms = _int(linha.get("duracao_ms")) or None
    f.caminho_poster = poster_do_video(f.caminho)
    return f


def _estrutura(snapshot, correcoes, fotos_servidor=None):
    """Ambientes -> itens numerados (texto vigente) -> fotos. Devolve dict com vistoria, ambientes, extras."""
    s = snapshot or {}
    v = s.get("vistoria") or {}
    vid = _txt(v.get("id"))
    servidor = {_txt(f.get("id")): f for f in (fotos_servidor or [])}
    por_item_cor = {}
    for c in correcoes or []:
        por_item_cor.setdefault(_txt(c.get("item_id")), []).append(c)

    fotos_por_item, videos_por_item, outras = {}, {}, {}
    videos_lista = {}   # vídeos de cada item: no PDF, quadro com ▶ + link/QR para a web; na web, o visualizador toca
    for linha in s.get("fotos") or []:
        if _int(linha.get("oculta")) == 1 or linha.get("oculta") is True:
            continue
        if fotos_servidor is not None and _txt(linha.get("id")) not in servidor:
            continue   # só fotos que chegaram ao servidor (app_fotos confirmada)
        iid = _txt(linha.get("item_id"))
        if linha.get("midia") == "video":
            videos_por_item[iid] = videos_por_item.get(iid, 0) + 1
            videos_lista.setdefault(iid, []).append(linha)
            continue
        fotos_por_item.setdefault(iid, []).append(linha)
    for k in fotos_por_item:
        fotos_por_item[k].sort(key=lambda f: (str(f.get("capturada_em") or ""), _txt(f.get("id"))))

    ambientes = sorted(s.get("ambientes") or [], key=lambda a: (_int(a.get("ordem")), _txt(a.get("id"))))
    itens = sorted(s.get("itens") or [], key=lambda i: (_int(i.get("ordem")), _txt(i.get("id"))))
    ids = {_txt(i.get("id")) for i in itens}
    saida, chaves_amb = [], []
    # Ambiente "Chaves" criado pelo vistoriador (Tiago, 30/10/2026: chaves num lugar só): sai da lista de ambientes
    # (numeração sem buraco); o texto e as fotos dos itens vão para a seção CHAVES.
    for a in [x for x in ambientes if _eh_ambiente_chaves(x.get("nome"))]:
        for it in [i for i in itens if _txt(i.get("ambiente_id")) == _txt(a.get("id"))]:
            iid = _txt(it.get("id"))
            chaves_amb.append({"nome": _txt(it.get("nome")) or "Chaves",
                               "texto": texto_vigente(_txt(it.get("descricao")), por_item_cor.get(iid)),
                               "fotos": [_novo_foto(f, "", "Chaves", servidor) for f in fotos_por_item.get(iid, [])]})
    ambientes = [x for x in ambientes if not _eh_ambiente_chaves(x.get("nome"))]
    for ai, a in enumerate(ambientes):
        aid = _txt(a.get("id"))
        do_amb = [i for i in itens if _txt(i.get("ambiente_id")) == aid]
        principais = [i for i in do_amb if not i.get("pai_id") or _txt(i.get("pai_id")) not in ids]
        lista = []
        for pi, p in enumerate(principais):
            n = f"{ai + 1}.{pi + 1}"
            lista.append((p, n))
            subs = [x for x in do_amb if _txt(x.get("pai_id")) == _txt(p.get("id"))]
            lista += [(x, f"{n}.{si + 1}") for si, x in enumerate(subs)]
        nome_amb = " – ".join(x for x in (nome_padrao(a.get("nome"), titulo=True),
                                          nome_padrao(a.get("complemento"), titulo=True)) if x) or "Ambiente"
        itens_amb = []
        for it, numero in lista:
            iid = _txt(it.get("id"))
            nome = nome_padrao(it.get("nome")) or "Item"
            original = _txt(it.get("descricao"))
            fotos = [_novo_foto(f, numero, nome, servidor) for f in fotos_por_item.get(iid, [])]
            itens_amb.append({"id": iid, "numero": numero, "nome": nome, "texto": texto_vigente(original, por_item_cor.get(iid)),
                              "linha": it, "fotos": fotos, "videos": videos_por_item.get(iid, 0),
                              "videos_lista": [_novo_video(x, numero, nome, servidor) for x in
                                               sorted(videos_lista.get(iid, []), key=lambda x: str(x.get("capturada_em") or ""))]})
        saida.append({"id": aid, "numero": ai + 1, "nome": nome_amb, "linha": a, "itens": itens_amb})

    def fotos_de(iid, nome):
        return [_novo_foto(f, "", nome, servidor) for f in fotos_por_item.get(iid, [])]

    medidores = {}
    for m in s.get("medidores") or []:
        medidores[_sem_acento(m.get("tipo"))] = m
    return {"vistoria": v, "id": vid, "ambientes": saida, "medidores": medidores, "fotos_de": fotos_de,
            "chaves_ambiente": chaves_amb}


def _texto_revisao(revisao, nomes):
    r = revisao or {}
    email = _txt(r.get("revisor_email"))
    quando = _dmy(_data(r.get("liberada_em")))
    if email.upper() == "IA":
        return "Liberado pela Nova" + (f" em {quando}" if quando else "")
    nome = _txt(r.get("revisor_nome")) or (nomes or {}).get(email.lower()) or email
    if not nome:
        return ""
    return f"Revisado por {nome}" + (f" em {quando}" if quando else "")


def _medidor_basico(m, rotulo):
    if m is None:
        return {"tipo": rotulo, "ligado": None, "numero": "", "leitura": ""}
    if _bool(m.get("nao_possui")):
        return {"tipo": rotulo, "possui": False}
    d = {"tipo": rotulo, "ligado": _bool(m.get("ligado")), "numero": _txt(m.get("numero")),
         "leitura": _txt(m.get("leitura"))}
    if _bool(m.get("sem_acesso")):
        # "Sem acesso ao medidor" (app, 30/10/2026): no lugar de "não informado", o motivo do vistoriador
        motivo = _txt(m.get("motivo_sem_acesso"))
        d["numero"] = d["numero"] or "Sem acesso"
        d["leitura"] = d["leitura"] or (f"Sem acesso: {motivo}" if motivo else "Sem acesso")
        d["sem_acesso"] = motivo
    return d


# ---------------------------------------------------------------- conversão

def converter(snapshot, correcoes=None, revisao=None, imobiliaria=None, codigo_rv=None, *, fotos_servidor=None,
              entrada=None, links=None, nomes=None, agora=None, exigir_liberada=True, personalizacao=None,
              agendamento=None, partes=None, vistoriadores=None, assinatura_renova=None, entrada_zip=None,
              versao_partes=None):
    """Snapshot + correções + revisão -> {"gerador", "tipo", "laudo"} (ver docstring do módulo).
    versao_partes: "locador" ou "locatario" — a mesma vistoria só com as partes daquele lado (ver partes_da_versao).
    entrada_zip: índice das fotos da entrada vindas do ZIP da Guess (portal_agenda.entrada_fotos) — a saída montada pelo
    PDF não tem vistoria de origem no sistema; as fotos entram em cada item pelo nome do ambiente e do item."""
    rev = revisao or {}
    if exigir_liberada and (rev.get("situacao") or "") not in LIBERADAS:
        raise NaoLiberada("O laudo só pode ser gerado depois que a vistoria for liberada.")
    agora = (agora or datetime.now(FUSO)).astimezone(FUSO)
    nomes = {k.lower(): v for k, v in (nomes or {}).items()}
    links = links or {}
    imob = imobiliaria if isinstance(imobiliaria, dict) else {"nome": imobiliaria or ""}
    ag = agendamento if isinstance(agendamento, dict) else {}

    e = _estrutura(snapshot, correcoes, fotos_servidor)
    v = e["vistoria"]
    tipo = _sem_acento(v.get("tipo")) or "entrada"
    tipo = tipo if tipo in ROTULOS else "entrada"
    rotulo = ROTULOS[tipo]
    ini, fim = _data(v.get("inicio")) or _data(v.get("agendada_para")), _data(v.get("fim"))
    data_hora = _dmy(ini) + (f" · {_hm(ini)}" if ini else "") + (f" às {_hm(fim)}" if _fim_confiavel(ini, fim) else "")
    liberada = _data(rev.get("liberada_em"))
    prazo = imob.get("prazo_contestacao") or PRAZO_PADRAO[tipo]
    vistoriador = _txt(v.get("vistoriador"))
    vistoriador = nomes.get(vistoriador.lower(), vistoriador)
    info = []
    texto_rev = _texto_revisao(rev, nomes)   # só na versão web; o PDF não mostra quem revisou
    dist = v.get("distancia_conclusao")

    base = {
        "titulo": "Revistoria" if tipo == "revistoria" else f"Vistoria de {rotulo.lower()}",
        "tipo": rotulo,
        "codigo": _txt(codigo_rv) or codigo_padrao(e["id"], ini),
        # código do contrato: o que a imobiliária cadastra (agendamento → cadastro do imóvel → escrito no endereço).
        # Vai no cartão; o código da Renova (acima) fica no título e no rodapé. Tiago, 25/11/2026.
        "codigo_contrato": _txt(ag.get("codigo_contrato")),
        "imovel": _txt(v.get("endereco")),
        "tipo_imovel": _txt(v.get("tipo_imovel")).capitalize(),
        "data_hora": data_hora,
        # data definida pelo administrador da imobiliária (rv_revisoes.data_laudo, registrada em rv_laudo_datas);
        # sem ela, a da liberação. A data e a hora da vistoria e a de cada foto continuam as reais.
        "data_laudo": _dmy(_dia(rev.get("data_laudo")) or liberada or fim or ini),
        "impresso_em": agora.strftime("%d/%m/%Y %H:%M"),
        "vistoriador": vistoriador,
        "solicitante": _txt(imob.get("nome")) or _txt(v.get("solicitante")),
        "glossario": glossario_regiao(imob.get("regiao")),   # Piracicaba: "pintura usada" no lugar de "pintura velha"
        "prazo_contestacao": _int(prazo, PRAZO_PADRAO[tipo]),
        "prazo_obs": PRAZO_OBS[tipo],
        # Tiago, 16/11/2026: vale a metragem cadastrada no agendamento; a que o vistoriador digitou no app só entra
        # quando o agendamento não tem metragem.
        "metragem": _metragem(ag.get("m2")) or _metragem(v.get("metragem")),
        "garantia": garantia_rotulo(ag.get("garantia")),
        "faxinado": _bool(v.get("faxinado")),
        "duracao": _duracao(ini, fim),
        "info": info,
        # fecho "Piracicaba, 3 de novembro de 2026": a cidade do imóvel (Tiago, 03/11/2026); sem ela, a da imobiliária
        "cidade_emissao": cidade_do_imovel(ag.get("cidade"), v.get("endereco")) or _txt(imob.get("cidade")) or "Sorocaba",
        "link_externo": _txt(links.get("externo")) or None,
        "link_contestacao": None if tipo == "constatacao" else (_txt(links.get("contestacao")) or None),
        "revisao": texto_rev,
        "vistoria_id": e["id"],
        "gerado_em": agora.isoformat(),
    }
    # Distância da conclusão até o endereço: só interna (painel → Operação: tempos e mapa). Pedido do Tiago
    # (29/10/2026): não vai ao laudo, nem no PDF nem na web. `dist` fica de fora de propósito.
    del dist
    base["personalizacao"] = PL.mesclar(personalizacao, imob_nome=base["solicitante"])

    if tipo in ("saida", "revistoria"):
        conv = {"gerador": "saida", "tipo": tipo, "laudo": _converter_saida(base, e, tipo, entrada, entrada_zip)}
    else:
        conv = {"gerador": "laudo", "tipo": tipo, "laudo": _converter_laudo(base, e)}
    lau = conv["laudo"]
    lau["liberada"] = (rev.get("situacao") or "") in LIBERADAS   # faixa "liberada para entrega de chaves" (saída)
    if versao_partes in VERSOES_PARTES:
        partes = partes_da_versao(partes, versao_partes)
    ass = assinaturas_do_laudo(partes)
    if versao_partes in VERSOES_PARTES:
        # só o lado da versão; sem nome cadastrado, a linha sai em branco para assinar (Tiago, 02/12/2026)
        alvo, outro, rot = (("LOCADOR", "LOCAT", "Locador") if versao_partes == "locador" else ("LOCATÁRIO", "LOCAD", "Locatário"))
        ass["grupos"] = [g for g in ass["grupos"] if not g["titulo"].startswith(outro)]
        if not any(g["titulo"].startswith(alvo[:5]) for g in ass["grupos"]):
            ass["grupos"].insert(0, {"titulo": alvo, "itens": [_pessoa("", rot)]})
        lau["titulo"] = f'{lau["titulo"]} · {VERSOES_PARTES[versao_partes]}'
        lau["versao_partes"] = versao_partes
    # Renova e vistoriador(es) também assinam (Tiago, 16/11/2026), de forma automática: o vistoriador ao concluir a
    # vistoria no app, a Renova ao liberar o laudo. Por laudo, a equipe pode desligar (rv_revisoes.assinaturas).
    quem = vistoriadores_do_laudo(vistoriadores, lau.get("vistoriador"), v.get("fim"))
    if len(quem) > 1:
        lau["vistoriador"] = "\n".join(q["nome"] + (" (líder)" if q.get("lider") else "") for q in quem)
    # Sem nenhuma parte cadastrada: a folha de assinaturas sai EM BRANCO (endereço + linhas de locador e locatário
    # sem nome), para assinar à mão (Tiago, 04/12/2026). Quem não quer a folha desmarca "Folha de assinaturas".
    ass["grupos"] = ass["grupos"] + assinaturas_renova(quem, rev, nomes, assinatura_renova, base.get("personalizacao"))
    tipo_txt = "Laudo de REVISTORIA" if tipo == "revistoria" else f"Laudo de vistoria de {rotulo.upper()}"
    if versao_partes in VERSOES_PARTES:
        tipo_txt = f"{tipo_txt} ({VERSOES_PARTES[versao_partes].lower()})"
    ass["subtitulo"] = " · ".join(x for x in [tipo_txt, lau["codigo"], lau["imovel"], lau["data_laudo"]] if x)
    ass["fotos"] = _n_fotos_proprias(lau)
    ass["prazo"] = lau["prazo_contestacao"]
    lau["assinaturas"] = ass
    lau["partes_cabecalho"] = partes_cabecalho(partes)
    return conv


# ---------------------------------------------------------------- partes do contrato (folha de assinaturas)

PAPEIS = {"locador": "Locador", "locatario": "Locatário", "fiador": "Fiador", "caucionante": "Caucionante",
          "procurador": "Procurador", "testemunha": "Testemunha", "administradora": "Imobiliária",
          "outro": "Outro"}
GRUPOS_PARTES = [("locador", "LOCADOR", "LOCADORES"), ("locatario", "LOCATÁRIO", "LOCATÁRIOS"),
                 (None, "OUTRAS PARTES", "OUTRAS PARTES")]
_CPF_MASCARADO = re.compile(r"^\*{3}\.\d{3}\.\d{3}-\*{2}$")


def _digitos(v):
    return re.sub(r"\D", "", _txt(v))


def mascarar_documento(doc, completo=False):
    """CPF -> ***.456.789-** ; CNPJ por inteiro (12.345.678/0001-90); outro número: só o final. Já mascarado
    (painel-laudo-dados mascara para quem não é gestor): fica como veio. `completo` (a parte pediu "mostrar CPF
    completo no laudo"): o CPF sai por inteiro (123.456.789-09)."""
    s = _txt(doc)
    if not s:
        return ""
    if "*" in s:
        return s
    d = _digitos(s)
    if len(d) == 11 and completo:
        return f"{d[:3]}.{d[3:6]}.{d[6:9]}-{d[9:]}"
    if len(d) == 11:
        return f"***.{d[3:6]}.{d[6:9]}-**"
    if len(d) == 14:
        return f"{d[:2]}.{d[2:5]}.{d[5:8]}/{d[8:12]}-{d[12:]}"
    return f"***{d[-3:]}" if len(d) > 3 else ("***" if d else "")


def rotulo_documento(doc, completo=False):
    """'CPF ***.456.789-**' | 'CPF 123.456.789-09' (completo) | 'CNPJ 12.345.678/0001-90' | 'Doc. ***123' | ''."""
    s = _txt(doc)
    m = mascarar_documento(s, completo)
    if not m:
        return ""
    d = _digitos(s)
    if len(d) == 11 or _CPF_MASCARADO.match(s):
        return f"CPF {m}"
    if len(d) == 14:
        return f"CNPJ {m}"
    return f"Doc. {m}"


def _papel_rotulo(p):
    papel = _sem_acento(p.get("papel"))
    if papel == "procurador":
        de = _txt(p.get("procurador_de"))
        return f"Procurador de {de}" if de else "Procurador"
    if papel == "outro" or papel not in PAPEIS:
        return _txt(p.get("papel_livre")) or "Outro"
    return PAPEIS[papel]


def _assinado(v):
    d = _data(v)
    return f"{_dmy(d)} {_hm(d)}" if d else ""


def _pessoa(nome, linha, assinado_em=None):
    # Nome em CAIXA ALTA na folha de assinaturas (Tiago, 02/12/2026): pessoas e empresas no mesmo padrão. Passar
    # para "Primeira Maiúscula" erraria siglas e partículas (LTDA, S.A., "AE", "de").
    return {"tipo": "pessoa", "nome": _txt(nome).upper(), "linha": linha, "assinado": _assinado(assinado_em)}


LIMITE_PARTES_CABECALHO = 7   # a partir daqui o cabeçalho mostra só locadores e locatários


def partes_cabecalho(partes):
    """Partes no começo do laudo (Tiago, 30/10/2026 — como no padrão antigo dele): [(rótulo, nomes)] para a 1ª faixa do
    cartão do cabeçalho: Locador(es), Locatário(s), Fiador(es) e Outras partes (com o papel). Só os nomes; os
    documentos ficam na folha de assinaturas."""
    grupos = {"locador": [], "locatario": [], "fiador": [], "outras": []}
    for p in partes or []:
        if not isinstance(p, dict) or not _txt(p.get("nome")):
            continue
        papel = _sem_acento(p.get("papel"))
        if papel in ("locador", "locatario", "fiador"):
            grupos[papel].append(_txt(p.get("nome")))
        elif papel == "administradora" or (papel == "outro" and _sem_acento(_txt(p.get("papel_livre"))).startswith(("imobiliaria", "administradora"))):
            continue   # administradora e imobiliária só assinam: não entram como parte no cabeçalho (Tiago, 02/12/2026)
        else:
            grupos["outras"].append(f"{_txt(p.get('nome'))} ({_papel_rotulo(p)})")
    rot = {"locador": ("Locador", "Locadores"), "locatario": ("Locatário", "Locatários"),
           "fiador": ("Fiador", "Fiadores"), "outras": ("Outra parte", "Outras partes")}
    # Muitas partes (Tiago, 01/11/2026): com LIMITE_PARTES_CABECALHO ou mais assinantes, o cabeçalho traz só locadores
    # e locatários; fiadores, testemunhas e as demais partes ficam na folha de assinaturas (que lista todos).
    total = sum(len(v) for v in grupos.values())
    if total >= LIMITE_PARTES_CABECALHO:
        grupos["fiador"], grupos["outras"] = [], []
    # Um nome por linha (Tiago, 16/11/2026): com vírgula, dois locadores pareciam um só. O PDF e a web põem cada
    # nome na sua linha, com a cor do papel (laudo_pdf.COR_PAPEL / .lw-papel-*).
    return [(rot[k][len(v) > 1], "\n".join(v)) for k, v in grupos.items() if v]


VERSOES_PARTES = {"locador": "Versão locador", "locatario": "Versão locatário"}
_LADO_DO_PAPEL = {"locador": "locador", "locatario": "locatario", "fiador": "locatario", "caucionante": "locatario"}


def partes_da_versao(partes, lado):
    """Partes de UMA versão do laudo (Tiago, 02/12/2026 — AE Patrimônio, entrada: locador e locatário assinam em
    vias separadas). Locador: os locadores. Locatário: locatários, fiadores e caucionantes. A administradora /
    imobiliária, testemunhas e outras partes entram nas duas; o procurador segue quem ele representa."""
    lista = [p for p in (partes or []) if isinstance(p, dict)]
    nome_lado = {_sem_acento(_txt(p.get("nome"))): _LADO_DO_PAPEL[_sem_acento(p.get("papel"))]
                 for p in lista if _sem_acento(p.get("papel")) in _LADO_DO_PAPEL and _txt(p.get("nome"))}
    saida = []
    for p in lista:
        papel = _sem_acento(p.get("papel"))
        de = _LADO_DO_PAPEL.get(papel)
        if papel == "procurador":
            de = nome_lado.get(_sem_acento(_txt(p.get("procurador_de"))))
        if de in (None, lado):
            saida.append(p)
    return saida


def assinaturas_do_laudo(partes):
    """Partes do contrato -> {"grupos": [{"titulo", "itens"}], "vazio"} para a folha ASSINATURAS (PDF e web).
    Grupos: LOCADOR(ES), LOCATÁRIO(S) e OUTRAS PARTES, na ordem em que as partes vieram. Item "pessoa": linha de
    assinatura, nome, "Papel · CPF ***.456.789-**" e, se já assinou pelo link, "assinado" (dd/mm/aaaa hh:mm). Item
    "empresa": "RAZÃO SOCIAL · CNPJ ..." + texto + um bloco "pessoa" por sócio/representante (empresa sem sócio
    vira um bloco só, com o CNPJ). Sem partes: linhas em branco para o locador e o locatário."""
    lista = [p for p in (partes or []) if isinstance(p, dict) and _txt(p.get("nome"))]
    grupos = []
    # A imobiliária que assina (parte "Outro" com o papel "Imobiliária", criada pelo seletor do painel) tem grupo
    # próprio, IMOBILIÁRIA, no mesmo padrão de LOCADOR e LOCATÁRIO (Tiago, 02/12/2026).
    def eh_imob(p):
        # "Administradora" é a imobiliária: assina como IMOBILIÁRIA (Tiago, 02/12/2026)
        return _sem_acento(p.get("papel")) == "administradora" or (
            _sem_acento(p.get("papel")) == "outro" and _sem_acento(_txt(p.get("papel_livre"))).startswith("imobiliaria"))

    # A segunda empresa que assina como ADMINISTRADORA (parte "Outro" com esse papel, ex.: a Solo na AE) tem o grupo dela.
    def eh_adm(p):
        return _sem_acento(p.get("papel")) == "outro" and _sem_acento(_txt(p.get("papel_livre"))).startswith("administradora")

    for chave, um, varios in GRUPOS_PARTES[:2] + [("#adm", "ADMINISTRADORA", "ADMINISTRADORAS"),
                                                       ("#imob", "IMOBILIÁRIA", "IMOBILIÁRIAS")] + GRUPOS_PARTES[2:]:
        sel = [p for p in lista if (eh_imob(p) if chave == "#imob" else eh_adm(p) if chave == "#adm" else
                                    _sem_acento(p.get("papel")) == chave if chave
                                    else _sem_acento(p.get("papel")) not in ("locador", "locatario") and not eh_imob(p) and not eh_adm(p))]
        itens = []
        for p in sel:
            nome, papel = _txt(p.get("nome")), _papel_rotulo(p)
            doc = rotulo_documento(p.get("documento"), p.get("cpf_completo") is True)
            socios = [s for s in (p.get("socios") or []) if isinstance(s, dict) and _txt(s.get("nome"))]
            if _sem_acento(p.get("tipo")) == "pj" and socios:
                # Por procuração (Tiago, 28/11/2026): quem assina pela empresa pode ser um sócio OU um procurador
                # ("pp": a imobiliária, por exemplo). No p.p. a linha traz a RAZÃO SOCIAL e, embaixo, "p.p. Procurador".
                n_pp = sum(1 for s in socios if s.get("pp") is True)
                como = ("por procuração, conforme abaixo" if n_pp == len(socios)
                        else "pelos sócios e por procuração, conforme abaixo" if n_pp else "pelos sócios abaixo")
                texto = f"Pessoa jurídica, representada {como}"
                if not chave or chave in ("#imob", "#adm"):
                    texto = f"{papel} · pessoa jurídica, representada {como}"
                itens.append({"tipo": "empresa", "titulo": " · ".join(x for x in [nome.upper(), doc] if x),
                              "texto": texto, "assinado": _assinado(p.get("assinado_em")),
                              "socios": [_pessoa(nome.upper(),
                                                 " · ".join(x for x in ["p.p. " + _txt(s.get("nome")),
                                                                        rotulo_documento(s.get("documento"), s.get("cpf_completo") is True)] if x),
                                                 s.get("assinado_em")) if s.get("pp") is True else
                                         _pessoa(_txt(s.get("nome")),
                                                 " · ".join(x for x in [_txt(s.get("cargo")) or "Sócio",
                                                                        rotulo_documento(s.get("documento"), s.get("cpf_completo") is True)] if x),
                                                 s.get("assinado_em")) for s in socios]})
            else:
                itens.append(_pessoa(nome, " · ".join(x for x in [papel, doc] if x), p.get("assinado_em")))
        if itens:
            grupos.append({"titulo": um if len(itens) == 1 else varios, "itens": itens})
    # Sem nome de locador ou de locatário, a linha dele sai em branco para assinar à mão — também quando há outras
    # partes (só a imobiliária, por exemplo). Antes só saía em branco se não houvesse parte nenhuma (Tiago, 02/12/2026).
    # Ninguém cadastrado: folha de assinatura "física" (Tiago, 04/12/2026), quatro espaços sem papel nem nome; quem
    # assina escreve o nome, o CPF e se é locador, locatário etc.
    if not lista:
        # só o título ASSINATURAS e a folha em branco: sem linhas, sem campos (Tiago, 04/12/2026)
        return {"grupos": [{"titulo": "", "itens": [], "em_branco": True}], "vazio": True}
    if not any(g["titulo"].startswith("LOCAD") for g in grupos):
        grupos.insert(0, {"titulo": "LOCADOR", "itens": [_pessoa("", "Locador")]})
    if not any(g["titulo"].startswith("LOCAT") for g in grupos):
        grupos.insert(1, {"titulo": "LOCATÁRIO", "itens": [_pessoa("", "Locatário")]})
    return {"grupos": grupos, "vazio": not lista}


def vistoriadores_do_laudo(vistoriadores, nome_unico="", fim=None):
    """[{nome, lider, concluiu_em}] de quem fez a vistoria: a lista do servidor (equipe) ou, sem ela, o vistoriador
    único com o fim da vistoria."""
    lista = [{"nome": _txt(q.get("nome")), "lider": bool(q.get("lider")), "concluiu_em": q.get("concluiu_em"),
              "tracos": tracos_ok(q.get("tracos"))}
             for q in (vistoriadores or []) if isinstance(q, dict) and _txt(q.get("nome"))]
    if not lista and _txt(nome_unico):
        lista = [{"nome": _txt(nome_unico).split("\n")[0], "lider": False, "concluiu_em": fim}]
    return lista


def tracos_ok(t):
    """Desenho da assinatura conferido: [[[x, y], ...], ...] com x e y entre 0 e 1; None se não servir."""
    try:
        out = [[[min(1.0, max(0.0, float(p[0]))), min(1.0, max(0.0, float(p[1])))] for p in tr] for tr in t if tr]
        return out if sum(len(tr) for tr in out) >= 2 else None
    except (TypeError, ValueError, IndexError):
        return None


def assinaturas_renova(quem, revisao, nomes=None, renova=None, pers=None):
    """Grupos VISTORIADOR(ES) e RENOVA VISTORIAS da folha de assinaturas. Desde 30/11/2026 (Tiago) as duas ficam FORA
    do automático: entram se a imobiliária marcar na personalização (assinatura_vistoriador / assinatura_renova) ou
    se a equipe ligar naquele laudo (rv_revisoes.assinaturas, que vale sobre a escolha da imobiliária)."""
    rev = revisao or {}
    p = pers if isinstance(pers, dict) else {}
    op = {"renova": p.get("assinatura_renova") is True, "vistoriador": p.get("assinatura_vistoriador") is True}
    if isinstance(rev.get("assinaturas"), dict):
        op.update({k: v for k, v in rev["assinaturas"].items() if isinstance(v, bool)})
    # um grupo só, RENOVA VISTORIAS: a empresa primeiro, depois quem vistoriou (não abre uma página só para a empresa)
    itens = []
    if op.get("renova") is True:
        # sem o nome de quem revisou: o PDF não mostra o revisor
        ren = renova if isinstance(renova, dict) else {}
        # quem assina pela empresa (Ajustes > Assinaturas, Tiago 26/11/2026): "<nome> · <cargo>" no lugar da linha
        nome_sig = str(ren.get("nome") or "").strip()
        if nome_sig:   # "<Nome>" / "<CARGO> · Renova Vistorias"
            b = _pessoa(nome_sig, f"{str(ren.get('cargo') or '').strip() or 'Responsável'} · Renova Vistorias",
                        ren.get("assinado_em") or rev.get("liberada_em"))
        else:
            b = _pessoa("Renova Vistorias", "Empresa responsável pelo laudo", ren.get("assinado_em") or rev.get("liberada_em"))
        if tracos_ok(ren.get("tracos")):
            b["tracos"] = tracos_ok(ren.get("tracos"))
        itens.append(b)
    if op.get("vistoriador") is True:
        for q in quem:
            b = _pessoa(q["nome"], "Vistoriador(a)" + (" · líder da equipe" if q.get("lider") else ""), q.get("concluiu_em"))
            if q.get("tracos"):
                b["tracos"] = q["tracos"]
            itens.append(b)
    return [{"titulo": "RENOVA VISTORIAS", "itens": itens}] if itens else []


def hash_partes(partes):
    """O que das partes entra no hash do PDF: o que é impresso (CPF já mascarado — o mesmo para o gestor e para a
    imobiliária, que recebe o CPF mascarado do servidor)."""
    return assinaturas_do_laudo(partes)["grupos"] if partes else None


def _n_fotos_proprias(laudo):
    """Fotos desta vistoria no laudo (com as repetidas agrupadas; sem as da vistoria de origem)."""
    vistos, n = set(), 0

    def add(fs):
        nonlocal n
        for f in fs or []:
            if hasattr(f, "imagem") and id(f) not in vistos:
                vistos.add(id(f))
                n += 1 + int(getattr(f, "repetidas", 0) or 0)
    for a in laudo.get("ambientes", []):
        add(a.get("fotos"))
        add(a.get("fotos_faxina"))
        for it in a.get("itens", []):
            add(it.get("fotos"))
    for m in laudo.get("medidores") or []:
        add(m.get("fotos"))
    if isinstance(laudo.get("chaves"), dict):
        add(laudo["chaves"].get("fotos"))
    return n


def _eh_ambiente_chaves(nome):
    n = _sem_acento(_txt(nome)).lower().strip()
    return n in ("chave", "chaves") or n.startswith(("chaves ", "chave ", "chaves/", "chaves e "))


def _chaves_no_ambiente(e):
    """Itens de um ambiente "Chaves" que o vistoriador criou (ex.: "Quantidade: duas tetras e sete simples"): entram
    na linha CHAVES (o ambiente sai da lista)."""
    return [{"nome": x["nome"], "texto": x["texto"]} for x in e.get("chaves_ambiente") or [] if _txt(x.get("texto"))]


def _fotos_das_chaves(e):
    """Fotos das chaves: as do app (item chaves:<vistoria>) e as do ambiente "Chaves", se houver."""
    return e["fotos_de"](f"chaves:{e['id']}", "Chaves") + [f for x in e.get("chaves_ambiente") or [] for f in x["fotos"]]


def _chaves_entrada(e):
    """Chaves num lugar só: quantidade/descrição, onde estão (vistoria.local_chaves) e as fotos. O vistoriador que contou
    as chaves no ambiente "Chaves" e marcou "sem chaves" com o motivo "ficaram com a imobiliária" registrou, na
    verdade, onde elas estão: vira COM CHAVES com "Onde estão"."""
    v = e["vistoria"]
    com = _bool(v.get("com_chaves"))
    fotos = _fotos_das_chaves(e)
    amb = _chaves_no_ambiente(e)
    onde = _txt(v.get("local_chaves"))
    motivo = _txt(v.get("motivo_sem_chaves"))
    if v.get("chaves_texto_painel"):
        amb = []    # a equipe escreveu o texto das chaves no painel: ele substitui o do ambiente "Chaves"
    if v.get("chaves_do_painel"):
        # chaves corrigidas no painel (rv_revisoes.chaves): o texto do ambiente "Chaves" só fica quando não contradiz
        # a correção (sem chaves, ou quantidade diferente da contada ali, some); as fotos continuam
        import laudo_pdf as L
        qtd = _int(v.get("qtd_chaves")) or 0
        contado = L.contar_chaves("; ".join(str(x.get("texto") or "") for x in amb))
        if com is False or (qtd and contado not in (None, qtd)):
            amb = []
    if com is False and amb and motivo and not onde:
        com, onde = True, motivo
    if com is None:
        return {"com_chaves": None, "no_ambiente": amb, "onde": onde, "fotos": fotos} if amb or fotos or onde else None
    if com:
        return {"com_chaves": True, "quantidade": _int(v.get("qtd_chaves")), "descricao": _txt(v.get("desc_chaves")),
                "onde": onde, "fotos": fotos, "no_ambiente": amb}
    return {"com_chaves": False, "motivo": motivo, "onde": onde, "no_ambiente": amb, "fotos": fotos}


def _inicial(t):
    """Primeira letra maiúscula (o defeito vem do meio do texto do item: "com vários pontos de rachaduras")."""
    t = str(t or "").strip()
    return t[:1].upper() + t[1:] if t[:1].islower() else t


def _converter_laudo(base, e):
    laudo = dict(base)
    ambientes, reparos = [], []
    for a in e["ambientes"]:
        itens = [{"numero": it["numero"], "nome": it["nome"], "texto": it["texto"], "id": it["id"]} for it in a["itens"]]
        fotos = [f for it in a["itens"] for f in it["fotos"]]
        ambientes.append({"numero": a["numero"], "nome": a["nome"], "id": a["id"], "itens": itens, "fotos": fotos,
                          "videos": sum(it["videos"] for it in a["itens"]),
                          "videos_lista": [v for it in a["itens"] for v in it.get("videos_lista", [])]})
        for it in a["itens"]:
            marc = [f.marcacao for f in it["fotos"]]
            for defeito, reparo, _origem, chave in reparos_do_item(it["linha"], it["texto"], marc):
                marcadas = [f for f in it["fotos"] if chave and categoria_da_marcacao(f.marcacao) in
                            (chave.lower(), *defeitos_no_texto(chave))]
                reparos.append({"numero": it["numero"], "ambiente": a["nome"], "item": it["nome"],
                                "defeito": _inicial(defeito), "reparo": _inicial(reparo),
                                "fotos": marcadas or it["fotos"][:4]})
    laudo["ambientes"] = ambientes
    laudo["reparos"] = reparos
    laudo["medidores"] = [dict(_medidor_basico(e["medidores"].get(k), rot), fotos=e["fotos_de"](f"medidor:{e['id']}:{k}", f"Medidor de {rot.lower()}"))
                          for k, rot in ORDEM_MEDIDORES if k in e["medidores"]]
    for m in laudo["medidores"]:
        if m.get("possui") is False and not m["fotos"]:
            m.pop("fotos")
    laudo["chaves"] = _chaves_entrada(e)
    return laudo


def _resumo_origem(v):
    try:
        j = json.loads(v.get("entrada_resumo") or "{}")
    except (TypeError, ValueError):
        return {}
    return j if isinstance(j, dict) else {}


# ---------------------------------------------------------------- fotos da entrada pelo ZIP da Guess (26/11/2026)

_PARADAS = {"E", "DE", "DA", "DO", "DAS", "DOS", "COM", "A", "O", "AS", "OS", "EM", "NA", "NO"}


def _fichas(s):
    """Palavras do nome sem acento e sem as de ligação ("Piso / Rodapés" e "PISO_RODAPES" dão o mesmo)."""
    t = re.sub(r"[^A-Z0-9]+", " ", _sem_acento(s).upper())
    return frozenset(w for w in t.split() if w not in _PARADAS)


def _casar(nome, candidatos, chave_nome, numero=None, chave_num=None):
    """O candidato de mesmo nome; senão o que contém (ou está contido no) nome; desempate pelo número."""
    alvo = _fichas(nome)
    if not alvo:
        return None
    iguais = [c for c in candidatos if _fichas(c.get(chave_nome)) == alvo]
    parecidos = [c for c in candidatos if c not in iguais and _fichas(c.get(chave_nome))
                 and (_fichas(c.get(chave_nome)) <= alvo or alvo <= _fichas(c.get(chave_nome)))]
    for grupo in (iguais, parecidos):
        if len(grupo) == 1:
            return grupo[0]
        if len(grupo) > 1:
            if numero is not None and chave_num:
                mesmo = [c for c in grupo if str(c.get(chave_num)) == str(numero)]
                if mesmo:
                    return mesmo[0]
            return grupo[0]
    return None


def _fotos_zip_por_item(indice, ambientes_saida):
    """{id do item da saída: [Foto]} casando ambiente e item pelo nome (o nº desempata). Ambiente/item sem par
    fica sem foto da entrada — nunca uma foto em item errado."""
    if not isinstance(indice, dict) or not indice.get("ambientes"):
        return {}
    zamb = [a for a in indice["ambientes"] if isinstance(a, dict)]
    saida = {}
    for pos, a in enumerate(ambientes_saida):
        za = _casar(_txt(a["linha"].get("nome")) or a["nome"], zamb, "nome", pos + 1, "numero")
        if not za:
            continue
        zitens = [i for i in za.get("itens") or [] if isinstance(i, dict)]
        for it in a["itens"]:
            zi = _casar(it["nome"], [z for z in zitens if len(_txt(z.get("numero")).split(".")) == len(it["numero"].split("."))]
                        or zitens, "nome")
            if zi is None:   # sem item de mesmo nome: fica sem foto da entrada (o nº sozinho não basta)
                continue
            fotos = []
            for f in zi.get("fotos") or []:
                c = _txt(f.get("caminho"))
                if c:
                    fotos.append(_novo_foto({"id": c, "capturada_em": f.get("data"), "storage_path": c}, it["numero"], it["nome"], {}))
            if fotos:
                saida[it["id"]] = fotos
    return saida


SITUACAO_CONTESTACAO = {"mantido": "não procede", "improcedente": "não procede", "negado": "não procede",
                        "corrigido": "procede", "procedente": "procede", "aceito": "procede", "alterado": "procede",
                        "manutencao": "manutenção, de responsabilidade do locador",
                        "revistoria": "procede, item conferido de novo"}


def glossario_regiao(regiao):
    import laudo_pdf as L
    return L.glossario_da_regiao(regiao)


def contestacao_da_entrada(entrada):
    """Itens contestados na vistoria de entrada, com a resposta da Renova, para acompanhar o laudo de saída."""
    saida = []
    for a in (entrada or {}).get("contestacao") or []:
        if not isinstance(a, dict) or not _txt(a.get("texto")):
            continue
        sit = _txt(a.get("situacao")).lower()
        saida.append({"parte": "Locador" if _txt(a.get("parte")) == "locador" else "Locatário",
                      "local": " › ".join(x for x in (_txt(a.get("ambiente")), _txt(a.get("item"))) if x) or "Imóvel",
                      "texto": _txt(a.get("texto")),
                      "situacao": SITUACAO_CONTESTACAO.get(sit, "aguardando resposta" if not sit else sit),
                      "resposta": _txt(a.get("resposta"))})
    return saida


def _converter_saida(base, e, tipo, entrada, entrada_zip=None):
    laudo = dict(base)
    if tipo == "saida":
        laudo["contestacao_entrada"] = contestacao_da_entrada(entrada)
    v = e["vistoria"]
    revistoria = tipo == "revistoria"
    origem = None
    itens_origem = {}
    if entrada and entrada.get("snapshot"):
        origem = _estrutura(entrada["snapshot"], entrada.get("correcoes"), entrada.get("fotos_servidor"))
        for a in origem["ambientes"]:
            for it in a["itens"]:
                itens_origem[it["id"]] = it
    resumo = _resumo_origem(v)
    # sem vistoria de origem no sistema (saída montada pelo PDF): as fotos da entrada vêm do ZIP, quando houver
    zip_por_item = _fotos_zip_por_item(entrada_zip, e["ambientes"]) if not itens_origem and not revistoria else {}

    ambientes = []
    for a in e["ambientes"]:
        la = a["linha"]
        itens = []
        for it in a["itens"]:
            ln = it["linha"]
            orig = itens_origem.get(_txt(ln.get("entrada_item_id")))
            itens.append({
                "id": it["id"], "numero": it["numero"], "nome": it["nome"],
                "entrada_texto": _txt(ln.get("entrada_texto")) or (orig["texto"] if orig else ""),
                "situacao": _txt(ln.get("situacao")),
                "descricao": it["texto"],
                "reparo": _txt(ln.get("reparo")),
                "classificacao": _sem_acento(ln.get("classificacao")),
                "classificacao_conferida": _bool(ln.get("classificacao_conferida")),
                "fotos": it["fotos"],
                "videos_lista": it.get("videos_lista", []),
                "fotos_entrada": ([_reetiquetar(f, it["numero"], it["nome"]) for f in orig["fotos"]] if orig
                                  else zip_por_item.get(it["id"], [])),
            })
        amb = {"numero": a["numero"], "nome": a["nome"], "id": a["id"], "itens": itens}
        if not revistoria and _bool(la.get("faxina")):
            amb["faxina"] = True
            amb["faxina_texto"] = _txt(la.get("faxina_texto")) or FAXINA_PADRAO
        ambientes.append(amb)
    laudo["ambientes"] = ambientes
    laudo["rotulo_anterior"] = "Saída" if revistoria else "Entrada"

    # vistoria de origem (cartão: "Vistoria de entrada/saída: código · data")
    ov = origem["vistoria"] if origem else {}
    o_ini = _data(ov.get("inicio")) or _data(resumo.get("data"))
    ref = {"codigo": _txt((entrada or {}).get("codigo_rv")), "data_hora": f"{_dmy(o_ini)} {_hm(o_ini)}".strip()}
    if origem:
        ref.update(ambientes=len(origem["ambientes"]),
                   fotos=sum(len(it["fotos"]) for a in origem["ambientes"] for it in a["itens"]),
                   faxinado=_bool(ov.get("faxinado")))
    laudo["entrada"] = ref if (ref["codigo"] or ref["data_hora"]) else {}

    if revistoria:
        laudo["medidores"] = []
        laudo["chaves"] = False
        return laudo

    # medidores entrada × saída
    med_origem = {}
    if origem:
        med_origem = {k: _txt(m.get("leitura")) for k, m in origem["medidores"].items()}
    for m in resumo.get("medidores") or []:
        if isinstance(m, dict):
            med_origem.setdefault(_sem_acento(m.get("tipo")), _txt(m.get("leitura")))
    medidores = []
    for k, rot in ORDEM_MEDIDORES:
        if k not in e["medidores"]:
            continue
        m = _medidor_basico(e["medidores"][k], rot)
        if m.get("possui") is not False:
            m["leitura_saida"] = m.pop("leitura", "")
            m["leitura_entrada"] = med_origem.get(k, "")
        fotos = e["fotos_de"](f"medidor:{e['id']}:{k}", f"Medidor de {rot.lower()}")
        if fotos or m.get("possui") is not False:
            m["fotos"] = fotos
        medidores.append(m)
    laudo["medidores"] = medidores

    # chaves entrada × saída
    import laudo_pdf as L   # (import tardio, como em gerar_*: frase/quantidade das chaves iguais às da entrada)
    com = _bool(v.get("com_chaves"))
    qtd_ent, desc_ent = None, ""
    if origem:
        ovv = origem["vistoria"]
        if _bool(ovv.get("com_chaves")):
            qtd_ent, desc_ent = _int(ovv.get("qtd_chaves")), _txt(ovv.get("desc_chaves"))
        elif _bool(ovv.get("com_chaves")) is False:
            qtd_ent = 0
    elif resumo.get("quantidadeChaves") is not None:
        qtd_ent, desc_ent = _int(resumo.get("quantidadeChaves")), _txt(resumo.get("descricaoChaves"))
    if com is None:
        laudo["chaves"] = None
    else:
        # quantidade de cada lado = a escrita na descrição ("cinco simples"); sem número nela, o campo do app
        if qtd_ent:
            qtd_ent = L.quantidade_chaves(qtd_ent, desc_ent) or qtd_ent
        laudo["chaves"] = {"entrada": qtd_ent,
                           "saida": (L.quantidade_chaves(v.get("qtd_chaves"), v.get("desc_chaves")) or _int(v.get("qtd_chaves")))
                           if com else 0,
                           "descricao_entrada": desc_ent, "descricao": _txt(v.get("desc_chaves")),
                           "com_chaves": com, "motivo": _txt(v.get("motivo_sem_chaves")),
                           "onde": _txt(v.get("local_chaves")), "fotos": _fotos_das_chaves(e)}
    return laudo


def _reetiquetar(f, numero, nome):
    """Foto da origem mostrada no item da saída: legenda com o nº/nome do item da saída."""
    f.item, f.nome = numero, nome
    return f


# ---------------------------------------------------------------- fotos, PDF e hash

def fotos_do_laudo(conv):
    """Todos os objetos Foto do laudo (sem repetir), para baixar e preencher `imagem`."""
    vistos, saida = set(), []

    def add(fs):
        for f in fs or []:
            if hasattr(f, "imagem") and id(f) not in vistos:
                vistos.add(id(f))
                saida.append(f)
    laudo = conv["laudo"]
    for a in laudo.get("ambientes", []):
        add(a.get("fotos"))
        add(a.get("fotos_faxina"))
        for it in a.get("itens", []):
            add(it.get("fotos"))
            add(it.get("fotos_entrada"))
    for m in laudo.get("medidores") or []:
        add(m.get("fotos"))
    if isinstance(laudo.get("chaves"), dict):
        add(laudo["chaves"].get("fotos"))
    return saida


def posters_do_laudo(conv):
    """Vídeos do laudo (sem repetir) para baixar o poster frame em `imagem` (de .caminho_poster). OPCIONAL: poster
    que não existe ou não baixou fica None e o PDF mostra o quadro escuro — não é falha de foto."""
    vistos, saida = set(), []
    for a in conv["laudo"].get("ambientes", []):
        for v in [*(a.get("videos_lista") or []), *(x for it in a.get("itens", []) for x in it.get("videos_lista") or [])]:
            if id(v) not in vistos and getattr(v, "caminho_poster", ""):
                vistos.add(id(v))
                saida.append(v)
    return saida


def _esc(t):
    return escape(t) if isinstance(t, str) else t


# ---------------------------------------------------------------- nome do arquivo

_MINUSCULAS = {"de", "da", "do", "das", "dos", "e", "em", "na", "no", "nas", "nos", "a", "o"}


def _iniciais_maiusculas(t):
    """"RUA MARCONI,209, VILA INDEPENDENCIA" → "Rua Marconi,209, Vila Independencia" (só para texto todo em caixa alta)."""
    if not t or any(c.islower() for c in t):
        return t
    t = re.sub(r"(^|[\s.\-/(])(\w)", lambda m: m.group(1) + m.group(2).upper(), t.lower())
    return re.sub(r"(?<=\s)(De|Da|Do|Das|Dos|E|Em|Na|No|Nas|Nos|A|O)(?=\s)", lambda m: m.group(1).lower(), t)


def endereco_para_nome(endereco):
    """Endereço do imóvel limpo para o nome do arquivo: sem o código do imóvel da agenda ("00846 - "), sem trechos
    repetidos, vírgula com espaço e iniciais maiúsculas."""
    e = html.unescape(_txt(endereco))
    e = re.sub(r"^\s*\d{3,}\s*-\s*", "", e)
    partes, vistas = [], set()
    for p in re.split(r"\s*,\s*", e):
        p = re.sub(r"\s+", " ", p).strip(" -")
        k = _sem_acento(p).lower()
        if p and k not in vistas:
            vistas.add(k)
            partes.append(p)
    return _iniciais_maiusculas(", ".join(partes))


def nome_do_arquivo(laudo, sufixo=""):
    """Nome do PDF baixado, em toda vistoria (Tiago, 26/11/2026): "<Imobiliária>_<endereço completo>_<código>.pdf"
    (antes, 30/10/2026: "<Imobiliária> - <endereço> - Laudo <código>.pdf").
    Sem caracteres proibidos em nome de arquivo; endereço cortado se passar de ~180 caracteres."""
    # o mesmo nome do cartão do laudo: o de exibição da imobiliária (personalização) ou o cadastrado
    imob = PL.nome_imobiliaria(html.unescape(_txt((laudo.get("personalizacao") or {}).get("nome_exibicao")) or _txt(laudo.get("solicitante"))))
    end = endereco_para_nome(laudo.get("imovel"))
    fim = f"{html.unescape(_txt(laudo.get('codigo')))}{sufixo}".strip()
    limpa = lambda t: re.sub(r"\s+", " ", re.sub(r'[\\/:*?"<>|\r\n\t]+', " ", t)).strip(" .-")  # noqa: E731
    imob, end, fim = limpa(imob), limpa(end), limpa(fim)
    sobra = 180 - len(imob) - len(fim) - 6
    if len(end) > sobra:
        end = end[:max(sobra, 20)].rsplit(" ", 1)[0].rstrip(" ,-")
    return "_".join(x for x in (imob, end, fim) if x) + ".pdf"


def para_pdf(conv):
    """Cópia do dicionário pronta para o gerador: textos do app escapados para o Paragraph do reportlab
    (gerar_saida já escapa os campos dos itens/chaves/medidores; gerar_laudo não). Os objetos Foto são os mesmos."""
    laudo = dict(conv["laudo"])
    for k in ("imovel", "tipo_imovel", "vistoriador", "solicitante", "metragem", "garantia", "data_hora", "codigo"):
        laudo[k] = _esc(laudo.get(k))
    laudo["partes_cabecalho"] = [(r, _esc(v)) for r, v in laudo.get("partes_cabecalho") or []]
    laudo["info"] = [(_esc(r), _esc(t)) for r, t in laudo.get("info") or []]
    if conv["gerador"] == "saida":
        return laudo
    laudo["ambientes"] = [dict(a, itens=[dict(i, nome=_esc(i["nome"]), texto=_esc(i["texto"])) for i in a["itens"]],
                               nome=a["nome"])
                          for a in laudo["ambientes"]]
    laudo["reparos"] = [dict(r, **{k: _esc(r[k]) for k in ("ambiente", "item", "defeito", "reparo")})
                        for r in laudo.get("reparos") or []]
    laudo["medidores"] = [dict(m, numero=_esc(m.get("numero")), leitura=_esc(m.get("leitura")))
                          for m in laudo.get("medidores") or []]
    ch = laudo.get("chaves")
    if isinstance(ch, dict):
        laudo["chaves"] = dict(ch, descricao=_esc(ch.get("descricao")), motivo=_esc(ch.get("motivo")),
                               onde=_esc(ch.get("onde")),
                               no_ambiente=[dict(x, nome=_esc(x.get("nome")), texto=_esc(x.get("texto")))
                                            for x in ch.get("no_ambiente") or []])
    return laudo


def gerar_pdf(conv, saida, **kw):
    """Gera o PDF com o gerador certo. kw: colunas, cache, processos (0 em serverless), fotos_no_pdf,
    fotos_entrada (saída/revistoria; padrão True)."""
    laudo = para_pdf(conv)
    # sugestão de reparos opcional (01/12/2026): True põe a seção mesmo com a personalização desligada, False tira,
    # None segue a personalização da imobiliária
    rep = kw.pop("sugestao_reparos", None)
    if rep is not None:
        laudo = dict(laudo, personalizacao=dict(laudo.get("personalizacao") or {}, mostrar_sugestao_reparos=bool(rep)))
    if conv["gerador"] == "saida":
        from saida_pdf import gerar_saida
        kw.setdefault("fotos_entrada", True)
        return gerar_saida(laudo, saida, **kw)
    from laudo_pdf import gerar_laudo
    kw.pop("fotos_entrada", None)
    kw.pop("somente_reparo", None)
    return gerar_laudo(laudo, saida, **kw)


def L_contar_chaves(desc):
    """Quantas chaves a descrição diz (laudo_pdf.contar_chaves), para quem só importa o conversor."""
    import laudo_pdf as L
    return L.contar_chaves(desc)


def hash_versao(snapshot, correcoes=None, revisao=None, codigo_rv=None, extra=None):
    """Impressão digital do conteúdo do laudo: muda quando o snapshot, as correções vigentes, a revisão, o código
    ou o conversor mudam (e o PDF precisa ser refeito)."""
    cor = sorted([[_txt(c.get("id")), _txt(c.get("item_id")), _txt(c.get("situacao") or "aplicada"), _txt(c.get("em")),
                   _txt(c.get("texto_corrigido"))] for c in correcoes or []])
    rev = revisao or {}
    corpo = {
        "conversor": VERSAO_CONVERSOR,
        "snapshot": hashlib.sha256(json.dumps(snapshot, sort_keys=True, ensure_ascii=False, default=str)
                                   .encode()).hexdigest(),
        "correcoes": cor,
        "revisao": [_txt(rev.get("revisor_email")), _txt(rev.get("liberada_em")), _txt(rev.get("data_laudo"))],
        "codigo": _txt(codigo_rv),
        "extra": extra,
    }
    return hashlib.sha256(json.dumps(corpo, sort_keys=True, ensure_ascii=False, default=str).encode()).hexdigest()


# ---------------------------------------------------------------- versão web (JSON)

def _qr_svg(url):
    """QR code em SVG (mesma codificação do QrCodeWidget do PDF) para a página web — um único <path>, sem
    biblioteca de QR no navegador."""
    from reportlab.graphics.barcode.qr import QrCodeWidget
    w = QrCodeWidget(url)
    w.qr.make()
    borda = 4
    n = w.qr.getModuleCount()
    partes = []
    for r, linha in enumerate(w.qr.modules):
        c = 0
        while c < n:
            if linha[c]:
                ini = c
                while c < n and linha[c]:
                    c += 1
                partes.append(f"M{ini + borda} {r + borda}h{c - ini}v1h-{c - ini}z")
            else:
                c += 1
    lado = n + 2 * borda
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {lado} {lado}" shape-rendering="crispEdges">'
            f'<rect width="{lado}" height="{lado}" fill="#fff"/><path fill="#000" d="{"".join(partes)}"/></svg>')


def _hexcor(c):
    return "#" + c.hexval()[2:].upper()


def _foto_web(f, seq=None, iguais=0, rotulo=""):
    return {"id": getattr(f, "id", ""), "caminho": getattr(f, "caminho", ""), "item": f.item, "nome": f.nome,
            "data_hora": f.data_hora, "seq": seq, "iguais": iguais, "rotulo": rotulo}


def _video_web(v, rotulo="", numero=None):
    """Vídeo do item na versão web: mesmo formato da foto, com video=True (o visualizador toca), video_n = o nº do
    "VÍDEO n" do PDF e a duração ("0:42"). O link do PDF abre a página nele (?v=fotos&m=<início do id>)."""
    import laudo_pdf as L
    return dict(_foto_web(v, None, 0, rotulo), video=True, video_n=numero,
                duracao=L.duracao_video(getattr(v, "duracao_ms", None)))


def para_web(conv):
    """Mesmo conteúdo do PDF em JSON para a página web (textos-padrão já resolvidos, numeração das fotos igual à
    do PDF). Fotos com "caminho" no bucket `vistorias`; quem serve o JSON acrescenta "url"/"mini" assinadas."""
    import laudo_pdf as L
    laudo = conv["laudo"]
    tipo = conv["tipo"]
    gerador = conv["gerador"]
    cor = _hexcor(L._cor_tipo(laudo["tipo"]))
    pers = L.personalizacao_do(laudo)
    web = {"versao": 2, "layout": gerador, "tipo": tipo, "tipo_rotulo": laudo["tipo"], "cor": cor,
           "titulo": L.titulo_exibicao(laudo["titulo"], laudo["tipo"]), "codigo": laudo["codigo"], "revisao": laudo.get("revisao", ""),
           "link_externo": laudo.get("link_externo"), "link_contestacao": laudo.get("link_contestacao"),
           "rodape": L.RODAPE, "gerado_em": laudo.get("gerado_em"), "vistoria_id": laudo.get("vistoria_id"),
           "fecho": f"{laudo.get('cidade_emissao') or 'Sorocaba'}, "
                    f"{L._data_extenso(datetime.fromisoformat(laudo['gerado_em']) if laudo.get('gerado_em') else datetime.now())}."}
    web["marca"] = PL.resumo(pers)                  # o servidor acrescenta marca.logo_url (URL assinada)
    web["mostrar_reparos"] = pers["mostrar_sugestao_reparos"]
    web["qr"] = {k: _qr_svg(laudo[c]) for k, c in (("externo", "link_externo"), ("contestacao", "link_contestacao"))
                 if laudo.get(c)}
    # Galeria "Fotos e vídeos" da página externa: mesmo link com ?v=fotos (QR próprio para a imobiliária compartilhar)
    if laudo.get("link_externo"):
        le = laudo["link_externo"]
        web["link_fotos"] = le + ("&" if "?" in le else "?") + "v=fotos"
        web["qr"]["fotos"] = _qr_svg(web["link_fotos"])
    dias = L._dias_prazo(laudo.get("prazo_contestacao"))
    ass = laudo.get("assinaturas")
    if isinstance(ass, dict):   # folha ASSINATURAS do PDF (a web não tem páginas: a declaração sai sem o total)
        web["assinaturas"] = {"titulo": "ASSINATURAS", "subtitulo": ass.get("subtitulo") or "",
                              "declaracao": "",   # sem declaração nem rodapé (pedido do Tiago, 28/10/2026)
                              "grupos": ass["grupos"], "vazio": bool(ass.get("vazio")), "rodape": ""}
    if gerador == "saida":
        _web_saida(web, laudo, L, dias, pers)
    else:
        _web_laudo(web, laudo, L, dias, pers)
    return web


def _cab_web(dest):
    return {"rotulo_imovel": dest["rotulo_imovel"], "imovel": dest["imovel"], "codigo": dest["codigo"],
            "rotulo_codigo": dest.get("rotulo_codigo") or "Código do laudo",
            "imobiliaria": PL.nome_imobiliaria((dest.get("imobiliaria") or {}).get("nome") or ""),
            "linhas": [[[r, str(getattr(v, "texto", v) or "").replace("<br/>", "\n")] for r, v, _ in linha] for linha in dest["linhas"]],
            "prazo": dest["prazo"], "prazo_obs": dest["prazo_obs"], "numeros": [list(x) for x in dest["numeros"]],
            "faxinado": dest["faxinado"], "extras": [list(x) for x in dest["extras"]], "fora_local": dest["fora_local"]}


def _mini_web(fotos, seq, rotulo, alvo_min=0):
    """Fotos de medidor/chaves (grade pequena): [(foto|None, legenda)] com a numeração seguindo `seq`."""
    out = []
    alvo = max(alvo_min, len(fotos))
    for i in range(alvo):
        f = fotos[i] if i < len(fotos) else None
        leg = f"{rotulo} · {i + 1}/{alvo}"
        if f is None:
            out.append({"falta": True, "legenda": leg})
        else:
            seq += 1
            d = _foto_web(f, seq)
            d["legenda"] = leg
            out.append(d)
    return out, seq


def _textos_web(web, laudo, L, dias, pers, prazo_obs=""):
    """Considerações: editável da imobiliária (ou padrão) + legais fixos, em HTML (já escapado)."""
    txt = L.textos_do(laudo, pers, dias, prazo_obs)
    ini = laudo.get("consideracoes_iniciais")
    web["consideracoes_iniciais_html"] = ("<br/><br/>".join(txt["iniciais"] + txt["legal_iniciais"]) if ini is None
                                          else ini)
    web["consideracoes_finais_html"] = "<br/><br/>".join(txt["finais"])
    web["texto_legal_html"] = "<br/><br/>".join(txt["legal_finais"])
    # valores dos marcadores (sem o nome da imobiliária): a prévia do painel re-renderiza os textos com eles
    ctx = PL.contexto(pers, laudo.get("tipo"), dias, L.unescape(str(laudo.get("imovel") or "")),
                      L.unescape(str(laudo.get("codigo") or "")), prazo_obs)
    web["contexto"] = {k: v for k, v in ctx.items() if k != "imobiliaria"}
    return txt


def _web_laudo(web, laudo, L, dias, pers):
    ambientes = laudo["ambientes"]
    todas = [f for a in ambientes for f in a.get("fotos", [])]
    n_total = sum(1 + f.repetidas for f in todas)
    n_midias = laudo.get("total_midias") or n_total + sum(int(a.get("videos", 0)) for a in ambientes)
    n_itens = sum(len(a.get("itens", [])) for a in ambientes)
    dest = L._destaques(laudo, len(ambientes), n_itens, n_midias, pers)
    dias = dias or L._dias_prazo(dest["prazo"])
    web["cabecalho"] = _cab_web(dest)
    agrupadas = n_total - sum(len(L._agrupar(a.get("fotos", []))) for a in ambientes)
    web["n_midias"] = n_midias
    web["bloco_externo"] = {
        "titulo": f"VISUALIZAÇÃO EXTERNA DO LAUDO (TOTAL DE {L._num(n_midias)} FOTOS/VÍDEOS)",
        "texto": f"{L._num(n_total - agrupadas)} fotos neste laudo"
                 + (f" ({L._num(agrupadas)} repetidas agrupadas)." if agrupadas else ".")
                 + " Resolução cheia e vídeos: link ou QR code ao lado."}
    _textos_web(web, laudo, L, dias, pers)
    if laudo.get("texto_legal"):   # legado: texto legal explícito
        web["texto_legal_html"] = laudo["texto_legal"]
    cuidados = laudo.get("cuidados")
    web["cuidados"] = [] if L.eh_constatacao(laudo) else [list(x) for x in (L.CUIDADOS_PADRAO if cuidados is None else cuidados)]
    web["aviso_telas"] = (laudo.get("aviso_telas") or L.TELAS_PADRAO) if any(
        r.lower().startswith("tela") for r, _ in web["cuidados"]) else ""
    # Medidores: no começo (antes dos ambientes; a numeração das fotos começa por eles) ou no fim, conforme a
    # personalização da imobiliária (medidores_posicao; padrão "fim").
    def medidores_web(seq):
        meds = []
        for m in laudo.get("medidores") or []:
            d = {"tipo": m.get("tipo", ""), "nao_possui": L._nao_possui(m)}
            if not d["nao_possui"]:
                lig = m.get("ligado")
                masc = L._sem_acento(d["tipo"]).startswith("gas")
                d["situacao"] = ("NÃO INFORMADO" if lig is None else ("LIGADO" if masc else "LIGADA") if lig
                                 else ("DESLIGADO" if masc else "DESLIGADA"))
                d["ligado"] = lig
                d["numero"] = m.get("numero") or "NÃO INFORMADO"
                d["leitura"] = m.get("leitura") or "NÃO INFORMADA"
            meds.append(d)
        mini = []
        for m in laudo.get("medidores") or []:
            fs = [x for x in (m.get("fotos") or [])]
            if L._nao_possui(m) and not fs:
                continue
            cart, seq = _mini_web(fs, seq, str(m.get("tipo", "")).upper())  # sem foto, não entra nada
            mini += cart
        return meds, mini, seq

    med_inicio = pers.get("medidores_posicao") == "inicio"
    web["medidores_posicao"] = "inicio" if med_inicio else "fim"
    seq_ini = 0
    if med_inicio:
        web["medidores"], web["medidores_fotos"], seq_ini = medidores_web(0)
    seq, seq_por_id, amb_web = seq_ini, {}, []
    n_video = 0   # mesma numeração "VÍDEO n" do PDF (laudo_pdf._gerar_laudo)
    for a in ambientes:
        grupo = L._agrupar(a.get("fotos", []))
        seq_grupo, fotos = {}, []
        for f, iguais in grupo:
            seq += 1
            seq_por_id[id(f)] = seq
            if f.grupo:
                seq_grupo[f.grupo] = seq
            fotos.append(_foto_web(f, seq, iguais, laudo["tipo"].upper()))
        for f in a.get("fotos", []):
            if id(f) not in seq_por_id and f.grupo in seq_grupo:
                seq_por_id[id(f)] = seq_grupo[f.grupo]
        vids = []
        for v in a.get("videos_lista", []):
            n_video += 1
            vids.append(_video_web(v, laudo["tipo"].upper(), n_video))
        itens = a.get("itens", [])
        fotos = L.videos_no_fim(fotos, vids, itens, lambda x: x.get("item"))   # como no PDF: vídeos por último
        n_fotos_amb = sum(1 + f.repetidas for f in a.get("fotos", [])) + int(a.get("videos", 0))
        amb_web.append({"numero": a["numero"], "nome": a["nome"], "id": a.get("id"),
                        "resumo": L.resumo_ambiente(len(itens), n_fotos_amb),
                        "cor_titulo": _hexcor(L.cor_titulo_ambiente(laudo)),
                        "itens": [{"numero": str(i["numero"]), "nome": i["nome"], "texto": i.get("texto") or "—",
                                   "nivel": i.get("nivel") or (2 if str(i["numero"]).count(".") >= 2 else 1)}
                                  for i in itens],
                        "fotos": fotos})
    web["ambientes"] = amb_web
    reparos = laudo.get("reparos") or []

    def ref(f):
        if hasattr(f, "imagem"):
            f = seq_por_id.get(id(f))
        return f"#{int(f):04d}" if str(f).isdigit() else (str(f) if f else "")
    web["reparos"] = [{"numero": r.get("numero", ""), "ambiente": r.get("ambiente") or "—", "item": r.get("item") or "—",
                       "defeito": r.get("defeito") or "—", "reparo": r.get("reparo") or "—",
                       "fotos": [x for x in dict.fromkeys(ref(f) for f in (r.get("fotos") or [])) if x]}
                      for r in reparos]
    web["reparos_resumo"] = (f"{len(reparos)} {'reparo' if len(reparos) == 1 else 'reparos'}" if reparos
                             else "nenhum defeito")
    # Os dados vão sempre: a seção é opcional e quem está logado liga em "Opções". No link público, sem a opção da
    # imobiliária, quem tira os dados é painel/api/laudo_pdf.py (acao_web).
    # medidores e chaves (a numeração continua depois das fotos dos ambientes, ou dos medidores se vierem antes)
    if not med_inicio:
        web["medidores"], web["medidores_fotos"], seq = medidores_web(seq)
    ch = laudo.get("chaves")
    # mesmo texto do PDF (L.linha_chaves); aqui os campos ainda vêm crus: escapa antes
    ch_esc = (dict(ch, descricao=escape(ch.get("descricao") or ""), motivo=escape(ch.get("motivo") or ""),
                   onde=escape(ch.get("onde") or ""),
                   no_ambiente=[dict(x, texto=escape(str(x.get("texto") or ""))) for x in ch.get("no_ambiente") or []])
              if ch else ch)
    selo, cor, html_ch = L.linha_chaves(ch_esc)
    fotos = []
    if ch and ch.get("fotos"):   # as fotos das chaves aparecem sempre que existem (também as do ambiente "Chaves")
        fotos, seq = _mini_web(ch.get("fotos") or [], seq, "CHAVES")
    web["chaves"] = {"selo": selo, "cor": _hexcor(cor), "texto_html": html_ch, "fotos": fotos}
    web["glossario"] = [list(x) for x in (laudo.get("glossario") or L.GLOSSARIO)]
    if L.eh_constatacao(laudo):
        web["glossario_constatacao"] = [list(x) for x in L.GLOSSARIO_CONSTATACAO]


def _web_saida(web, laudo, L, dias, pers):
    import saida_pdf as S
    if laudo.get("contestacao_entrada"):
        web["contestacao_entrada"] = laudo["contestacao_entrada"]
    tipo = laudo["tipo"]
    revistoria = L._sem_acento(tipo).startswith("revi")
    rot_ant = laudo.get("rotulo_anterior") or ("Saída" if revistoria else "Entrada")
    ambientes = laudo["ambientes"]
    cont = S.contagem(laudo)
    entrada = laudo.get("entrada") or {}
    sits = [it.get("situacao") for a in ambientes for it in a.get("itens", [])]
    n_aprov, n_reprov = sits.count("aprovado"), sits.count("reprovado")
    medidores = laudo.get("medidores") or []
    ch = laudo.get("chaves")
    fotos_med = [list(m.get("fotos") or []) for m in medidores]
    fotos_chv = list((ch or {}).get("fotos") or []) if isinstance(ch, dict) else []
    todas = [f for a in ambientes for it in a.get("itens", []) for f in (it.get("fotos") or [])]
    todas += [f for a in ambientes for f in (a.get("fotos_faxina") or [])]
    n_midias = laudo.get("total_midias") or (sum(1 + f.repetidas for f in todas)
                                             + sum(len(fs) for fs in fotos_med) + len(fotos_chv))
    v = dict(laudo)
    if entrada.get("codigo") or entrada.get("data_hora"):
        ref = " · ".join(x for x in [entrada.get("codigo", ""), S.data_hora(entrada.get("data_hora"))[0]] if x)
        v["info"] = [(f"Vistoria de {rot_ant.lower()}", ref)] + list(v.get("info") or [])
    dest = L._destaques(v, len(ambientes), cont["itens"], n_midias, pers)
    if revistoria:
        dest["numeros"] = [("Ambientes", L._num(len(ambientes))), ("Aprovados", L._num(n_aprov)),
                           ("Reprovados", L._num(n_reprov)), ("Fotos/vídeos", L._num(n_midias))]
    else:
        dest["numeros"] = [("Ambientes", L._num(len(ambientes))), ("Apontamentos", L._num(cont["apontamentos"])),
                           ("Fotos/vídeos", L._num(n_midias))]   # duração: só interna (não vai ao laudo)
    web["cabecalho"] = _cab_web(dest)
    if S.sem_pendencias(laudo, cont, revistoria, n_reprov):
        web["liberada_chaves"] = {
            "titulo": "Vistoria liberada para entrega de chaves",
            "texto": S.texto_liberada(laudo, cont, revistoria, len(ambientes), n_aprov)}
    n_fotos_apont = 0
    web["rotulo_anterior"] = rot_ant
    _textos_web(web, laudo, L, dias, pers, laudo.get("prazo_obs") or "")
    web["consideracoes_iniciais_html"] = S.frase_atual(web.get("consideracoes_iniciais_html"))
    # Medidores (entrada × saída): no começo (antes dos ambientes) ou no fim, conforme a personalização da imobiliária.
    def medidores_web(seq):
        meds, mini = [], []
        for m, fs in zip(medidores, fotos_med):
            d = {"tipo": m.get("tipo", ""), "nao_possui": L._nao_possui(m)}
            if not d["nao_possui"]:
                lig = m.get("ligado")
                masc = L._sem_acento(d["tipo"]).startswith("gas")
                d["situacao"] = ("NÃO INFORMADO" if lig is None else ("LIGADO" if masc else "LIGADA") if lig
                                 else ("DESLIGADO" if masc else "DESLIGADA"))
                d["ligado"] = lig
                d["numero"] = m.get("numero") or "NÃO INFORMADO"
                d["leitura_entrada"] = m.get("leitura_entrada") or "NÃO INFORMADA"
                d["leitura_saida"] = m.get("leitura_saida") or m.get("leitura") or "NÃO INFORMADA"
                d["consumo"] = S.consumo(m) or "—"
            meds.append(d)
            if d["nao_possui"] and not fs:
                continue
            nome = str(m.get("tipo", "")).upper()
            alvo = len(fs)  # sem foto, não entra nada (Tiago, 17/11/2026)
            for i in range(alvo):
                f = fs[i] if i < len(fs) else None
                if f is None:
                    mini.append({"falta": True, "legenda": f"{nome} · {i + 1}/{alvo}"})
                else:
                    seq += 1
                    x = _foto_web(f, seq)
                    x["legenda"] = f"{nome} · SAÍDA {i + 1}/{alvo}"
                    mini.append(x)
        return meds, mini, seq

    med_inicio = pers.get("medidores_posicao") == "inicio"
    web["medidores_posicao"] = "inicio" if med_inicio else "fim"
    seq_ini = 0
    if med_inicio:
        web["medidores"], web["medidores_fotos"], seq_ini = medidores_web(0)
    seq, amb_web = seq_ini, []
    n_video = 0   # mesma numeração "VÍDEO n" do PDF (saida_pdf._gerar_saida)
    # Versão completa (Tiago, 01/12/2026): "ambientes_completos" traz todos os ambientes e itens na ordem da vistoria.
    # Apontamento = {"ref": k} (o k-ésimo de web["ambientes"] do mesmo ambiente); item sem pendência = quadro próprio
    # com "conforme": True. As fotos deles continuam a numeração depois dos apontamentos, medidores e chaves.
    todos_apont = [it for a in ambientes for it in S.apontamentos(a)]
    seq_c = sum(len(fs) for fs in fotos_med) + len(fotos_chv) + sum(
        len(L._agrupar(it.get("fotos") or [])) for it in todos_apont)
    n_video_c = sum(len(it.get("videos_lista") or []) for it in todos_apont)
    completos = []
    _n = lambda x: " ".join(L._sem_acento(str(x or "")).replace(".", " ").replace(",", " ").split())
    for amb in ambientes:
        lista = S.apontamentos(amb)
        if not revistoria:
            ref = {id(it): k for k, it in enumerate(lista)}
            # pendências (reparos e faxina) em cima, o que está bom embaixo (Tiago, 04/12/2026)
            itens_c, n_fc = [{"ref": k} for k in range(len(lista))], 0
            for it in amb.get("itens", []):
                if id(it) in ref:
                    continue
                fotos_c = []
                for f, n in L._agrupar(it.get("fotos") or []):
                    seq_c += 1
                    fotos_c.append(_foto_web(f, seq_c, n, tipo.upper()))
                for vd in it.get("videos_lista") or []:
                    n_video_c += 1
                    fotos_c.append(_video_web(vd, tipo.upper(), n_video_c))
                fotos_ce = [_foto_web(f, None, n, rot_ant.upper())
                            for f, n in L._agrupar(it.get("fotos_entrada") or [])]
                n_fc += len(fotos_c)
                ent_c = it.get("entrada_texto") or ""
                itens_c.append({"numero": str(it.get("numero", "")), "nome": it.get("nome") or "", "novo": False,
                                "faxina": False, "conforme": True,
                                "anterior": "" if _n(ent_c) == _n(it.get("descricao")) else ent_c,
                                # sem texto na saída: nada de "SAÍDA: —" (Tiago, 03/12/2026); fica o selo verde
                                "atual": it.get("descricao") or None,
                                # item sem marcação: "sem comparação com a entrada", nunca "conforme" (04/12/2026)
                                "selo": (S.SELO_NAO_CONFERIDO if S.nao_conferido(it) else S.SELO_CONFORME)[0].upper(),
                                "selo_cor": _hexcor((S.SELO_NAO_CONFERIDO if S.nao_conferido(it) else S.SELO_CONFORME)[1]),
                                "reparo": "",
                                "fotos": fotos_c, "fotos_anteriores": fotos_ce})
            n_it = len(amb.get("itens", []))
            n_ap_amb = sum(1 for it in lista if not it.get("faxina"))
            n_f_amb = n_fc + sum(len(L._agrupar(it.get("fotos") or [])) for it in lista)
            partes_c = [f"{n_it} {'item' if n_it == 1 else 'itens'}",
                        f"{n_ap_amb} {'alteração' if n_ap_amb == 1 else 'alterações'}" if n_ap_amb else "",
                        "faxina" if any(it.get("faxina") or S.eh_faxina_item(it) for it in lista) else "",
                        f"{L._num(n_f_amb)} fotos" if n_f_amb else ""]
            completos.append({"numero": amb["numero"], "nome": amb["nome"], "id": amb.get("id"),
                              "resumo": " · ".join(p for p in partes_c if p), "itens": itens_c,
                              "tem_apontamento": bool(lista),
                              "cor_titulo": _hexcor(S.cor_titulo_ambiente(lista, revistoria))})
        if not lista:
            continue
        itens_web, n_fotos = [], 0
        for it in lista:
            fotos = []
            for f, n in L._agrupar(it.get("fotos") or []):
                seq += 1
                fotos.append(_foto_web(f, seq, n, tipo.upper()))
            for v in it.get("videos_lista") or []:
                n_video += 1
                fotos.append(_video_web(v, tipo.upper(), n_video))
            fotos_ent = [_foto_web(f, None, n, rot_ant.upper()) for f, n in L._agrupar(it.get("fotos_entrada") or [])]
            n_fotos += len(fotos) + len(fotos_ent)
            n_fotos_apont += len(fotos)
            sit = it.get("situacao") or ""
            novo = sit == "novo"
            if it.get("faxina"):
                ent = it.get("entrada_texto") or ""
            else:
                ent = it.get("entrada_texto") or (f"item não constava na {rot_ant.lower()}." if novo
                                                  else f"sem descrição na {rot_ant.lower()}.")
            if sit in S.SELO_REVISTORIA:
                selo, cor_selo, padrao = S.SELO_REVISTORIA[sit]
                reparo = it.get("reparo") or padrao
                mostrar_atual = bool(it.get("descricao"))
            else:
                reparo = it.get("reparo") or it.get("descricao") or "Fazer reparo"
                selo, cor_selo = S.SELO_SAIDA.get(L._sem_acento(it.get("classificacao") or ""),
                                                  ("Reparo necessário", S.VERMELHO))
                if L._sem_acento(it.get("classificacao") or "") == "manutencao":
                    reparo = S.reparo_sem_prefixo(reparo) or "Avaliar e reparar"
                if it.get("faxina"):
                    selo, cor_selo = S.SELO_FAXINA
                elif S.eh_faxina_item(it):   # faxina marcada no item: "Realizar limpeza"
                    selo, cor_selo = S.SELO_FAXINA
                    reparo = S.texto_faxina_item(it)
                mostrar_atual = not it.get("faxina")
            itens_web.append({"numero": str(it.get("numero", "")), "nome": it.get("nome") or "", "novo": novo,
                              "faxina": bool(it.get("faxina")), "faxina_item": S.eh_faxina_item(it), "anterior": ent,
                              "atual": (it.get("descricao") or "—") if mostrar_atual else None,
                              "selo": selo.upper(), "selo_cor": _hexcor(cor_selo), "reparo": reparo,
                              "fotos": fotos, "fotos_anteriores": fotos_ent})
        n_alt = sum(1 for it in lista if not it.get("faxina"))
        if revistoria:
            nr = sum(1 for it in lista if it.get("situacao") == "reprovado")
            na = sum(1 for it in lista if it.get("situacao") == "aprovado")
            partes = [f"{nr} {'reprovado' if nr == 1 else 'reprovados'}" if nr else "",
                      f"{na} {'aprovado' if na == 1 else 'aprovados'}" if na else "",
                      f"{L._num(n_fotos)} fotos" if n_fotos else ""]
        else:
            partes = [f"{n_alt} {'alteração' if n_alt == 1 else 'alterações'}" if n_alt else "",
                      "faxina" if any(it.get("faxina") or S.eh_faxina_item(it) for it in lista) else "",
                      f"{L._num(n_fotos)} fotos" if n_fotos else ""]
        amb_web.append({"numero": amb["numero"], "nome": amb["nome"], "id": amb.get("id"),
                        "resumo": " · ".join(p for p in partes if p), "itens": itens_web,
                        "cor_titulo": _hexcor(S.cor_titulo_ambiente(lista, revistoria))})
    web["ambientes"] = amb_web
    if not revistoria:
        web["ambientes_completos"] = completos
        # quadro FAXINA do fim: ambientes inteiros e, item a item, as faxinas marcadas nos itens
        fx_amb, fx_it = S.faxinas_do_laudo(ambientes)
        grupos = {}
        for a, texto in fx_amb:
            grupos.setdefault(texto, []).append({"numero": str(a.get("numero", "")).zfill(2), "nome": a.get("nome") or ""})
        for a, it, texto in fx_it:
            grupos.setdefault("\0" + texto, []).append({"numero": str(it.get("numero", "")),
                                                        "nome": f"{it.get('nome') or ''} · {a.get('nome') or ''}"})
        web["faxinas"] = {"resumo": S.resumo_faxinas(len(fx_amb), len(fx_it)),
                          "grupos": [{"texto": t.lstrip("\0"), "linhas": ls} for t, ls in grupos.items()]}
    web["n_midias"] = n_midias
    web["bloco_externo"] = {
        "titulo": f"VISUALIZAÇÃO EXTERNA DO LAUDO (TOTAL DE {L._num(n_midias)} FOTOS/VÍDEOS)",
        "texto": f"{L._num(n_fotos_apont)} fotos dos apontamentos neste laudo. Todas as fotos, em resolução cheia, e "
                 "os vídeos: link ou QR code ao lado."}
    sem = [a["nome"] for a in ambientes if not S.apontamentos(a)]
    if revistoria:
        pend = len(sits) - n_aprov - n_reprov
        resto = f" {L._num(pend)} {'item não conferido' if pend == 1 else 'itens não conferidos'}." if pend else ""
        if n_reprov:
            web["conclusao"] = {"selo": "REVISTORIA REPROVADA", "cor": "#B42318", "texto_html":
                                f"<b>{L._num(n_reprov)} {'item reprovado' if n_reprov == 1 else 'itens reprovados'}</b> e "
                                f"{L._num(n_aprov)} {'aprovado' if n_aprov == 1 else 'aprovados'}: os reparos reprovados "
                                f"devem ser refeitos antes da liberação.{resto}"}
        else:
            todos = "O item foi aprovado" if n_aprov == 1 else f"Todos os {L._num(n_aprov)} itens foram aprovados"
            web["conclusao"] = {"selo": "REVISTORIA APROVADA", "cor": "#2F9E44",
                                "texto_html": f"<b>{todos}</b>: reparos pedidos na saída concluídos.{resto}"}
    else:
        if amb_web:
            frase = f"<b>{S.frase_conformes(cont['conformes']) or 'Todos os itens tiveram alteração.'}</b>"
            if sem:
                frase += f" Ambientes sem apontamentos: {escape(', '.join(sem))}."
        elif cont.get("nao_conferidos"):
            n = cont["nao_conferidos"]
            frase = (f"<b>{L._num(n)} {'item sem comparação' if n == 1 else 'itens sem comparação'} com a entrada</b>: "
                     "confira antes de entregar as chaves.")
        else:
            frase = "<b>Nenhuma alteração constatada:</b> " + (
                f"os {L._num(cont['itens'])} itens foram devolvidos conforme a entrada." if cont["itens"]
                else "imóvel devolvido conforme a entrada.")
        sem_comp = not amb_web and cont.get("nao_conferidos")
        so_pend = bool(amb_web) and not cont["conformes"]
        if so_pend:
            n = cont["apontamentos"]
            frase = f"<b>{L._num(n)} {'pendência' if n == 1 else 'pendências'}</b>: nenhum item foi devolvido conforme a entrada."
        web["conclusao"] = {"selo": "COM PENDÊNCIAS" if so_pend else "SEM COMPARAÇÃO COM A ENTRADA" if sem_comp
                            else "CONFORME A ENTRADA",
                            "cor": "#C92A2A" if so_pend else "#6B7280" if sem_comp else "#2F9E44", "texto_html": frase}
    # reparos por responsável (só saída; mesma lista do PDF: saida_pdf.reparos_por_responsavel)
    if not revistoria and pers["mostrar_sugestao_reparos"]:
        grupos = S.reparos_por_responsavel(ambientes)
        web["reparos_resp"] = [{"chave": k, "titulo": t, "artigos": a, "cor": c, "itens": grupos[k]}
                               for k, t, a, c in S.GRUPOS_REPAROS if grupos[k]]
        web["reparos_resp_nota"] = S.NOTA_REPAROS

    # medidores (entrada × saída) e chaves
    if not med_inicio:
        web["medidores"], web["medidores_fotos"], seq = medidores_web(seq)
    web["medidores_saida"] = True
    if ch is False:
        web["chaves"] = None
    else:
        selo = S.bloco_chaves(ch)    # LinhaSelo: reaproveita a regra (falta/igual/a mais) do PDF
        fotos = []
        for i, f in enumerate(fotos_chv):
            seq += 1
            x = _foto_web(f, seq)
            x["legenda"] = f"CHAVES · SAÍDA {i + 1}/{len(fotos_chv)}"
            fotos.append(x)
        web["chaves"] = {"selo": selo.selo, "cor": _hexcor(selo.cor), "texto_html": selo.p.text,
                         "fotos": fotos}
    fin = laudo.get("consideracoes_finais")
    if fin is not None:   # legado: texto final explícito substitui tudo
        web["consideracoes_finais_html"], web["texto_legal_html"] = fin, ""
