# Renova Web (painel de gestão): regras do repositório

Veja o mapa geral em `renova-backend/MAPA.md`.

- O painel é publicado dentro do portal: `scripts/publicar-no-portal.sh` copia o build para `gestao/painel` do repositório `Painel-Renova_2027`. **O `main` do portal publica em produção:** suba primeiro num branch (prévia) e só vá ao `main` com "pode publicar" do Tiago.
- Antes de subir: `npx tsc --noEmit` e `npm run build`.
- O formato do snapshot do app (`src/dados/snapshot.ts`) tem que acompanhar `renova-app/lib/dados/snapshot_vistoria.dart`.
- Tabelas e funções do banco: confira no `renova-backend` antes de usar ou mudar.
- Não remova nem altere chaves, secrets ou variáveis de ambiente.
- Dados de clientes não entram no git.
- Um commit por tarefa, com mensagem clara.
- Não reintroduza etapa de aprovação na câmera.
- Subagente: `.claude/agents/web.md`.
