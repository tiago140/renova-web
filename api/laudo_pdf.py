"""Laudo FINAL em PDF (e o JSON da versão web) — Vercel Python Serverless Function: POST /api/laudo_pdf.

Pedidos (JSON):
  {"vistoria_id": "<uuid>"}                         -> PDF (gera ou reaproveita) -> {"url", "versao", ...}
  {"vistoria_id": "<uuid>", "acao": "web"}          -> {"laudo": <JSON da página web>, "pdf": {...}|null}
  {"token": "<token de rv_links tipo 'fotos'>", "acao": "web"|"pdf"}   -> o mesmo, sem login (página /l/:token)

Com vistoria_id: cabeçalho `Authorization: Bearer <JWT do Supabase de quem está logado>`.

SEM a service role do Supabase: tudo que precisa do banco/Storage passa pela Edge Function `painel-laudo-dados`
(backend/supabase/functions/painel-laudo-dados), chamada com o segredo compartilhado `x-laudo-segredo` (env
LAUDO_SEGREDO) e o JWT de quem pediu (`x-usuario-jwt`) ou o token do link. A Edge Function confere o usuário
(gestor, ou imobiliária dona da vistoria; sempre com a revisão 'liberada' ou posterior — o ADM master, em qualquer
situação) e devolve:
  dados       -> snapshot, correções, revisão, código RV, imobiliária, origem (entrada da saída / saída da revistoria),
                 personalização mesclada (+ versão), tokens dos links ativos (QR), último rv_laudos_pdf (com URL
                 assinada) e URLs assinadas das fotos confirmadas e do logo (pdf: 10 min; web: 1 h, com miniaturas)
  upload_url  -> RESERVA a versão no banco e devolve a URL assinada de upload de `laudos/{vistoria_id}/v{n}.pdf`
                 (sem sobrescrever; a versão que vale é a da resposta)
  registrar   -> rpc rv_registrar_laudo_pdf_v2 (service; só a versão reservada) + URL assinada (1 h)
  baixar      -> URL assinada (1 h) do último PDF

Fluxo do PDF: calcula o hash do conteúdo (snapshot + correções + revisão + código + links + personalização); se o
último PDF tem o mesmo hash, devolve a URL dele sem gerar de novo. Senão baixa as fotos pelas URLs assinadas (em
paralelo, já reduzidas — memória baixa), gera com tools/snapshot_para_laudo.py (+ laudo_pdf/saida_pdf, copiados em
api/_laudo/ por tools/sync_laudo_vercel.sh), envia pela URL de upload e registra.

Foto ou logo que não baixou: o PDF sai assim mesmo ("foto indisponível"), mas NÃO é registrado em rv_laudos_pdf — fica
provisório (`provisorio: true`, `fotos_falharam: n`, `aviso`) e o próximo pedido gera de novo. Toda resposta 200 traz
`url`; sem URL a resposta é um erro ({"erro": ...}).

Partes do contrato (`partes` de painel-laudo-dados; folha final ASSINATURAS): entram no hash já mascaradas — mudou uma
parte (ou alguém assinou pelo link), o próximo pedido gera um PDF novo.

Personalização (white-label, docs/WHITE_LABEL.md): a versão entra no hash — mudou a personalização, o próximo pedido
gera um PDF NOVO (v{n+1}); os PDFs antigos ficam como estavam.

Variáveis de ambiente: SUPABASE_URL (ou VITE_SUPABASE_URL), LAUDO_SEGREDO; opcionais SUPABASE_ANON_KEY (ou
VITE_SUPABASE_ANON_KEY; vai como `apikey` para o gateway), LAUDO_DADOS_URL (URL da Edge Function; padrão
{SUPABASE_URL}/functions/v1/painel-laudo-dados), PAINEL_URL (base dos links /l/<token> no QR do PDF; padrão:
rv_ajustes.painel_url) e CORS_ORIGENS (só se o painel ficar em outro domínio que a função).
"""
import json
import os
import re
import sys
import tempfile
import time
import urllib.error
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from http.server import BaseHTTPRequestHandler
from io import BytesIO
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent / "_laudo"))

import snapshot_para_laudo as conversor  # noqa: E402

FUNCAO_DADOS = "painel-laudo-dados"
DOWNLOADS_PARALELOS = 24
LADO_GRADE, LADO_MINI = 525, 350        # tamanho FINAL do gerador (4 por linha: 700*3/4) e medidores/chaves
QUALIDADE_FOTO = 68                     # = laudo_pdf.QUALIDADE: a foto sai pronta e o gerador não recomprime


class Erro(Exception):
    def __init__(self, status, mensagem):
        super().__init__(mensagem)
        self.status, self.mensagem = status, mensagem


# ---------------------------------------------------------------- Edge Function painel-laudo-dados (sem dependências)

class Dados:
    """Cliente da Edge Function. `alvo` = {"vistoria_id": ...} (com o JWT do usuário) ou {"token": ...} (link)."""

    def __init__(self, url, segredo, anon=None, timeout=90):
        if not url or not segredo:
            raise Erro(500, "Função sem configuração (SUPABASE_URL / LAUDO_SEGREDO).")
        self.url, self.segredo, self.anon, self.timeout = url, segredo, anon, timeout

    def chamar(self, acao, alvo, jwt=None, **extra):
        # x-region: roda a Edge Function em São Paulo, junto do banco (sem isso ela rodava nos EUA e cada uma das
        # ~20 consultas cruzava o continente: ~6 s por laudo).
        h = {"Content-Type": "application/json", "x-laudo-segredo": self.segredo,
             "x-region": os.environ.get("LAUDO_DADOS_REGIAO", "sa-east-1")}
        if self.anon:
            h["apikey"] = self.anon
        if jwt:
            h["x-usuario-jwt"] = jwt
        corpo = json.dumps(dict(alvo, acao=acao, **extra)).encode()
        req = urllib.request.Request(self.url, data=corpo, method="POST", headers=h)
        try:
            with urllib.request.urlopen(req, timeout=self.timeout) as r:
                conteudo = r.read()
        except urllib.error.HTTPError as e:
            texto = e.read().decode("utf-8", "replace")[:500]
            try:
                msg = json.loads(texto).get("erro") or texto
            except (ValueError, AttributeError):
                msg = texto
            raise Erro(e.code, msg) from None
        except urllib.error.URLError as e:
            raise Erro(502, f"Servidor do laudo indisponível: {e.reason}") from None
        return json.loads(conteudo) if conteudo else {}

    def baixar(self, url):
        """GET numa URL assinada do Storage -> bytes."""
        try:
            with urllib.request.urlopen(urllib.request.Request(url, method="GET"), timeout=30) as r:
                return r.read()
        except urllib.error.HTTPError as e:
            raise Erro(e.code, e.read().decode("utf-8", "replace")[:200]) from None
        except urllib.error.URLError as e:
            raise Erro(502, f"Storage indisponível: {e.reason}") from None

    def enviar(self, url, dados, tipo="application/pdf"):
        """PUT do arquivo na URL assinada de upload do Storage."""
        req = urllib.request.Request(url, data=bytes(dados), method="PUT",
                                     headers={"Content-Type": tipo, "x-upsert": "false", "cache-control": "3600"})
        try:
            with urllib.request.urlopen(req, timeout=120) as r:
                r.read()
        except urllib.error.HTTPError as e:
            raise Erro(e.code, f"upload: {e.read().decode('utf-8', 'replace')[:200]}") from None
        except urllib.error.URLError as e:
            raise Erro(502, f"Storage indisponível: {e.reason}") from None


# ---------------------------------------------------------------- dados da vistoria

def carregar(cli, alvo, jwt, finalidade, base_links=""):
    """Tudo que o conversor precisa, pela Edge Function (que também confere o acesso)."""
    d = cli.chamar("dados", alvo, jwt, finalidade=finalidade)
    base = (os.environ.get("PAINEL_URL") or "").rstrip("/") or d.get("painel_url") or base_links
    # Gestor recebe os tokens; imobiliária e link só as URLs do QR (`links`) — o token é o final de "/l/<token>".
    tokens = d.get("links_tokens") or {k: u.rsplit("/l/", 1)[1] for k, u in (d.get("links") or {}).items()
                                       if isinstance(u, str) and "/l/" in u}
    d["links"] = {k: f"{base}/l/{t}" for k, t in tokens.items()} if base else (d.get("links") or {})
    d["revisao"] = d.get("revisao") or {}
    medidores_do_laudo(d)
    chaves_do_laudo(d)
    d["nomes"] = d.get("nomes") or {}
    d["correcoes"] = d.get("correcoes") or []
    d["fotos"] = d.get("fotos") or []
    return d


def medidores_do_laudo(d):
    """Posição dos medidores escolhida NESTE laudo (rv_revisoes.medidores_posicao: inicio | fim) vale mais que o padrão
    da imobiliária (personalização). Sem escolha própria, nada muda."""
    pos = (d.get("revisao") or {}).get("medidores_posicao")
    if pos in ("inicio", "fim"):
        d["personalizacao"] = dict(d.get("personalizacao") or {}, medidores_posicao=pos)


def chaves_do_laudo(d):
    """Chaves corrigidas no painel (rv_revisoes.chaves: {com, quantidade, local, motivo}) valem mais que o que o app
    gravou. Entram na vistoria do snapshot antes da conversão; o snapshot guardado no banco não muda. Sem correção,
    nada muda."""
    ch = (d.get("revisao") or {}).get("chaves")
    snap = (d.get("linha") or {}).get("snapshot")
    if not isinstance(ch, dict) or not isinstance(ch.get("com"), bool) or not isinstance(snap, dict):
        return
    v = dict(snap.get("vistoria") or {})
    com = ch["com"]
    try:
        qtd = max(0, int(ch.get("quantidade") or 0))
    except (TypeError, ValueError):
        qtd = 0
    v["com_chaves"] = com
    v["qtd_chaves"] = qtd if com else 0
    v["local_chaves"] = str(ch.get("local") or "").strip() if com else ""
    v["motivo_sem_chaves"] = "" if com else str(ch.get("motivo") or "").strip()
    # A correção do painel manda: a descrição que o vistoriador escreveu ("cinco simples") e o texto de um ambiente
    # "Chaves" só continuam quando a contagem deles bate com a quantidade corrigida; senão o laudo seguia mostrando
    # a quantidade antiga (Tiago, 13/11/2026: "as chaves não atualizaram").
    if not com or (qtd and conversor.L_contar_chaves(v.get("desc_chaves")) not in (None, qtd)):
        v["desc_chaves"] = ""
    # Texto das chaves escrito pela equipe no painel (Tiago, 02/12/2026): vale no lugar da descrição do app e do
    # texto do ambiente "Chaves". Só existe a chave "texto" em correções feitas depois desta data.
    if com and isinstance(ch.get("texto"), str):
        v["desc_chaves"] = ch["texto"].strip()
        v["chaves_texto_painel"] = True
    v["chaves_do_painel"] = True
    d["linha"] = dict(d["linha"], snapshot=dict(snap, vistoria=v))


def versao_personalizacao(d):
    return int((d.get("personalizacao") or {}).get("versao") or 0)


def baixar_logo(cli, d):
    """Bytes do logo (bucket `marcas`, pela URL assinada) em d["personalizacao"]["logo"]; falha = sem logo.
    Devolve False quando a imobiliária tem logo e ele não veio (o PDF não vira definitivo)."""
    p = d.get("personalizacao")
    if p and p.get("logo_path") and p.get("logo") is None:
        if not d.get("logo_url"):
            print("[laudo_pdf] logo sem URL assinada", file=sys.stderr)
            return False
        try:
            p["logo"] = cli.baixar(d["logo_url"])
        except Erro as e:
            print(f"[laudo_pdf] logo indisponível: {e.mensagem[:120]}", file=sys.stderr)
            return False
    return True


def hash_de(d):
    extra = {"links": d["links"], "imob": d["imobiliaria"], "agendamento": d.get("agendamento"),
             "personalizacao": [(d.get("personalizacao") or {}).get("imob_id"), versao_personalizacao(d),
                                (d.get("personalizacao") or {}).get("medidores_posicao")],
             "entrada": [d["entrada"]["codigo_rv"], len(d["entrada"]["correcoes"] or [])] if d["entrada"] else None}
    chaves = (d.get("revisao") or {}).get("chaves")
    if isinstance(chaves, dict):   # chaves corrigidas no painel: mudou, o PDF é gerado de novo
        extra["chaves"] = [chaves.get("com"), chaves.get("quantidade"), chaves.get("local"), chaves.get("motivo")]
    # assinaturas automáticas (Renova e vistoriadores): mudou a opção ou quem concluiu, o PDF é gerado de novo
    extra["ass_renova"] = [(d.get("revisao") or {}).get("assinaturas"), d.get("vistoriadores"), d.get("assinatura_renova")]
    zp = d.get("entrada_zip")
    if isinstance(zp, dict):   # fotos da entrada pelo ZIP da Guess: chegou/trocou o ZIP, o PDF é gerado de novo
        extra["entrada_zip"] = [zp.get("pasta"), zp.get("total")]
    ordem = (d.get("revisao") or {}).get("ordem_ambientes")
    if ordem:   # ambientes reordenados no painel: o PDF é gerado de novo
        extra["ordem_ambientes"] = ordem
    partes = conversor.hash_partes(d.get("partes"))
    if partes:   # partes do contrato (folha ASSINATURAS): mudou alguém, o PDF é gerado de novo
        extra["partes"] = partes
    snap = d["linha"].get("snapshot_hash") or d["linha"]["snapshot"]
    return conversor.hash_versao(snap, d["correcoes"], d["revisao"], d["codigo_rv"], extra)


def converter(d, versao_partes=None):
    # ADM master (painel-laudo-dados devolve master: true) imprime em qualquer situação, sem trava.
    return conversor.converter(d["linha"]["snapshot"], d["correcoes"], d["revisao"], d["imobiliaria"], d["codigo_rv"],
                               fotos_servidor=d["fotos"], entrada=d["entrada"], links=d["links"], nomes=d["nomes"],
                               personalizacao=d.get("personalizacao"), agendamento=d.get("agendamento"),
                               partes=d.get("partes"), vistoriadores=d.get("vistoriadores"),
                               assinatura_renova=d.get("assinatura_renova"), entrada_zip=d.get("entrada_zip"),
                               exigir_liberada=not d.get("master"), versao_partes=versao_partes)


# ---------------------------------------------------------------- fotos

def _reduzir(dados, lado):
    """Bytes da foto original -> JPEG final (lado maior = `lado`, qualidade do PDF): o gerador usa como está."""
    from PIL import Image, ImageOps
    img = Image.open(BytesIO(dados))
    if img.format == "JPEG":
        img.draft("RGB", (lado, lado))
    img = ImageOps.exif_transpose(img).convert("RGB")
    img.thumbnail((lado, lado), Image.LANCZOS)
    buf = BytesIO()
    img.save(buf, "JPEG", quality=QUALIDADE_FOTO, optimize=True)
    return buf.getvalue()


def baixar_fotos(cli, conv, urls, paralelos=DOWNLOADS_PARALELOS):
    """Preenche Foto.imagem com a foto baixada e já reduzida (as que falharem ficam "foto indisponível")."""
    fotos = conversor.fotos_do_laudo(conv)
    laudo = conv["laudo"]
    mini = {id(f) for m in laudo.get("medidores") or [] for f in m.get("fotos") or []}
    if isinstance(laudo.get("chaves"), dict):
        mini |= {id(f) for f in laudo["chaves"].get("fotos") or []}
    falhas = []

    def um(f):
        if not getattr(f, "caminho", ""):
            return
        try:
            url = urls.get(f.caminho)
            if not url:
                raise Erro(404, "sem URL assinada")
            f.imagem = _reduzir(cli.baixar(url), LADO_MINI if id(f) in mini else LADO_GRADE)
        except Exception as e:   # noqa: BLE001 — foto ruim não derruba o laudo
            f.imagem = None
            falhas.append(f"{f.caminho}: {str(e)[:80]}")

    def poster(v):   # poster frame do vídeo (opcional): sem arquivo/URL ou com erro = quadro escuro, não é falha
        try:
            v.imagem = _reduzir(cli.baixar(urls[v.caminho_poster]), LADO_GRADE)
        except Exception:   # noqa: BLE001
            v.imagem = None

    # painel-laudo-dados só assina `<vídeo>.mini.jpg` que existe: sem URL, nem tenta
    posters = [v for v in conversor.posters_do_laudo(conv) if urls.get(v.caminho_poster)]
    with ThreadPoolExecutor(max_workers=paralelos) as ex:
        list(ex.map(um, fotos))
        list(ex.map(poster, posters))
    return len(fotos), falhas


# ---------------------------------------------------------------- ações

def _com_download(url, nome):
    """URL assinada que baixa com o nome do arquivo: "<Imobiliária> - <endereço> - Laudo <código>.pdf"
    (conversor.nome_do_arquivo)."""
    if not url:
        return url
    return url + ("&" if "?" in url else "?") + "download=" + urllib.parse.quote(nome)


def _resposta_pdf(reg, url, nome, reaproveitado, **extra):
    return dict({"url": _com_download(url, nome),
                 "versao": reg.get("versao"), "caminho": reg["caminho"], "bytes": reg.get("bytes"),
                 "gerado_em": reg.get("gerado_em"), "personalizacao_versao": reg.get("personalizacao_versao"),
                 "reaproveitado": reaproveitado}, **extra)


def _pdf_existente(cli, alvo, jwt, ult, nome):
    url = ult.get("url") or cli.chamar("baixar", alvo, jwt).get("url")
    if not url:
        raise Erro(502, "Não foi possível obter o link do PDF agora. Tente de novo.")
    return _resposta_pdf(ult, url, nome, True)


def acao_pdf(cli, alvo, jwt, base_links="", gerar=None):
    d = carregar(cli, alvo, jwt, "pdf", base_links)
    h = hash_de(d)
    ult = d.get("ultimo_pdf")
    if ult and ult.get("hash") == h:
        return _pdf_existente(cli, alvo, jwt, ult, conversor.nome_do_arquivo(converter(d)["laudo"]))
    logo_ok = baixar_logo(cli, d)
    conv = converter(d)
    nome = conversor.nome_do_arquivo(conv["laudo"])
    t0 = time.time()
    n_fotos, falhas = baixar_fotos(cli, conv, d.get("urls_fotos") or {})
    t1 = time.time()
    with tempfile.TemporaryDirectory() as tmp:
        arq = Path(tmp) / "laudo.pdf"
        estat = (gerar or conversor.gerar_pdf)(conv, str(arq), processos=0)
        dados = arq.read_bytes()
    sugerida = int((ult or {}).get("versao") or 0) + 1
    up = cli.chamar("upload_url", alvo, jwt, versao=sugerida)
    versao = int(up.get("versao") or sugerida)   # a versão reservada no banco é a que vale
    cli.enviar(up["url_assinada"], dados)
    caminho = up["caminho"]
    pv = versao_personalizacao(d)
    reg = {"versao": versao, "caminho": caminho, "bytes": len(dados), "gerado_em": None,
           "personalizacao_versao": pv}
    extra = {"tempo_fotos_s": round(t1 - t0, 1), "tempo_pdf_s": round(time.time() - t1, 1), "fotos": n_fotos,
             "fotos_falharam": len(falhas), "paginas": estat.get("paginas")}
    if not logo_ok:
        extra["logo_falhou"] = True
    url = None
    if falhas or not logo_ok:
        # Foto/logo faltando: o PDF serve para olhar agora, mas não fica registrado como definitivo —
        # o próximo pedido gera de novo (o hash do último registrado continua diferente).
        print(f"[laudo_pdf] {len(falhas)} foto(s) e logo_ok={logo_ok}: PDF provisório v{versao}; "
              + "; ".join(falhas[:5]), file=sys.stderr)
        extra.update(registrado=False, provisorio=True,
                     aviso=(f"{len(falhas)} foto(s)" if falhas else "o logo") + " não carregou; este PDF é provisório "
                     "e será gerado de novo no próximo pedido.")
        try:
            url = cli.chamar("baixar", alvo, jwt, versao=versao).get("url")
        except Erro as e:
            extra["aviso_url"] = e.mensagem[:200]
        if not url:
            raise Erro(502, "O PDF foi gerado, mas não foi possível obter o link para baixar. Tente de novo.")
        return _resposta_pdf(reg, url, nome, False, **extra)
    try:
        r = cli.chamar("registrar", alvo, jwt, versao=versao, caminho=caminho, bytes=len(dados), hash=h,
                       personalizacao_versao=pv)
        reg.update({k: v for k, v in (r.get("registro") or {}).items()
                    if k in ("versao", "caminho", "gerado_em", "bytes", "personalizacao_versao") and v is not None})
        url = r.get("url")
        if r.get("aviso_personalizacao"):
            extra["aviso_personalizacao"] = r["aviso_personalizacao"]
        extra["registrado"] = True
    except Erro as e:
        if e.status in (401, 403):
            raise
        extra.update(registrado=False, aviso=f"PDF gerado, mas não registrado em rv_laudos_pdf: {e.mensagem[:200]}")
    if not url:   # registro falhou (ou sem URL): assina o arquivo enviado
        try:
            url = cli.chamar("baixar", alvo, jwt, versao=versao).get("url")
        except Erro as e:
            extra["aviso_url"] = e.mensagem[:200]
    if not url:
        raise Erro(502, "O PDF foi gerado, mas não foi possível obter o link para baixar. Tente de novo.")
    return _resposta_pdf(reg, url, nome, False, **extra)


IMOBS_DUAS_VIAS = {"ae-patrimonio"}   # imobiliárias em que a entrada sai em duas vias para assinar

VARIANTES = {   # versões extras do laudo (o PDF oficial continua o completo com fotos; estas não ficam registradas)
    "completo": {"somente_reparo": False, "fotos_no_pdf": True, "nome": "completo"},   # só com assinaturas=False
    "sem_fotos": {"somente_reparo": False, "fotos_no_pdf": False, "nome": "sem fotos"},           # todos os tipos
    "reparo": {"somente_reparo": True, "fotos_no_pdf": True, "nome": "só reparos"},               # saída/revistoria
    "reparo_sem_fotos": {"somente_reparo": True, "fotos_no_pdf": False, "nome": "só reparos sem fotos"},
    "comparativo": {"somente_reparo": False, "fotos_no_pdf": True, "lado_a_lado": True, "nome": "entrada × saída"},
    # parecer comparativo (tools/parecer_pdf.py): só os apontamentos, com classificação, responsável e providência
    "parecer": {"somente_reparo": False, "fotos_no_pdf": True, "parecer": True, "nome": "parecer comparativo"},
    "parecer_sem_fotos": {"somente_reparo": False, "fotos_no_pdf": False, "parecer": True, "nome": "parecer sem fotos"},
    # Relação de pendências (Tiago, 01/12/2026): lista simples para o prestador, por ambiente, sem fotos.
    "pendencias": {"somente_reparo": False, "fotos_no_pdf": False, "pendencias": True, "nome": "relação de pendências"},
    # Vias separadas para assinar (Tiago, 02/12/2026 — AE Patrimônio, só na entrada): o mesmo laudo completo, cada
    # um só com as partes do seu lado e "Versão locador" / "Versão locatário" no título.
    "versao_locador": {"somente_reparo": False, "fotos_no_pdf": True, "versao_partes": "locador", "nome": "versão locador"},
    "versao_locatario": {"somente_reparo": False, "fotos_no_pdf": True, "versao_partes": "locatario", "nome": "versão locatário"},
}


def acao_variante(cli, alvo, jwt, variante, base_links="", gerar=None, assinaturas=True, reparos=None):
    """Versões do laudo: "sem_fotos" (qualquer tipo) e "reparo"/"reparo_sem_fotos" (saída e revistoria: só a
    situação atual e o REPARO NECESSÁRIO, sem o texto e as fotos da vistoria anterior). Gerado na hora, enviado como
    uma versão reservada e NÃO registrada (o PDF oficial continua o completo)."""
    op = VARIANTES[variante]
    d = carregar(cli, alvo, jwt, "pdf", base_links)
    baixar_logo(cli, d)
    conv = converter(d, op.get("versao_partes"))
    if op.get("versao_partes") and conv.get("tipo") != "entrada":
        raise Erro(400, "As versões locador e locatário existem só para a vistoria de entrada.")
    if (op["somente_reparo"] or op.get("lado_a_lado")) and conv["gerador"] != "saida":
        raise Erro(400, "A versão só com os reparos existe para a vistoria de saída e a revistoria.")
    if op.get("pendencias") and conv["gerador"] != "saida":
        raise Erro(400, "A relação de pendências existe para a vistoria de saída e a revistoria.")
    if op.get("parecer") and conv.get("tipo") != "saida":
        raise Erro(400, "O parecer comparativo existe para a vistoria de saída.")
    if not assinaturas:   # sem a folha final ASSINATURAS
        conv["laudo"].pop("assinaturas", None)
    falhas = []
    if op["fotos_no_pdf"]:
        _, falhas = baixar_fotos(cli, conv, d.get("urls_fotos") or {})
    with tempfile.TemporaryDirectory() as tmp:
        arq = Path(tmp) / "laudo.pdf"
        kw = {"fotos_no_pdf": op["fotos_no_pdf"]}
        if reparos is not None:   # True: com a seção SUGESTÃO DE REPAROS mesmo fora do padrão; False: sem ela
            kw["sugestao_reparos"] = bool(reparos)
        if conv["gerador"] == "saida":
            kw.update(somente_reparo=op["somente_reparo"], fotos_entrada=not op["somente_reparo"])
            if op.get("lado_a_lado"):
                kw["lado_a_lado"] = True
        if op.get("parecer"):
            from parecer_pdf import gerar_parecer
            laudo = conversor.para_pdf(conv)
            laudo["contestacao_saida"] = conversor.contestacao_da_entrada({"contestacao": d.get("contestacao")})
            laudo["pre_orcamento"] = d.get("pre_orcamento") or None
            laudo["rescisao_numero"] = (d.get("rescisao") or {}).get("numero")
            laudo["orcamento_fixin"] = d.get("orcamento_fixin") or None
            estat = gerar_parecer(laudo, str(arq), processos=0, fotos_no_pdf=op["fotos_no_pdf"])
        elif op.get("pendencias"):
            from pendencias_pdf import gerar_pendencias
            estat = gerar_pendencias(conversor.para_pdf(conv), str(arq))
        else:
            estat = (gerar or conversor.gerar_pdf)(conv, str(arq), processos=0, **kw)
        dados = arq.read_bytes()
    ult = d.get("ultimo_pdf")
    sugerida = int((ult or {}).get("versao") or 0) + 1
    up = cli.chamar("upload_url", alvo, jwt, versao=sugerida)
    versao = int(up.get("versao") or sugerida)
    cli.enviar(up["url_assinada"], dados)
    url = cli.chamar("baixar", alvo, jwt, versao=versao).get("url")
    if not url:
        raise Erro(502, "O PDF foi gerado, mas não foi possível obter o link para baixar. Tente de novo.")
    # o mesmo nome do PDF oficial, sem dizer a versão (Tiago, 30/10/2026: nada de "sem fotos", "sem assinaturas"…)
    nome = conversor.nome_do_arquivo(conv["laudo"])
    if op.get("parecer"):   # documento próprio, não uma versão do laudo
        nome = "Parecer_" + nome
    if op.get("pendencias"):
        nome = "Pendencias_" + nome
    if op.get("versao_partes"):   # os dois arquivos baixam juntos: o nome diz qual é qual
        nome = re.sub(r"\.pdf$", "", nome) + ("_Versao_Locador" if op["versao_partes"] == "locador" else "_Versao_Locatario") + ".pdf"
    url = _com_download(url, nome)
    return {"url": url, "versao": versao, "caminho": up["caminho"], "bytes": len(dados), "variante": variante,
            "registrado": False, "paginas": estat.get("paginas"), "fotos_falharam": len(falhas)}


def acao_contestacao(cli, alvo, jwt, base_links="", gerar=None):
    """Laudo de Contestação (tools/contestacao_pdf.py): só os itens contestados e as respostas, com o cabeçalho do
    laudo. Gera a PRÉVIA e registra (rv_contestacao_laudos, sem confirmar); "Confirmar e salvar" é do painel."""
    d = carregar(cli, alvo, jwt, "pdf", base_links)
    baixar_logo(cli, d)
    conv = converter(d)
    cd = cli.chamar("contestacao_dados", alvo, jwt)
    contestacoes = cd.get("contestacoes") or []
    if not contestacoes:
        raise Erro(409, "Nenhuma contestação respondida por inteiro nesta vistoria. Responda todos os itens antes de gerar."
                        if cd.get("pendentes") else "Esta vistoria não tem contestação enviada.")
    urls = [u for c in contestacoes for ap in c.get("apontamentos") or [] for u in ap.get("fotos") or []]

    def baixar_uma(u):
        try:
            return u, cli.baixar(u)
        except Exception:   # noqa: BLE001  (foto que falha fica fora; o texto e a resposta saem)
            return u, None

    with ThreadPoolExecutor(max_workers=min(DOWNLOADS_PARALELOS, max(1, len(urls)))) as ex:
        baixadas = dict(ex.map(baixar_uma, urls))
    # Saída e revistoria: o texto do mesmo item na vistoria anterior (entrada na saída; saída na revistoria), para o
    # documento comparar os três: anterior, atual e contestação (Tiago, 13/11/2026).
    anterior = {}
    if conv["gerador"] == "saida":
        anterior = {str(it.get("id")): str(it.get("entrada_texto") or "")
                    for amb in conv["laudo"].get("ambientes") or [] for it in amb.get("itens") or []}
    for c in contestacoes:
        for ap in c.get("apontamentos") or []:
            ap["fotos"] = [baixadas[u] for u in ap.get("fotos") or [] if baixadas.get(u)]
            ap["texto_anterior"] = anterior.get(str(ap.get("item_id") or ""), "")
    laudo = conversor.para_pdf(conv)
    with tempfile.TemporaryDirectory() as tmp:
        arq = Path(tmp) / "contestacao.pdf"
        if gerar is None:
            import contestacao_pdf
            gerar = contestacao_pdf.gerar_contestacao
        estat = gerar(laudo, contestacoes, str(arq), processos=0)
        dados = arq.read_bytes()
    up = cli.chamar("contestacao_upload_url", alvo, jwt)
    cli.enviar(up["url_assinada"], dados)
    reg = cli.chamar("contestacao_registrar", alvo, jwt, versao=up["versao"], caminho=up["caminho"], bytes=len(dados),
                     itens=estat.get("itens") or 0, contestacoes=[c.get("id") for c in contestacoes])
    url = reg.get("url")
    if not url:
        raise Erro(502, "O laudo de contestação foi gerado, mas não foi possível obter o link. Tente de novo.")
    nome = conversor.nome_do_arquivo(conv["laudo"]).replace(" - Laudo ", " - Contestação ")
    # url_ver: abre no navegador (prévia na própria tela); url: baixa com o nome do arquivo
    return {"url": _com_download(url, nome), "url_ver": url, "id": (reg.get("registro") or {}).get("id"), "versao": up["versao"],
            "itens": estat.get("itens") or 0, "paginas": estat.get("paginas"), "pendentes": cd.get("pendentes") or 0}


def acao_contestacao_baixar(cli, alvo, jwt, laudo_id=None):
    """Link do laudo de contestação: a versão pedida (prévia, só gestor) ou o último confirmado."""
    extra = {"id": laudo_id} if laudo_id else {}
    r = cli.chamar("contestacao_baixar", alvo, jwt, **extra)
    url = r.get("url")
    return {"url": _com_download(url, "Laudo de contestação.pdf"), "url_ver": url, "registro": r.get("registro")}


def acao_web(cli, alvo, jwt, base_links=""):
    d = carregar(cli, alvo, jwt, "web", base_links)
    conv = converter(d)
    web = conversor.para_web(conv)
    if alvo.get("token") and not web.get("mostrar_reparos"):   # link público: sem a opção da imobiliária, nem os dados vão
        web["reparos"], web["reparos_resumo"] = [], ""
    if (d.get("personalizacao") or {}).get("logo_path"):
        web["marca"]["logo_url"] = d.get("logo_url")
    # Entrada em duas vias (versão locador e versão locatário), só para as imobiliárias da lista e só no painel:
    # o botão de baixar entrega os dois PDFs de uma vez (Tiago, 02/12/2026).
    if (not alvo.get("token") and conv.get("tipo") == "entrada"
            and str((d.get("personalizacao") or {}).get("imob_id") or "") in IMOBS_DUAS_VIAS):
        web["duas_vias"] = True
    urls = d.get("urls_fotos") or {}

    def fotos_web(x):
        if isinstance(x, dict):
            if x.get("caminho"):
                yield x
            for v in x.values():
                yield from fotos_web(v)
        elif isinstance(x, list):
            for v in x:
                yield from fotos_web(v)
    for f in list(fotos_web(web)):
        f["url"] = urls.get(f["caminho"])
        f["mini"] = urls.get(_mini(f["caminho"])) or f["url"]
    ult = d.get("ultimo_pdf")
    pdf = None
    if ult and ult.get("hash") == hash_de(d):
        pdf = _resposta_pdf(ult, ult.get("url"), conversor.nome_do_arquivo(conv["laudo"]), True)
    return {"laudo": web, "pdf": pdf}


def _mini(caminho):
    """Mesma regra do app (miniaturaNoServidor): `{vistoria}/{foto}.mini.jpg`."""
    return caminho.rsplit(".", 1)[0] + ".mini.jpg"


def processar(corpo, autorizacao, cli, base_links=""):
    """Núcleo testável (sem HTTP): -> (status, dict)."""
    try:
        acao = (corpo.get("acao") or "pdf").lower()
        if acao not in ("pdf", "web", "contestacao", "contestacao_baixar"):
            raise Erro(400, "Ação inválida (use 'pdf' ou 'web').")
        jwt = None
        if corpo.get("token"):
            tok = str(corpo["token"])
            if len(tok) < 16 or len(tok) > 200:
                raise Erro(404, "Link não encontrado.")
            alvo = {"token": tok}
        else:
            vid = str(corpo.get("vistoria_id") or "")
            if len(vid) != 36:
                raise Erro(400, "Informe vistoria_id.")
            jwt = autorizacao[7:].strip() if autorizacao.lower().startswith("bearer ") else ""
            if not jwt:
                raise Erro(401, "Entre no painel para baixar o laudo.")
            alvo = {"vistoria_id": vid}
        if acao == "web":
            return 200, acao_web(cli, alvo, jwt, base_links)
        if acao in ("contestacao", "contestacao_baixar"):
            if not jwt:
                raise Erro(401, "Entre no painel para abrir o laudo de contestação.")
            if acao == "contestacao":
                return 200, acao_contestacao(cli, alvo, jwt, base_links)
            return 200, acao_contestacao_baixar(cli, alvo, jwt, str(corpo.get("id") or "") or None)
        variante = str(corpo.get("variante") or "completo").lower()
        sem_ass = corpo.get("assinaturas") is False
        rep = corpo.get("reparos") if isinstance(corpo.get("reparos"), bool) else None
        if variante != "completo" or sem_ass or rep is not None:
            if variante not in VARIANTES:
                raise Erro(400, "Versão do laudo inválida.")
            return 200, acao_variante(cli, alvo, jwt, variante, base_links, assinaturas=not sem_ass, reparos=rep)
        return 200, acao_pdf(cli, alvo, jwt, base_links)
    except Erro as e:
        msg = e.mensagem if e.status < 500 or e.status in (502, 504) else "Não foi possível gerar o laudo agora."
        if e.status >= 500:
            print(f"[laudo_pdf] erro {e.status}: {e.mensagem}", file=sys.stderr)
        return e.status, {"erro": msg}
    except conversor.NaoLiberada as e:
        return 403, {"erro": str(e)}
    except Exception as e:   # noqa: BLE001
        print(f"[laudo_pdf] falha: {e!r}", file=sys.stderr)
        return 500, {"erro": "Não foi possível gerar o laudo agora. Tente de novo em instantes."}


def _cliente():
    base = (os.environ.get("SUPABASE_URL") or os.environ.get("VITE_SUPABASE_URL") or "").rstrip("/")
    url = os.environ.get("LAUDO_DADOS_URL") or (f"{base}/functions/v1/{FUNCAO_DADOS}" if base else "")
    return Dados(url, os.environ.get("LAUDO_SEGREDO"),
                 os.environ.get("SUPABASE_ANON_KEY") or os.environ.get("VITE_SUPABASE_ANON_KEY"))


def _origem_permitida(origem):
    """CORS só quando o painel e a função estão em domínios diferentes: CORS_ORIGENS="https://a,https://b"."""
    permitidas = [o.strip().rstrip("/") for o in (os.environ.get("CORS_ORIGENS") or "").split(",") if o.strip()]
    return origem if origem and origem.rstrip("/") in permitidas else None


class handler(BaseHTTPRequestHandler):   # noqa: N801 — nome exigido pela Vercel
    def _cors(self):
        origem = _origem_permitida(self.headers.get("Origin") or "")
        if origem:
            self.send_header("Access-Control-Allow-Origin", origem)
            self.send_header("Vary", "Origin")
            self.send_header("Access-Control-Allow-Headers", "authorization, content-type")
            self.send_header("Access-Control-Allow-Methods", "POST, OPTIONS")
            self.send_header("Access-Control-Max-Age", "600")

    def do_OPTIONS(self):   # noqa: N802
        self.send_response(204)
        self._cors()
        self.end_headers()

    def _responder(self, status, corpo):
        dados = json.dumps(corpo, ensure_ascii=False).encode()
        self.send_response(status)
        self._cors()
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(dados)))
        self.end_headers()
        self.wfile.write(dados)

    def do_POST(self):   # noqa: N802
        try:
            n = int(self.headers.get("Content-Length") or 0)
            corpo = json.loads(self.rfile.read(n) or b"{}") if n <= 10_000 else None
        except ValueError:
            corpo = None
        if not isinstance(corpo, dict):
            return self._responder(400, {"erro": "Corpo JSON inválido."})
        try:
            cli = _cliente()
        except Erro as e:
            return self._responder(e.status, {"erro": e.mensagem})
        host = self.headers.get("x-forwarded-host") or self.headers.get("host") or ""
        base = f"https://{host}/painel" if host else ""   # último recurso (PAINEL_URL e rv_ajustes.painel_url vêm antes)
        status, resp = processar(corpo, self.headers.get("Authorization") or "", cli, base)
        self._responder(status, resp)

    def do_GET(self):   # noqa: N802
        self._responder(405, {"erro": "Use POST."})
