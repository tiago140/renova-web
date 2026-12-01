"""Personalização (white-label) do laudo por imobiliária — regras em docs/WHITE_LABEL.md.

Módulo puro (sem rede, sem reportlab): padrões, validação, contraste WCAG, mescla com o padrão Renova e os
textos das considerações com placeholders. Usado por laudo_pdf.py / saida_pdf.py (PDF), snapshot_para_laudo.py
(JSON da versão web) e painel/api/laudo_pdf.py (lê rv_personalizacao). As MESMAS regras estão no banco
(rv_salvar_personalizacao, backend/supabase/sql/painel_rv.sql seção 14) e no painel
(painel/src/dados/personalizacao.ts) — tools/test_personalizacao_laudo.py confere que os textos-padrão batem.

    pers = mesclar(linha_rv_personalizacao_ou_None, imob_nome="Imobiliária Exemplo")
    erros = validar(dados)                              # [] = ok (mesmas mensagens do servidor)
    t = textos(pers, "entrada", contexto(pers, "entrada", prazo_dias=10, endereco="...", codigo="RV-..."))
    # -> {"iniciais": [html], "legal_iniciais": [html], "finais": [html], "legal_finais": [html]}

Formato do texto editável: texto simples; **negrito**; linha em branco = novo parágrafo; quebra simples = <br/>.
Placeholders: {imobiliaria} {prazo_contestacao} {tipo} {endereco} {codigo}. O texto é escapado (sem HTML).
"""
import re
from xml.sax.saxutils import escape

TIPOS = ("entrada", "saida", "constatacao", "revistoria")
ROTULO_TIPO = {"entrada": "entrada", "saida": "saída", "constatacao": "constatação", "revistoria": "revistoria"}

# cores fixas por tipo (NÃO personalizáveis): título, selo, filete do cartão, nº do ambiente, legenda das fotos
CORES_TIPO = {"entrada": "#137A45", "saida": "#B42318", "constatacao": "#255EC9", "revistoria": "#F26B1D"}

COR_PRIMARIA_PADRAO = "#212226"   # faixa do topo, barras dos ambientes
COR_DESTAQUE_PADRAO = "#255EC9"   # filetes, links, títulos de seção, prazo, nº dos itens
CONTRASTE_MINIMO = 4.5            # WCAG AA (texto normal) contra branco

LIMITES = {"nome_exibicao": 60, "texto": 2000, "rodape": 140}
LOGO_MAX_BYTES = 1024 * 1024
LOGO_LADO_MAX = 600               # o painel reduz para no máximo 600 px (PNG)
LOGO_LADO_MIN = 120               # menor lado mínimo recomendado

PLACEHOLDERS = {
    "imobiliaria": "nome de exibição da imobiliária",
    "prazo_contestacao": "prazo de contestação por extenso, ex. 10 (dez) dias",
    "tipo": "tipo da vistoria: entrada, saída, constatação ou revistoria",
    "endereco": "endereço do imóvel vistoriado",
    "codigo": "código do laudo, ex. RV-00123-261020",
}

# ---------------------------------------------------------------- textos-padrão (= laudo Renova de hoje)

INICIAIS_PADRAO = {
    "entrada": (
        "O locatário é responsável por testar todas as tomadas do imóvel antes de ligar qualquer aparelho elétrico, "
        "eximindo o locador e a administradora de qualquer responsabilidade por danos causados pelo uso indevido da "
        "eletricidade. Também cabe ao locatário trocar os segredos das fechaduras principais, para maior segurança, "
        "eximindo o locador e a administradora de qualquer responsabilidade."),
    "constatacao": (   # constatação tem texto próprio, sem os termos da entrada (Tiago, 28/11/2026)
        "A vistoria de constatação verifica e documenta as condições atuais do imóvel durante a locação, registrando manutenções, benfeitorias, reformas, renovação de contrato e quaisquer alterações realizadas. Este laudo serve de referência para conferências futuras e eventuais negociações entre as partes."),
    "saida": (
        "Este laudo registra as condições do imóvel na devolução, comparadas item a item com a vistoria de entrada. "
        "Constam apenas os itens com alteração e as faxinas necessárias; os demais foram devolvidos conforme a "
        "entrada. Os reparos devem usar materiais de boa qualidade, mantendo as cores e os acabamentos do início da "
        "locação. Devem ser devolvidas as mesmas chaves recebidas na entrada, inclusive as cópias. A rescisão do "
        "contrato e a entrega das chaves só ocorrem após a conclusão dos reparos descritos neste laudo, se houver."),
    "revistoria": (
        "Esta revistoria confere, item a item, os reparos pedidos na vistoria de saída. Cada item recebe "
        "**APROVADO** (reparo concluído conforme o pedido, com materiais de boa qualidade e as mesmas cores e "
        "acabamentos do início da locação) ou **REPROVADO** (reparo não feito ou fora do padrão, com o que ainda "
        "falta). Os apontamentos da saída só são liberados quando todos os itens estiverem aprovados."),
}
FINAIS_PADRAO = {t: "" for t in TIPOS}

# parágrafos LEGAIS fixos: sempre acrescentados depois do texto editável; não podem ser removidos nem editados
LEGAL_INICIAIS = {
    "entrada": (
        "O locatário terá **{prazo_contestacao} corridos**, a contar da posse do imóvel, para contestar este laudo; "
        "somente será aceita a contestação feita pelo link disponibilizado neste documento. Não havendo "
        "manifestação do locatário nesse prazo, fica caracterizada sua concordância com os itens descritos neste "
        "relatório, sem possibilidade de contestação na rescisão do contrato."),
    "saida": "",
    "revistoria": "",
}
LEGAL_INICIAIS["constatacao"] = ""   # constatação não tem contestação (Tiago, 28/11/2026)
_LEI = ("Este laudo foi elaborado nos termos da Lei nº 8.245/91 (Lei do Inquilinato), art. 22, inciso V, e art. 23, "
        "inciso III. Tem caráter estético e de acabamento: registra o estado aparente do imóvel no momento da "
        "vistoria, sem avaliar estrutura, fundações, instalações embutidas ou vícios ocultos.")
_FINAIS_SAIDA = (
    "Em caso de desacordo com os itens apontados, locador e locatário terão **{prazo_contestacao} {prazo_obs}**, "
    "para se manifestar, somente pelo link de contestação deste documento. O laudo demonstra o estado e o "
    "funcionamento geral do imóvel no momento da vistoria, nos termos da Lei nº 8.245/91 (Lei do Inquilinato), "
    "art. 22, inciso V, e art. 23, inciso III; tem caráter estético e de acabamento, sem avaliar estrutura, "
    "fundações, instalações embutidas ou vícios ocultos.")
_LIBERACAO = (
    "Os apontamentos só serão liberados após revistoria feita por um vistoriador da Renova, que confirma os reparos "
    "em relação à vistoria de entrada; a Renova não se responsabiliza por liberação feita sem essa análise.")
LEGAL_FINAIS = {"entrada": _LEI, "constatacao": _LEI,
                "saida": _FINAIS_SAIDA + "\n\n" + _LIBERACAO, "revistoria": _FINAIS_SAIDA}

EXTENSO = ["zero", "um", "dois", "três", "quatro", "cinco", "seis", "sete", "oito", "nove", "dez", "onze", "doze",
           "treze", "quatorze", "quinze", "dezesseis", "dezessete", "dezoito", "dezenove", "vinte"]


# ---------------------------------------------------------------- cores

_HEX = re.compile(r"^#[0-9A-Fa-f]{6}$")


def cor_valida(cor):
    return isinstance(cor, str) and bool(_HEX.match(cor.strip()))


def _rgb(cor):
    c = cor.strip().lstrip("#")
    return tuple(int(c[i:i + 2], 16) for i in (0, 2, 4))


def luminancia(cor):
    """Luminância relativa WCAG 2.x."""
    def canal(v):
        v /= 255
        return v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4
    r, g, b = (canal(x) for x in _rgb(cor))
    return 0.2126 * r + 0.7152 * g + 0.0722 * b


def contraste(c1, c2="#FFFFFF"):
    """Razão de contraste WCAG (1 a 21)."""
    a, b = sorted((luminancia(c1), luminancia(c2)), reverse=True)
    return (a + 0.05) / (b + 0.05)


def ajustar_cor(cor, fundo="#FFFFFF", minimo=CONTRASTE_MINIMO):
    """Escurece a cor (mantendo o matiz) até ter `minimo` de contraste com o fundo branco. Já legível: igual."""
    if not cor_valida(cor):
        return None
    cor = cor.strip().upper()
    if contraste(cor, fundo) >= minimo:
        return cor
    r, g, b = _rgb(cor)
    for passo in range(1, 101):
        f = 1 - passo / 100
        nova = "#{:02X}{:02X}{:02X}".format(round(r * f), round(g * f), round(b * f))
        if contraste(nova, fundo) >= minimo:
            return nova
    return "#000000"


# ---------------------------------------------------------------- validação (= rv_salvar_personalizacao)

_PH = re.compile(r"\{([^{}]*)\}")


def placeholders_invalidos(texto):
    return sorted({m.group(1) for m in _PH.finditer(texto or "") if m.group(1) not in PLACEHOLDERS})


def validar(d):
    """Erros (em português, para a tela) de um pedido de gravação. [] = pode gravar."""
    erros = []
    d = d or {}
    nome = d.get("nome_exibicao")
    if nome is not None and len(str(nome).strip()) > LIMITES["nome_exibicao"]:
        erros.append(f"Nome de exibição: no máximo {LIMITES['nome_exibicao']} caracteres.")
    for campo, rot in (("cor_primaria", "Cor principal"), ("cor_destaque", "Cor de destaque")):
        cor = d.get(campo)
        if cor in (None, ""):
            continue
        if not cor_valida(cor):
            erros.append(f"{rot}: use o formato #RRGGBB.")
        elif contraste(cor) < CONTRASTE_MINIMO:
            erros.append(f"{rot}: contraste {contraste(cor):.1f}:1 com o branco é baixo (mínimo "
                         f"{CONTRASTE_MINIMO}:1). Sugestão: {ajustar_cor(cor)}.")
    for campo, rot in (("consideracoes_iniciais", "Considerações iniciais"),
                       ("consideracoes_finais", "Considerações finais")):
        v = d.get(campo)
        if v is None:
            continue
        if not isinstance(v, dict):
            erros.append(f"{rot}: formato inválido.")
            continue
        for tipo, texto in v.items():
            if tipo not in TIPOS:
                erros.append(f"{rot}: tipo de vistoria desconhecido ({tipo}).")
                continue
            if texto is None:
                continue
            if not isinstance(texto, str):
                erros.append(f"{rot} ({ROTULO_TIPO[tipo]}): formato inválido.")
                continue
            if len(texto) > LIMITES["texto"]:
                erros.append(f"{rot} ({ROTULO_TIPO[tipo]}): no máximo {LIMITES['texto']} caracteres.")
            ruins = placeholders_invalidos(texto)
            if ruins:
                erros.append(f"{rot} ({ROTULO_TIPO[tipo]}): marcador desconhecido "
                             + ", ".join("{" + x + "}" for x in ruins) + ".")
    rod = d.get("rodape")
    if rod is not None and len(str(rod).strip()) > LIMITES["rodape"]:
        erros.append(f"Rodapé: no máximo {LIMITES['rodape']} caracteres.")
    if d.get("mostrar_sugestao_reparos") not in (None, True, False):
        erros.append("Mostrar sugestão de reparos: use sim ou não.")
    for campo, rot in (("assinatura_vistoriador", "Assinatura do vistoriador"), ("assinatura_renova", "Assinatura da Renova")):
        if d.get(campo) not in (None, True, False):
            erros.append(f"{rot}: use sim ou não.")
    if d.get("medidores_posicao") not in (None, "inicio", "fim"):
        erros.append("Medidores: escolha no início ou no fim do laudo.")
    return erros


# ---------------------------------------------------------------- mescla com o padrão

def padrao(imob_nome=""):
    """Personalização-padrão (versão 0): o laudo Renova de hoje. Desde 30/11/2026 (Tiago) a sugestão de reparos, a
    assinatura do vistoriador e a da Renova ficam FORA do automático. A sugestão de reparos é OPCIONAL (01/12/2026):
    a imobiliária pede se quiser, marcando em "Opções" na hora de imprimir ou deixando ligada na personalização."""
    return {"versao": 0, "personalizada": False, "imob_id": None, "nome_exibicao": imob_nome or "",
            "logo_path": None, "logo": None, "cor_primaria": COR_PRIMARIA_PADRAO, "cor_destaque": COR_DESTAQUE_PADRAO,
            "consideracoes_iniciais": dict(INICIAIS_PADRAO), "consideracoes_finais": dict(FINAIS_PADRAO),
            "mostrar_sugestao_reparos": False, "assinatura_vistoriador": False, "assinatura_renova": False,
            "medidores_posicao": "fim", "rodape": ""}


def mesclar(dados=None, imob_nome=""):
    """Linha de rv_personalizacao (ou o JSON de rv_personalizacao(), ou um dict de exemplo) + padrão -> dict
    completo e SEGURO para os geradores: cor ilegível é escurecida (ajustar_cor), texto longo é cortado,
    marcador desconhecido fica como texto. `logo` (bytes/caminho/PIL) passa direto para o PDF."""
    p = padrao(imob_nome)
    d = dados or {}
    if not isinstance(d, dict):
        return p
    p["versao"] = int(d.get("versao") or 0)
    p["personalizada"] = bool(d.get("personalizada", p["versao"] > 0))
    p["imob_id"] = d.get("imob_id")
    nome = str(d.get("nome_exibicao") or "").strip()
    if nome:
        p["nome_exibicao"] = nome[:LIMITES["nome_exibicao"]]
    p["logo_path"] = d.get("logo_path") or None
    p["logo"] = d.get("logo")
    for campo in ("cor_primaria", "cor_destaque"):
        cor = d.get(campo)
        if cor_valida(cor):
            p[campo] = ajustar_cor(cor)
    for campo in ("consideracoes_iniciais", "consideracoes_finais"):
        v = d.get(campo)
        if isinstance(v, dict):
            for tipo in TIPOS:
                if isinstance(v.get(tipo), str):
                    p[campo][tipo] = v[tipo][:LIMITES["texto"]]
    for campo in ("mostrar_sugestao_reparos", "assinatura_vistoriador", "assinatura_renova"):
        if d.get(campo) is True:
            p[campo] = True
    if d.get("mostrar_sugestao_reparos") is False:   # a imobiliária tirou a seção
        p["mostrar_sugestao_reparos"] = False
    if d.get("medidores_posicao") == "inicio":   # padrão "fim" (como era); valor desconhecido vira o padrão
        p["medidores_posicao"] = "inicio"
    p["rodape"] = str(d.get("rodape") or "").strip()[:LIMITES["rodape"]]
    return p


_PARTICULAS = {"de", "da", "do", "das", "dos", "e", "em", "na", "no", "nas", "nos", "a", "o", "com", "para", "por"}
_SIGLAS = {"sa", "s/a", "s.a.", "me", "epp", "eireli", "ii", "iii", "iv"}


def nome_imobiliaria(nome):
    """Nome da imobiliária no laudo (Tiago, 15/11/2026): primeira letra maiúscula e o resto minúsculo, para todas —
    "MIGUEL IMÓVEIS" → "Miguel Imóveis". Partículas em minúsculas ("de", "e"); siglas (sem vogal, até 3 letras, ou
    S/A, ME, EPP) continuam em maiúsculas. Nome que já veio com maiúsculas e minúsculas fica como foi escrito."""
    t = " ".join(str(nome or "").split())
    if not t or t != t.upper():
        return t
    saida = []
    for k, p in enumerate(t.split(" ")):
        m = p.lower()
        letras = "".join(ch for ch in m if ch.isalpha())
        if m in _SIGLAS or (0 < len(letras) <= 3 and not any(ch in "aeiouáéíóúâêôãõ" for ch in letras)):
            saida.append(p)
        elif k and m in _PARTICULAS:
            saida.append(m)
        else:   # cada parte separada por hífen, barra ou "&" ganha a sua maiúscula
            saida.append("".join(x[:1].upper() + x[1:] for x in __import__("re").split(r"([-/&.])", m)))
    return " ".join(saida)


def tem_marca(pers):
    """Cabeçalho com a marca da imobiliária NO LUGAR do banner Renova. Desligado (Tiago, 15/11/2026): o cabeçalho
    Renova fica sempre em destaque; o logo da imobiliária entra pequeno, ao lado do nome dela, no cartão do laudo."""
    return False


# ---------------------------------------------------------------- textos

def chave_tipo(tipo):
    import unicodedata
    t = unicodedata.normalize("NFKD", str(tipo or "")).encode("ascii", "ignore").decode().strip().lower()
    for k in TIPOS:
        if t.startswith(k[:4]):
            return k
    return "entrada"


def prazo_extenso(dias):
    if not dias:
        return "—"
    ext = EXTENSO[dias] if 0 <= dias < len(EXTENSO) else str(dias)
    return f"{dias} ({ext}) {'dia' if dias == 1 else 'dias'}"


def contexto(pers, tipo, prazo_dias=None, endereco="", codigo="", prazo_obs=""):
    t = chave_tipo(tipo)
    return {"imobiliaria": (pers or {}).get("nome_exibicao") or "a administradora",
            "prazo_contestacao": prazo_extenso(prazo_dias), "tipo": ROTULO_TIPO[t],
            "endereco": endereco or "", "codigo": codigo or "", "prazo_obs": prazo_obs or ""}


def renderizar(texto, ctx):
    """Texto simples -> [parágrafos HTML do reportlab/web]: escapa, **negrito**, placeholders (valores escapados),
    linha em branco = parágrafo, quebra simples = <br/>."""
    if not texto or not texto.strip():
        return []
    saida = []
    for bloco in re.split(r"\n\s*\n", texto.replace("\r\n", "\n").strip()):
        h = escape(bloco.strip())
        h = re.sub(r"\*\*(.+?)\*\*", r"<b>\1</b>", h, flags=re.S)
        h = _PH.sub(lambda m: escape(str(ctx[m.group(1)])) if m.group(1) in ctx else m.group(0), h)
        saida.append(h.replace("\n", "<br/>"))
    return saida


def textos(pers, tipo, ctx):
    """Parágrafos (HTML) das considerações do tipo: editáveis + legais fixos (sempre presentes)."""
    t = chave_tipo(tipo)
    p = pers or padrao()
    return {"iniciais": renderizar(p["consideracoes_iniciais"].get(t, INICIAIS_PADRAO[t]), ctx),
            "legal_iniciais": renderizar(LEGAL_INICIAIS[t], ctx),
            "finais": renderizar(p["consideracoes_finais"].get(t, FINAIS_PADRAO[t]), ctx),
            "legal_finais": renderizar(LEGAL_FINAIS[t], ctx)}


def resumo(pers):
    """O que vai para o JSON da página web e para o hash do laudo (sem o binário do logo)."""
    p = pers or padrao()
    return {"versao": p["versao"], "personalizada": p["personalizada"], "nome_exibicao": p["nome_exibicao"],
            "cor_primaria": p["cor_primaria"], "cor_destaque": p["cor_destaque"], "rodape": p["rodape"],
            "mostrar_sugestao_reparos": p["mostrar_sugestao_reparos"], "medidores_posicao": p["medidores_posicao"],
            "assinatura_vistoriador": bool(p.get("assinatura_vistoriador")), "assinatura_renova": bool(p.get("assinatura_renova")),
            "logo_path": p.get("logo_path"),
            "logo_url": p.get("logo_url")}
