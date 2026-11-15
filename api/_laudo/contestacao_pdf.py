"""Laudo de Contestação (Tiago, 13/11/2026): o mesmo cabeçalho do laudo de vistoria, com "CONTESTAÇÃO DA VISTORIA
DE ENTRADA" no título, sem as considerações iniciais e finais. Traz como a contestação funciona e, para cada item
contestado, o que dizia o laudo, o que a pessoa contestou (com as fotos que juntou) e a resposta da Renova.

    gerar_contestacao(laudo, contestacoes, "saida.pdf")

`laudo`: o dicionário do laudo de entrada/constatação, o mesmo de laudo_pdf.gerar_laudo (só o cabeçalho é usado).
`contestacoes`: lista, na ordem de envio:
    {"nome": "Mariana Costa", "papel": "inquilino", "cpf_mascarado": "***.456.789-**",
     "enviada_em": "12/11/2026 16:08", "respondida_em": "13/11/2026 10:02",
     "apontamentos": [
        {"numero": "1.2", "ambiente": "Sala", "item": "Paredes",
         "texto_laudo": "texto do item no laudo hoje", "texto_antes": "texto antes da correção (ou vazio)",
         "texto_anterior": "saída/revistoria: o texto do mesmo item na vistoria anterior (ou vazio)",
         "texto": "o que a pessoa escreveu", "fotos": [bytes | caminho | PIL],
         "resposta_situacao": "corrigido" | "revistoria" | "mantido" | "manutencao", "resposta": "explicação ou vazio"}]}
Devolve {"paginas", "itens", "fotos_pdf", "personalizacao_versao"}.
"""
from xml.sax.saxutils import escape

from reportlab.lib.pagesizes import A4
from reportlab.lib.units import mm
from reportlab.platypus import BaseDocTemplate, CondPageBreak, Frame, KeepTogether, PageTemplate, Paragraph, Spacer
from reportlab import rl_config

import laudo_pdf as L

VERMELHO = L.colors.HexColor("#C92A2A")   # Não procede (Tiago 15/11/2026: verde / vermelho / azul)
PAPEL = {"inquilino": "locatário", "locador": "locador", "imobiliaria": "imobiliária", "outro": "outra parte"}
# resposta gravada -> (selo, cor, frase padrão quando a equipe não escreveu explicação)
RESPOSTA = {
    "corrigido": ("PROCEDE", L.VERDE, "A contestação procede."),
    "revistoria": ("PROCEDE", L.VERDE, "A contestação procede: o item será conferido novamente no imóvel."),
    "mantido": ("NÃO PROCEDE", VERMELHO, "A contestação não procede: o laudo da vistoria já descreve o item corretamente."),
    "manutencao": ("MANUTENÇÃO", L.AZUL, "O apontamento é de manutenção, de responsabilidade do locador."),
}


def titulo_contestacao(tipo):
    """"CONTESTAÇÃO DA VISTORIA DE ENTRADA" (saída, constatação) ou "CONTESTAÇÃO DA REVISTORIA"."""
    t = L.titulo_exibicao("", tipo or "Entrada")
    return f"CONTESTAÇÃO DA {t}"


def rotulos(tipo):
    """(rótulo do texto da vistoria anterior | "", rótulo do texto desta vistoria). Entrada: só "Na entrada".
    Saída: "Na entrada" e "Na saída". Revistoria: "Na saída" e "Na revistoria" (Tiago, 13/11/2026)."""
    t = L._sem_acento(str(tipo or "entrada")).lower()
    if t.startswith("said"):
        return "Na entrada", "Na saída"
    if t.startswith("revist"):
        return "Na saída", "Na revistoria"
    if t.startswith("constat"):
        return "", "Na constatação"
    return "", "Na entrada"


def como_funciona(dias, tipo):
    """Parágrafos (HTML do ReportLab) que explicam o processo, no lugar das considerações."""
    prazo = f"{dias} ({L._extenso(dias)}) dias corridos" if dias else "o prazo indicado no laudo"
    nome = L.titulo_exibicao("", tipo or "Entrada").lower()
    return [
        f"Este documento complementa o laudo de {nome} do imóvel acima. Ele reúne somente os itens que foram "
        "contestados e a resposta da Renova Vistorias a cada um; os demais itens continuam valendo como estão no laudo.",
        f"<b>Como a contestação é feita.</b> Depois de receber o laudo, a parte tem {prazo} para contestar, sempre pelo "
        "link ou QR code do próprio laudo. Em cada item contestado ela descreve o que discorda e junta fotos. "
        "A equipe da Renova confere o texto do laudo, as fotos da vistoria e as fotos enviadas, e responde item a item."
        + (" Em cada item, este documento mostra o que constava na vistoria anterior, o que consta nesta vistoria e o "
           "que foi contestado." if rotulos(tipo)[0] else ""),
        "<b>As respostas possíveis.</b> <b>Procede:</b> a contestação tem fundamento e fica registrada neste "
        "documento; quando necessário, o item é conferido de novo no imóvel. <b>Não procede:</b> o laudo da vistoria já "
        "descreve corretamente o estado do item. <b>Manutenção:</b> o que foi apontado é reparo ou manutenção de "
        "responsabilidade do locador.",
        "O laudo da vistoria não é alterado pela contestação: este documento registra o que foi contestado e a resposta "
        "de cada item. Ele complementa o laudo e deve ser guardado junto com ele.",
    ]


def _bloco_item(n, ap, cartoes, prontas, rot_anterior="", rot_atual="Na entrada"):
    """Um item contestado: título, o texto da vistoria anterior (saída e revistoria), o texto desta vistoria, a
    contestação (com fotos) e a resposta."""
    num = escape(str(ap.get("numero") or ""))
    onde = " › ".join(escape(str(x)) for x in (ap.get("ambiente"), ap.get("item")) if x) or "Item"
    titulo = (f'<font name="{L.MONO_B}" color="{L._hex(L.NUMERO)}" size="{L._f(11.5)}">{n}.</font>&nbsp;&nbsp;<b>{onde}</b>'
              + (f' <font color="{L._hex(L.CINZA_CLARO)}" size="{L._f(9)}">item {num} do laudo</font>' if num else ""))
    selo, cor, padrao = RESPOSTA.get(str(ap.get("resposta_situacao") or ""), ("SEM RESPOSTA", L.CINZA, ""))
    antes = str(ap.get("texto_antes") or "").strip()
    atual = str(ap.get("texto_laudo") or "").strip()
    corrigiu = bool(antes) and antes != atual
    cab = [Paragraph(titulo, L.estilo_item), Spacer(1, 1.2 * mm)]
    if rot_anterior:
        ant = escape(str(ap.get("texto_anterior") or "").strip())
        cab.append(Paragraph(f"<b>{rot_anterior}:</b> {ant or 'item sem registro na vistoria anterior.'}", L.estilo_item_txt))
    cab += [Paragraph(f"<b>{rot_atual}:</b> {escape(antes if corrigiu else atual) or '—'}", L.estilo_item_txt),
            Paragraph(f"<b>Contestação:</b> {escape(str(ap.get('texto') or '').strip()) or '—'}", L.estilo_item_txt)]
    corpo = []
    grade = L._grade_mini(cartoes, prontas)
    if grade:
        corpo += [Spacer(1, 1.5 * mm)] + grade
    resposta = escape(str(ap.get("resposta") or "").strip()) or padrao
    corpo += [Spacer(1, 2 * mm), L.LinhaSelo(selo, cor, f"<b>Resposta da Renova:</b> {resposta}", larg_selo=31 * mm)]
    if corrigiu:
        corpo += [Spacer(1, 1.5 * mm), Paragraph(f"<b>Texto corrigido do item no laudo:</b> {escape(atual)}", L.estilo_item_txt)]
    corpo.append(Spacer(1, 5 * mm))
    # título + textos + primeira linha de fotos juntos; o resto corre livre
    return [CondPageBreak(48 * mm), KeepTogether(cab + corpo[:2])] + corpo[2:]


def gerar_contestacao(laudo, contestacoes, saida, personalizacao=None, cache=None, processos=None):
    pers = L.personalizacao_do(laudo, personalizacao)
    with L.usar_tema(pers):
        estat = _gerar(laudo, contestacoes, saida, pers, cache, processos)
    estat["personalizacao_versao"] = pers["versao"]
    return estat


def _gerar(laudo, contestacoes, saida, pers, cache, processos):
    tipo = laudo.get("tipo", "Entrada")
    titulo = titulo_contestacao(tipo)
    laudo = dict(laudo, titulo=titulo)          # a faixa do topo das páginas usa o título
    aps = [ap for c in contestacoes for ap in c.get("apontamentos", [])]
    fotos = {id(ap): [L._como_foto(x, "Contestação") for x in (ap.get("fotos") or [])] for ap in aps}
    todas = [f for fs in fotos.values() for f in fs]
    chaves, prontas = L.preparar_fotos(todas, lado=L.LADO_MAX_PX // 2, cache=cache, processos=processos)
    ambientes = {str(ap.get("ambiente") or "") for ap in aps}
    destaques = L._destaques(laudo, len(ambientes), len(aps), len(todas), pers)
    dias = L._dias_prazo(laudo.get("prazo_contestacao")) or L._dias_prazo(destaques["prazo"])

    estat = {"fotos_pdf": len(todas), "fotos_total": len(todas), "videos_pdf": 0, "itens": len(aps)}
    primeira, demais = L._topo(laudo)
    doc = BaseDocTemplate(saida, pagesize=A4, leftMargin=L.MARGEM, rightMargin=L.MARGEM,
                          title=f"{titulo.capitalize()} {laudo.get('codigo', '')}", author="Renova Vistorias",
                          subject=f"contestacao · personalizacao v{pers['versao']}")
    f1 = Frame(L.MARGEM, L.BASE, L.LARGURA_UTIL, A4[1] - L.TOPO_P1 - L.BASE, id="p1", leftPadding=0, rightPadding=0,
               topPadding=0, bottomPadding=0)
    f2 = Frame(L.MARGEM, L.BASE, L.LARGURA_UTIL, A4[1] - L.TOPO - L.BASE, id="pn", leftPadding=0, rightPadding=0,
               topPadding=0, bottomPadding=0)
    doc.addPageTemplates([PageTemplate(id="primeira", frames=[f1], onPage=primeira, autoNextPageTemplate="demais"),
                          PageTemplate(id="demais", frames=[f2], onPage=demais)])

    story = [L.TituloLaudo(titulo, tipo, centralizado=True), L.CartaoDestaque(destaques), Spacer(1, 4 * mm),
             L.TituloSecao("Como funciona a contestação"), Spacer(1, 1.5 * mm)]
    story += [Paragraph(h, L.estilo_corrido) for h in como_funciona(dias, tipo)]
    # o título não fica sozinho no pé da página: precisa caber a barra da 1ª contestação e o começo do 1º item
    story += [Spacer(1, 5 * mm), CondPageBreak(95 * mm), L.TituloSecao("Itens contestados", filete=False), Spacer(1, 3 * mm)]

    n = seq = 0
    rot_anterior, rot_atual = rotulos(tipo)
    cor_tipo = L._cor_tipo(tipo)
    for i, c in enumerate(contestacoes, 1):
        itens = c.get("apontamentos", [])
        quem = " · ".join(x for x in [escape(str(c.get("nome") or "").strip()), PAPEL.get(str(c.get("papel") or ""), ""),
                                      f"CPF {escape(str(c['cpf_mascarado']))}" if c.get("cpf_mascarado") else ""] if x)
        resumo = f"{len(itens)} {'item' if len(itens) == 1 else 'itens'}"
        barra = [L.BarraAmbiente(i, f"Contestação de {str(c.get('nome') or 'parte não identificada').strip()}", resumo, cor=cor_tipo),
                 Spacer(1, 2 * mm)]
        datas = " · ".join(x for x in [f"Enviada em {escape(str(c['enviada_em']))}" if c.get("enviada_em") else "",
                                       f"respondida em {escape(str(c['respondida_em']))}" if c.get("respondida_em") else ""] if x)
        if quem or datas:
            barra += [Paragraph(" · ".join(x for x in [quem, datas] if x), L.estilo_texto), Spacer(1, 3 * mm)]
        story += [CondPageBreak(L.BarraAmbiente.ALTURA + 55 * mm)] + barra
        for ap in itens:
            n += 1
            cartoes = []
            for k, f in enumerate(fotos[id(ap)], 1):
                seq += 1
                cartoes.append((f, seq, chaves[id(f)], f"ENVIADA · {k}/{len(fotos[id(ap)])}"))
            story += _bloco_item(n, ap, cartoes, prontas, rot_anterior, rot_atual)
        story.append(Spacer(1, 3 * mm))

    agora = L._agora_sp()
    story += [Spacer(1, 4 * mm),
              Paragraph(f"{laudo.get('cidade_emissao') or 'Sorocaba'}, {L._data_extenso(agora)}.", L.estilo_fecho)]

    a85 = rl_config.useA85
    rl_config.useA85 = 0
    try:
        doc.build(story, canvasmaker=L._canvas_numerado(laudo.get("codigo", ""), estat, rotulo="Contestação",
                                                        gerado_em=agora.strftime("%d/%m/%Y %H:%M")))
    finally:
        rl_config.useA85 = a85
    return estat
