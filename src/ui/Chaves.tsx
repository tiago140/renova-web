// "Alterar chaves" (Tiago 13/11/2026): a equipe Renova corrige as chaves de um laudo, inclusive antigo. Fica em
// rv_revisoes.chaves e vale mais que o que o app gravou; se o laudo já foi liberado, o PDF sai de novo.
// As opções são as mesmas do app (app/lib/dominio/modelos.dart e telas/chaves_sheet.dart), com texto livre.
import { Historico } from './Historico';
import { useEffect, useState } from 'react';
import { dados } from '../dados';
import type { ChavesLaudo } from '../dados/tipos';
import { mensagemErro } from '../util';
import { Icone } from './Icone';
import { Carregando, Erro, Modal, useAviso, useCarregar } from './comum';

export const LOCAIS_CHAVES = ['Com o locatário', 'Com o locador', 'Com a imobiliária', 'Com a portaria'];
export const MOTIVOS_SEM_CHAVES = ['Fechadura eletrônica com senha', 'Fechadura com biometria', ...LOCAIS_CHAVES];

const resumo = (c: ChavesLaudo): string =>
  c.com == null ? 'não informado'
    : c.com ? `com chaves${c.quantidade > 0 ? ` · ${c.quantidade}` : ''}${c.local ? ` · ${c.local}` : ''}`
      : `sem chaves${c.motivo ? ` · ${c.motivo}` : ''}`;

export function BotaoChaves({ vistoriaId, aoMudar }: { vistoriaId: string; aoMudar: () => void }) {
  const [aberto, setAberto] = useState(false);
  return (
    <>
      <button className="btn" onClick={() => setAberto(true)} title="Alterar as chaves deste laudo (com ou sem chaves, quantidade, com quem estão ou o motivo)">
        <Icone nome="lapis" />Chaves
      </button>
      {aberto && <ModalChaves vistoriaId={vistoriaId} aoFechar={() => setAberto(false)} aoSalvar={() => { setAberto(false); aoMudar(); }} />}
    </>
  );
}

function ModalChaves({ vistoriaId, aoFechar, aoSalvar }: { vistoriaId: string; aoFechar: () => void; aoSalvar: () => void }) {
  const aviso = useAviso();
  const atual = useCarregar(() => dados.chavesDoLaudo(vistoriaId), [vistoriaId]);
  const info = atual.dados;
  const [com, setCom] = useState<boolean | null>(null);
  const [qtd, setQtd] = useState('');
  const [local, setLocal] = useState('');
  const [motivo, setMotivo] = useState('');
  const [texto, setTexto] = useState('');
  const [senha, setSenha] = useState('');
  const [senha0, setSenha0] = useState('');
  useEffect(() => {
    let vivo = true;
    dados.senhaFechadura(vistoriaId).then((x) => { if (vivo) { setSenha(x); setSenha0(x); } }).catch(() => {});
    return () => { vivo = false; };
  }, [vistoriaId]);
  const [mexeu, setMexeu] = useState(false);
  const [salvando, setSalvando] = useState(false);
  useEffect(() => {
    if (!info) return;
    setCom(info.atual.com);
    setQtd(info.atual.quantidade > 0 ? String(info.atual.quantidade) : '');
    setLocal(info.atual.local);
    setMotivo(info.atual.motivo);
    setTexto(info.atual.texto ?? '');
  }, [info]);
  const mudar = <T,>(f: (v: T) => void) => (v: T) => { f(v); setMexeu(true); };

  async function gravar(valor: ChavesLaudo | null) {
    setSalvando(true);
    try {
      const r = await dados.alterarChaves(vistoriaId, valor);
      const mudouSenha = valor !== null && senha.trim() !== senha0;
      if (mudouSenha) await dados.salvarSenhaFechadura(vistoriaId, senha.trim());
      aviso(r.mudou ? 'Chaves salvas. Se o laudo já estava liberado, o PDF está sendo gerado de novo.' : mudouSenha ? 'Senha da fechadura salva.' : 'Nada mudou.');
      aoSalvar();
    } catch (e) {
      aviso(mensagemErro(e), true);
    } finally {
      setSalvando(false);
    }
  }
  const salvar = () => com !== null && gravar({ com, quantidade: com ? Math.max(0, parseInt(qtd, 10) || 0) : 0, local: com ? local.trim() : '', motivo: com ? '' : motivo.trim(), ...(com ? { texto: texto.trim() } : {}) });

  return (
    <Modal titulo="Chaves do laudo" aoFechar={aoFechar} sujo={mexeu}
      rodape={(
        <>
          {info?.propria && <button className="btn" disabled={salvando} onClick={() => gravar(null)} title="Desfaz a correção do painel e volta a valer o que o vistoriador gravou">Voltar ao que veio do app</button>}
          <span className="cresce" />
          <button className="btn" onClick={aoFechar}>Cancelar</button>
          <button className="btn btn-marinho" disabled={!mexeu || com === null || salvando} onClick={salvar}>{salvando ? 'Salvando…' : 'Salvar'}</button>
        </>
      )}>
      {atual.erro && !info ? <Erro erro={atual.erro} tentar={atual.recarregar} /> : !info ? <Carregando /> : (
        <div className="pilha" style={{ gap: 12 }}>
          <div>
            Hoje neste laudo: <b>{resumo(info.atual)}</b>{' '}
            {info.propria ? <span className="selo selo-laranja">corrigido no painel</span> : <span className="suave">(como veio do app)</span>}
            {info.propria && <div className="suave pequeno">O vistoriador gravou: {resumo(info.do_app)}.</div>}
          </div>
          <div className="campo">
            <span>O imóvel foi vistoriado</span>
            <div className="opcoes" role="group" aria-label="Com ou sem chaves">
              <button type="button" className="opcao" aria-pressed={com === true} onClick={() => mudar(setCom)(true)}>Com chaves</button>
              <button type="button" className="opcao" aria-pressed={com === false} onClick={() => mudar(setCom)(false)}>Sem chaves</button>
            </div>
          </div>
          {com === true && (
            <>
              <label className="campo">
                <span>Quantidade de chaves</span>
                <input className="entrada" style={{ maxWidth: 140 }} inputMode="numeric" value={qtd} onChange={(e) => mudar(setQtd)(e.target.value.replace(/\D/g, '').slice(0, 3))} placeholder="ex.: 4" />
              </label>
              <div className="campo">
                <span>Com quem estão as chaves</span>
                <div className="opcoes" role="group" aria-label="Com quem estão as chaves">
                  {LOCAIS_CHAVES.map((o) => <button key={o} type="button" className="opcao" aria-pressed={local === o} onClick={() => mudar(setLocal)(local === o ? '' : o)}>{o}</button>)}
                </div>
                <input className="entrada" style={{ marginTop: 8 }} maxLength={200} value={local} onChange={(e) => mudar(setLocal)(e.target.value)} placeholder="Ou escreva à vontade (ex.: com o zelador, no cofre)" />
              </div>
              <label className="campo">
                <span>Texto das chaves no laudo</span>
                <textarea className="entrada" rows={3} maxLength={600} value={texto} onChange={(e) => mudar(setTexto)(e.target.value)}
                  placeholder="Ex.: duas chaves tetra da porta social, três simples dos quartos e um controle do portão" />
                <span className="suave pequeno">Edite, complete ou reescreva à vontade: o que estiver aqui é o que sai no laudo, no lugar do texto que o vistoriador digitou. Vazio = só a quantidade.</span>
              </label>
            </>
          )}
          {com === false && (
            <div className="campo">
              <span>Motivo</span>
              <div className="opcoes" role="group" aria-label="Motivo de estar sem chaves">
                {MOTIVOS_SEM_CHAVES.map((o) => <button key={o} type="button" className="opcao" aria-pressed={motivo === o} onClick={() => mudar(setMotivo)(motivo === o ? '' : o)}>{o}</button>)}
              </div>
              <input className="entrada" style={{ marginTop: 8 }} maxLength={200} value={motivo} onChange={(e) => mudar(setMotivo)(e.target.value)} placeholder="Ou escreva à vontade" />
            </div>
          )}
          {com !== null && (
            <label className="campo">
              <span>Senha da fechadura eletrônica</span>
              <input className="entrada" style={{ maxWidth: 260 }} maxLength={60} autoComplete="off" value={senha} onChange={(e) => mudar(setSenha)(e.target.value)} placeholder="Só se houver fechadura com senha" />
              <span className="suave pequeno">Só a equipe Renova e a imobiliária veem. Não sai no laudo, no PDF nem nos links das partes.</span>
            </label>
          )}
          <div className="suave pequeno">
            Vale só para este laudo (PDF e versão web) e funciona em laudo antigo. As fotos das chaves continuam as que o
            vistoriador tirou. Se o laudo já está liberado, o PDF é gerado de novo.
          </div>
          <Historico vistoriaId={vistoriaId} campo="chaves" />
        </div>
      )}
    </Modal>
  );
}


/** Senha da fechadura eletrônica na tela da vistoria: equipe Renova e imobiliária; oculta até clicar. */
export function SenhaFechadura({ vistoriaId, versao }: { vistoriaId: string; versao?: unknown }) {
  const r = useCarregar(() => dados.senhaFechadura(vistoriaId).catch(() => ''), [vistoriaId, versao]);
  const [ver, setVer] = useState(false);
  if (!r.dados) return null;
  return (
    <button className="btn" onClick={() => setVer((v) => !v)} title="Senha da fechadura eletrônica. Só a equipe Renova e a imobiliária veem; não sai no laudo.">
      <Icone nome="cadeado" />Senha da fechadura: <b style={{ fontVariantNumeric: 'tabular-nums' }}>{ver ? r.dados : '••••'}</b>
    </button>
  );
}
