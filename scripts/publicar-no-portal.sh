#!/usr/bin/env bash
# Gera o Painel de vistorias para ser servido dentro do portal Gestão Renova
# (https://portal.renovavistoria.com.br/painel/) e copia o resultado para
# Painel-Renova_2027/gestao/painel/. Depois é só commitar no repositório do portal.
#
# Uso:  painel/scripts/publicar-no-portal.sh [caminho/do/Painel-Renova_2027]
#
# URL e chave "anon" PÚBLICAS do Supabase (mesmo projeto do portal; role=anon, a mesma usada no .env local);
# quem pode ver o quê é decidido pelas regras do banco.
set -euo pipefail

PAINEL_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PORTAL_DIR="${1:-${PORTAL_DIR:-}}"
if [ -z "$PORTAL_DIR" ]; then
  for d in /home/user/painel-renova_2027 /home/user/Painel-Renova_2027 /home/user/plataforma-escolar; do
    [ -d "$d/gestao" ] && PORTAL_DIR="$d" && break
  done
fi
DESTINO="$PORTAL_DIR/gestao/painel"

[ -d "$PORTAL_DIR/gestao" ] || { echo "Portal não encontrado em $PORTAL_DIR (esperado gestao/)." >&2; exit 1; }

export VITE_SUPABASE_URL="${VITE_SUPABASE_URL:-https://xzpgufkdhtsyfiljvosi.supabase.co}"
export VITE_SUPABASE_ANON_KEY="${VITE_SUPABASE_ANON_KEY:-eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Inh6cGd1ZmtkaHRzeWZpbGp2b3NpIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTEyNTA4NTQsImV4cCI6MjEwNjgyNjg1NH0.2XpireIpjMj8CQONCgwsE_I0FNA7a7E6TvcvMOTZX7c}"
export VITE_DEMO=0            # produção: demonstração só com ?demo=1
export PAINEL_BASE=/painel/   # caminho dentro do portal

cd "$PAINEL_DIR"
[ -d node_modules ] || npm ci
npm run build

rm -rf "$DESTINO"
mkdir -p "$DESTINO"
cp -R dist/. "$DESTINO/"
echo "Painel copiado para $DESTINO ($(find "$DESTINO" -type f | wc -l) arquivos)."
echo "Próximo passo: cd $PORTAL_DIR && git add gestao/painel && git commit && git push"
