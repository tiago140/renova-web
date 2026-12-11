#!/usr/bin/env bash
# Copia a função do laudo (painel/api/laudo_pdf.py + api/_laudo/) e painel/requirements.txt para o portal Gestão Renova
# (Painel-Renova_2027/gestao/, raiz do projeto Vercel "plataforma-escolar-gestao"), que a serve em
# https://portal.renovavistoria.com.br/api/laudo_pdf — mesmo domínio do painel (/painel/), sem CORS.
# Garante também a entrada "functions" de api/laudo_pdf.py em gestao/vercel.json (o resto do arquivo fica como está).
#
# Uso:  painel/scripts/publicar-api-no-portal.sh [caminho/do/Painel-Renova_2027]
# Antes: tools/sync_laudo_vercel.sh (se mudou o gerador em tools/). Depois: commit + push no repositório do portal.
# Variáveis na Vercel (só nomes): SUPABASE_URL, SUPABASE_ANON_KEY, LAUDO_SEGREDO — nunca a service role.
set -euo pipefail

PAINEL_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PORTAL_DIR="${1:-${PORTAL_DIR:-}}"
if [ -z "$PORTAL_DIR" ]; then
  for d in /home/user/painel-renova_2027 /home/user/Painel-Renova_2027 /home/user/plataforma-escolar; do
    [ -d "$d/gestao" ] && PORTAL_DIR="$d" && break
  done
fi
GESTAO="$PORTAL_DIR/gestao"

[ -d "$GESTAO" ] || { echo "Portal não encontrado em $PORTAL_DIR (esperado gestao/)." >&2; exit 1; }
grep -q "SERVICE_ROLE" "$PAINEL_DIR/api/laudo_pdf.py" && { echo "laudo_pdf.py não pode usar a service role." >&2; exit 1; }

rm -rf "$GESTAO/api"
mkdir -p "$GESTAO/api"
(cd "$PAINEL_DIR/api" && tar --exclude='__pycache__' --exclude='*.pyc' -cf - .) | (cd "$GESTAO/api" && tar -xf -)
cp "$PAINEL_DIR/requirements.txt" "$GESTAO/requirements.txt"

python3 - "$GESTAO/vercel.json" <<'PY'
import json, sys
caminho = sys.argv[1]
with open(caminho, encoding="utf-8") as f:
    cfg = json.load(f)
funcoes = cfg.setdefault("functions", {})
funcoes["api/laudo_pdf.py"] = {
    "maxDuration": 300,
    "includeFiles": "api/_laudo/**",
    "excludeFiles": "{comparativo,universidade,painel,img,js}/**",
}
with open(caminho, "w", encoding="utf-8") as f:
    json.dump(cfg, f, ensure_ascii=False, indent=2)
    f.write("\n")
PY

echo "API do laudo copiada para $GESTAO/api ($(find "$GESTAO/api" -type f | wc -l) arquivos) + requirements.txt; vercel.json conferido."
echo "Próximo passo: cd $PORTAL_DIR && git add gestao/api gestao/requirements.txt gestao/vercel.json && git commit && git push"
