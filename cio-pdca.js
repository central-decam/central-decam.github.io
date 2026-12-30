/* Central DECAM · CIO / PDCA. Presentation and additive fields only. */
(function(root){
'use strict';
const PHASES=[
 {value:'1-Plan (Planejar)',letter:'P',name:'Planejar',en:'Plan',color:'#1763bb',tint:'#eaf2ff',desc:'Diagnosticar o desvio, estabelecer causa, indicador e meta.',deliver:'Plano com meta e responsável'},
 {value:'2-Do (Executar)',letter:'D',name:'Executar',en:'Do',color:'#b55b12',tint:'#fff1dc',desc:'Executar a intervenção definida e registrar evidências.',deliver:'Intervenção registrada'},
 {value:'3-Check (Verificar)',letter:'C',name:'Verificar',en:'Check',color:'#087a81',tint:'#e1f5f5',desc:'Medir o resultado após a ação e comparar com a meta.',deliver:'Resultado comparado à meta'},
 {value:'4-Act (Agir)',letter:'A',name:'Agir',en:'Act',color:'#25794e',tint:'#e8f5e9',desc:'Padronizar o que funcionou ou corrigir e reiniciar.',deliver:'Decisão e próxima tratativa'}
];
const e=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const present=v=>String(v??'').trim()!=='';
const phaseIndex=r=>Math.max(0,PHASES.findIndex(p=>p.value===r.pdca));
const isOpen=(r,col)=>col==='cioCases'?r.status!=='Encerrado'&&r.status!=='Cancelada':r.status!=='Concluída'&&r.status!=='Cancelada';
const val=v=>{if(!present(v))return null;const s=String(v).trim().replace(',','.');if(!/^[+-]?(?:\d+(?:\.\d+)?|\.\d+)$/.test(s))return null;const n=Number(s);return Number.isFinite(n)?n:null;};
const fmt=n=>n===null?'—':n.toLocaleString('pt-BR',{maximumFractionDigits:3});
const date=v=>/^\d{4}-\d{2}-\d{2}$/.test(v||'')?v.split('-').reverse().join('/'):'A definir';
const direction=r=>r.direction==='Maior é melhor'||r.direction==='Menor é melhor';
function measurement(r){
 const base=val(r.baseline),goal=val(r.target),actual=val(r.actual);
 const valid=direction(r)&&goal!==null&&actual!==null;
 const met=valid?(r.direction==='Maior é melhor'?actual>=goal:actual<=goal):null;
 let progress=null;
 if(valid&&base!==null&&base!==goal&&((r.direction==='Maior é melhor'&&goal>base)||(r.direction==='Menor é melhor'&&goal<base)))progress=Math.max(0,Math.min(100,Math.round((actual-base)/(goal-base)*100)));
 return {base,goal,actual,met,progress};
}
function checklist(r){
 const m=measurement(r);
 return [
  [['Operação',present(r.operation)],['Indicador',present(r.indicator)],['Diagnóstico',present(r.diagnosis)],['Causa raiz',present(r.rootCause)],['Responsável',present(r.instructor)],['Prazo da intervenção',present(r.dueDate)],['Valor inicial',m.base!==null],['Meta numérica',m.goal!==null],['Unidade de medida',present(r.unit)],['Sentido da meta',direction(r)]],
  [['Intervenção',present(r.intervention)],['Evidência da execução',present(r.executionEvidence)]],
  [['Resultado medido',m.actual!==null],['Data da verificação',present(r.checkDate)],['Evidência / fonte da verificação',present(r.checkEvidence)],['Conclusão da verificação',present(r.result)]],
  [['Decisão',present(r.decision)],['Padronização ou nova tratativa',present(r.standard)]]
 ];
}
const missing=(r,upto)=>checklist(r).slice(0,upto+1).flat().filter(x=>!x[1]).map(x=>x[0]);
function prepareCase(old,payload,now){
 const next={...(old||{}),...payload};
 const previous=old?phaseIndex(old):0, after=phaseIndex(next);
 if(old&&after<previous&&!(previous===3&&after===0))throw Error('Use o ciclo completo: avance uma fase por vez ou reabra a partir de Agir.');
 if(after>previous+1)throw Error('Avance uma fase por vez para manter a trilha PDCA.');
 if(after>previous){const absent=missing(next,after-1);if(absent.length)throw Error('Antes de avançar, preencha: '+absent.join(', ')+'.');}
 if(next.status==='Encerrado'&&(!old||old.status!=='Encerrado')){
  if(after!==3)throw Error('Encerre o caso na fase Agir.');
  const absent=missing(next,3);if(absent.length)throw Error('Antes de encerrar, preencha: '+absent.join(', ')+'.');
  if(next.decision!=='Padronizar')throw Error('Para corrigir ou reavaliar, reabra o ciclo em vez de encerrar.');
 }
 if(old&&after<previous){
  if(!present(next.standard))throw Error('Registre a nova tratativa no campo Padronização / nova tratativa antes de reabrir.');
  const snapshot={when:now,from:old.pdca,to:next.pdca,reason:next.standard,baseline:old.baseline??'',target:old.target??'',actual:old.actual??'',unit:old.unit??'',direction:old.direction??'',checkDate:old.checkDate??'',checkEvidence:old.checkEvidence??'',result:old.result??'',decision:old.decision??'',standard:old.standard??'',diagnosis:old.diagnosis??'',rootCause:old.rootCause??'',intervention:old.intervention??'',executionEvidence:old.executionEvidence??''};
  return {...payload,cycleHistory:[...(Array.isArray(old.cycleHistory)?old.cycleHistory:[]),snapshot],status:'Em andamento',actual:'',checkDate:'',checkEvidence:'',result:'',decision:'',executionEvidence:''};
 }
 if(old&&after!==previous){return {...payload,phaseHistory:[...(Array.isArray(old.phaseHistory)?old.phaseHistory:[]),{when:now,from:PHASES[previous].value,to:PHASES[after].value}]};}
 return payload;
}
let view={search:'',phase:'all',status:'open',kind:'all',selected:null,area:'all',tab:'work'};
const pill=(r)=>{const p=PHASES[phaseIndex(r)];return '<span class="pd-pill" style="--phase:'+p.color+';--tint:'+p.tint+'">'+p.letter+' · '+p.name+'</span>';};
const badge=(value,kind='')=>'<span class="pd-badge '+e(kind)+'">'+e(value)+'</span>';
const itemTitle=(r,col)=>col==='cioCases'?r.indicator||r.operation||'Caso sem indicador':r.title||'Ação sem título';
const safeId=r=>e(r.id);
const button=(col,id,txt='Editar')=>'<button type="button" class="btn sm" data-edit="'+col+'" data-id="'+e(id)+'">'+txt+'</button>';
const add=(col,txt)=>'<button type="button" class="btn sm primary" data-add="'+col+'">'+txt+'</button>';
const phaseStyle=p=>'--phase:'+p.color+';--tint:'+p.tint;
const stat=(label,n,sub,cls='')=>'<div class="pd-stat '+cls+'"><span>'+e(label)+'</span><strong>'+e(n)+'</strong><small>'+e(sub)+'</small></div>';
function card(r,col,ctx){
 const m=measurement(r),p=PHASES[phaseIndex(r)],overdue=isOpen(r,col)&&present(r.dueDate)&&r.dueDate<ctx.today;
 const owner=col==='cioCases'?r.instructor:r.owner;
 const context=col==='cioCases'?r.operation||'Operação não definida':r.area||'Área não definida';
 const linked=col==='cioCases'?ctx.actions.filter(a=>a.caseId===r.id):[];
 return '<article class="pd-item" style="'+phaseStyle(p)+'"><div class="pd-item-top">'+pill(r)+badge(r.status||'Aberta',overdue?'danger':'')+(col==='cioCases'&&r.priority?badge(r.priority,r.priority==='Crítica'?'danger':''):'')+'</div><button class="pd-item-title" type="button" data-pdca-detail="'+col+':'+safeId(r)+'">'+e(itemTitle(r,col))+'</button><p class="pd-context">'+e(context)+(col==='cioCases'&&r.subject?' · '+e(r.subject):'')+'</p><div class="pd-meta"><span>Responsável <b>'+e(owner||'A definir')+'</b></span><span>Prazo <b class="'+(overdue?'pd-late':'')+'">'+date(r.dueDate)+(overdue?' · Vencido':'')+'</b></span></div>'+(col==='cioCases'?'<div class="pd-meter"><span>Meta '+e(fmt(m.goal))+' '+e(r.unit||'')+'</span><span>Atual '+e(fmt(m.actual))+'</span></div><div class="pd-bar"><i style="width:'+(m.progress??0)+'%;background:'+p.color+'"></i></div><small class="pd-measure-note">'+e(m.met===null?'Sem medição comparável':m.met?'Meta atingida':'Meta ainda não atingida')+' · '+linked.length+' ação(ões)</small>':'<small class="pd-measure-note">'+e(r.efficacy||'Não avaliada')+(r.caseId?' · Vinculada ao caso '+e(r.caseId):'')+'</small>')+'<div class="pd-item-actions">'+button(col,r.id)+'<button type="button" class="btn sm" data-pdca-detail="'+col+':'+safeId(r)+'">Ver detalhes →</button></div></article>';
}
function info(label,value){return '<div class="pd-info"><span>'+e(label)+'</span><p>'+e(present(value)?value:'Não registrado')+'</p></div>';}
function detail(r,col,ctx){
 const p=PHASES[phaseIndex(r)],i=phaseIndex(r),m=measurement(r),isCase=col==='cioCases';const checks=checklist(r);
 const links=isCase?ctx.actions.filter(a=>a.caseId===r.id):[];
 const advance=i<3&&isOpen(r,col);
 const linkedCase=!isCase&&ctx.cases.find(c=>c.id===r.caseId);
 let html='<section class="pd-detail" id="pdca-detail"><div class="pd-detail-head"><div>'+pill(r)+'<h3>'+e(itemTitle(r,col))+'</h3><small>'+e(r.id)+' · '+e(isCase?r.operation||'':r.area||'')+'</small></div><div class="pd-controls">'+button(col,r.id,'Editar registro')+'<button type="button" class="btn sm" data-pdca-close>Fechar</button></div></div>';
 if(isCase){
  html+='<div class="pd-score"><div><span>Valor inicial</span><strong>'+fmt(m.base)+' '+e(r.unit||'')+'</strong></div><div><span>Meta</span><strong>'+fmt(m.goal)+' '+e(r.unit||'')+'</strong></div><div><span>Resultado</span><strong>'+fmt(m.actual)+' '+e(r.unit||'')+'</strong></div><div><span>Conclusão objetiva</span><strong class="'+(m.met===false?'pd-late':'')+'">'+(m.met===null?'A medir':m.met?'Atingida':'Não atingida')+'</strong></div></div>';
  html+='<div class="pd-guides">'+PHASES.map((ph,j)=>'<div class="pd-guide" style="'+phaseStyle(ph)+'"><div class="pd-guide-title"><span>'+ph.letter+'</span><b>'+ph.name+'</b><small>'+checks[j].filter(x=>x[1]).length+'/'+checks[j].length+'</small></div>'+checks[j].map(x=>'<div class="pd-check '+(x[1]?'complete':'')+'"><i>'+ (x[1]?'✓':'○') +'</i>'+e(x[0])+'</div>').join('')+'</div>').join('')+'</div>';
  html+='<div class="pd-record-grid">'+info('Diagnóstico',r.diagnosis)+info('Causa raiz / 5 porquês',r.rootCause)+info('Intervenção',r.intervention)+info('Evidência da execução',r.executionEvidence)+info('Verificação · '+date(r.checkDate),r.checkEvidence)+info('Resultado da análise',r.result)+info('Decisão',r.decision)+info('Padronização / nova tratativa',r.standard)+'</div>';
  html+='<div class="pd-link-head"><h4>Ações vinculadas · '+links.length+'</h4><button type="button" class="btn sm primary" data-pdca-link="'+safeId(r)+'">+ Ação vinculada</button></div>'+(links.length?links.map(a=>'<div class="pd-linked"><div><b>'+e(a.title)+'</b><small>'+e(a.owner||'A definir')+' · '+date(a.dueDate)+'</small></div>'+badge(a.status||'Aberta')+button('cioActions',a.id)+'</div>').join(''):'<p class="pd-muted">Vincule as intervenções e responsáveis a este caso.</p>');
  const history=Array.isArray(r.cycleHistory)?r.cycleHistory:[];
  const phaseHistory=Array.isArray(r.phaseHistory)?r.phaseHistory:[];
  if(phaseHistory.length)html+='<details class="pd-history"><summary>Histórico de avanço ('+phaseHistory.length+')</summary>'+phaseHistory.slice().reverse().map(h=>'<div class="pd-old-cycle">'+e(String(h.when||'').slice(0,10))+' · '+e(h.from)+' → '+e(h.to)+'</div>').join('')+'</details>';
  if(history.length)html+='<details class="pd-history"><summary>Ciclos anteriores ('+history.length+')</summary>'+history.slice().reverse().map(h=>'<div class="pd-old-cycle"><b>'+e(String(h.when||'').slice(0,10))+' · '+e(h.decision||'Reabertura')+'</b><p>'+e(h.reason||'')+'</p><small>Inicial '+e(h.baseline||'—')+' · Meta '+e(h.target||'—')+' · Resultado '+e(h.actual||'—')+' '+e(h.unit||'')+'</small><p>'+e(h.result||'')+'</p><p>'+e(h.checkEvidence||'')+'</p></div>').join('')+'</details>';
  if(advance){const absent=missing(r,i);html+='<div class="pd-next"><div><strong>Próxima etapa: '+PHASES[i+1].name+'</strong><p>'+e(absent.length?'Falta registrar: '+absent.join(', '):'Os registros necessários estão completos.')+'</p></div><button type="button" class="btn primary" data-pdca-advance="'+col+':'+safeId(r)+'" '+(absent.length?'disabled':'')+'>Avançar etapa →</button></div>';}
  if(i===3&&isOpen(r,col))html+='<div class="pd-next"><div><strong>Decisão do ciclo</strong><p>Edite o caso para padronizar e encerrar ou registre a tratativa e reabra. Os resultados anteriores ficam no histórico.</p></div><button type="button" class="btn" data-pdca-reopen="'+safeId(r)+'">↻ Reabrir ciclo</button></div>';
 }else{
  html+='<div class="pd-record-grid">'+info('Responsável',r.owner)+info('Prazo',date(r.dueDate))+info('Por quê',r.reason)+info('Onde',r.location)+info('Como',r.method)+info('Custo previsto',r.cost)+info('Observações / evidência',r.notes)+info('Eficácia',r.efficacy)+info('Caso vinculado',linkedCase?itemTitle(linkedCase,'cioCases'):r.caseId)+'</div>';
  if(advance)html+='<div class="pd-next"><div><strong>Próxima etapa: '+PHASES[i+1].name+'</strong><p>Registre as evidências e acompanhe a eficácia da ação.</p></div><button type="button" class="btn primary" data-pdca-advance="'+col+':'+safeId(r)+'">Avançar etapa →</button></div>';
 }
 return html+'</section>';
}
function render(cio,ctx){
 const actions=cio.actions||[],cases=cio.cases||[],meetings=cio.meetings||[];ctx={...ctx,actions,cases};
 const rows=[...cases.map(r=>({r,col:'cioCases'})),...actions.map(r=>({r,col:'cioActions'}))];
 const active=rows.filter(x=>isOpen(x.r,x.col)),overdue=active.filter(x=>x.r.dueDate&&x.r.dueDate<ctx.today),noDate=active.filter(x=>!x.r.dueDate),check=active.filter(x=>phaseIndex(x.r)===2),closed=cases.filter(c=>c.status==='Encerrado'),measured=cases.filter(c=>measurement(c).met!==null),met=measured.filter(c=>measurement(c).met);
 const next=meetings.filter(m=>m.status!=='Cancelada'&&m.status!=='Realizada'&&m.date>=ctx.today).sort((a,b)=>String(a.date).localeCompare(String(b.date)))[0];
 const has=(x)=>{const r=x.r;return (view.status==='all'||(view.status==='open'?isOpen(r,x.col):view.status==='late'?isOpen(r,x.col)&&r.dueDate&&r.dueDate<ctx.today:!isOpen(r,x.col)))&&(view.kind==='all'||view.kind===x.col)&&(view.phase==='all'||phaseIndex(r)===Number(view.phase))&&(view.area==='all'||(x.col==='cioCases'?r.operation:r.area)===view.area)&&(!view.search||[itemTitle(r,x.col),r.operation,r.subject,r.owner,r.instructor,r.area,r.id].some(t=>String(t||'').toLowerCase().includes(view.search.toLowerCase())));};
 const filtered=rows.filter(has),areas=[...new Set(rows.map(x=>x.col==='cioCases'?x.r.operation:x.r.area).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'pt-BR'));
 const selected=rows.find(x=>view.selected===x.col+':'+x.r.id);
 const phaseCounts=PHASES.map((_,i)=>active.filter(x=>phaseIndex(x.r)===i).length);
 const aClosed=actions.filter(a=>a.status==='Concluída'),aEvaluated=aClosed.filter(a=>present(a.efficacy)&&a.efficacy!=='Não avaliada');
 const withDeadline=actions.filter(a=>isOpen(a,'cioActions')&&a.dueDate),onTime=withDeadline.filter(a=>a.dueDate>=ctx.today),recovered=aEvaluated.filter(a=>a.efficacy==='Recuperado'),recurrence=aEvaluated.filter(a=>a.efficacy==='Reincidência');
 const percent=(a,b)=>b?Math.round(100*a/b)+'%':'—';
 let h='<div class="space-y pdca-shell"><section class="pd-hero"><div class="pd-hero-copy"><span class="pd-kicker">CIO · COMITÊ DE INTELIGÊNCIA OPERACIONAL</span><h2>Melhoria contínua,<br><em>com evidência.</em></h2><p>Um ciclo vivo de diagnóstico, intervenção, verificação e padronização. Transforme os desvios operacionais em planos com responsável, prazo e resultado.</p><div class="pd-controls">'+add('cioCases','+ Novo caso')+add('cioActions','+ Nova ação')+'</div></div><div class="pd-hero-side"><span>PRÓXIMA REUNIÃO</span><strong>'+date(next?.date)+'</strong><small>'+e(next?.place||'Sem reunião futura cadastrada')+'</small><div class="pd-hero-line"></div><span>SEGURANÇA E CONFORMIDADE</span><small>Prevalecem sobre metas de economia.</small></div></section>';
 h+='<div class="pd-stats">'+stat('Itens ativos',active.length,cases.filter(c=>isOpen(c,'cioCases')).length+' casos · '+actions.filter(a=>isOpen(a,'cioActions')).length+' ações')+stat('Prazos vencidos',overdue.length,noDate.length+' ativos sem prazo',overdue.length?'warn':'')+stat('Em verificação',check.length,'Casos e ações na fase Check')+stat('Metas atingidas',percent(met.length,measured.length),met.length+' de '+measured.length+' casos com medição')+'</div>';
 h+='<section class="pd-panel"><div class="pd-section-head"><div><h3>O ciclo de melhoria</h3><p>Clique em uma etapa para filtrar o trabalho ativo.</p></div><button type="button" class="btn sm '+(view.phase==='all'?'primary':'')+'" data-pdca-phase="all">Todas as fases</button></div><div class="pd-cycle">'+PHASES.map((p,i)=>'<button type="button" class="pd-phase '+(view.phase===String(i)?'selected':'')+'" style="'+phaseStyle(p)+'" data-pdca-phase="'+i+'" aria-pressed="'+(view.phase===String(i))+'"><div class="pd-phase-top"><span class="pd-phase-letter">'+p.letter+'</span><div><small>'+p.en+'</small><strong>'+p.name+'</strong></div><b>'+phaseCounts[i]+'</b></div><p>'+p.desc+'</p><div class="pd-phase-deliver">'+p.deliver+'</div></button>').join('')+'</div><div class="pd-cycle-track">'+PHASES.map((p,i)=>'<i title="'+p.name+': '+phaseCounts[i]+'" style="flex:'+(active.length?phaseCounts[i]:1)+';background:'+p.color+'"></i>').join('')+'</div><div class="pd-cycle-note"><span>↻ Após Agir, o próximo ciclo começa com o aprendizado registrado.</span><span>'+closed.length+' casos encerrados · '+percent(aEvaluated.length,aClosed.length)+' ações concluídas com eficácia avaliada</span></div></section>';
 h+='<details class="pd-panel pd-governance"><summary>Indicadores de governança do CIO <span>Ver metas do procedimento</span></summary><div class="pd-stats">'+stat('Ações abertas no prazo',percent(onTime.length,withDeadline.length),'Referência ≥ 95% · abertas com prazo')+stat('Eficácia avaliada',percent(aEvaluated.length,aClosed.length),'Referência 100% das concluídas')+stat('Recuperação',percent(recovered.length,aEvaluated.length),'Referência ≥ 80% das avaliadas')+stat('Reincidência',percent(recurrence.length,aEvaluated.length),'Referência ≤ 15% das avaliadas')+'</div></details>';
 h+='<section class="pd-panel"><div class="pd-section-head"><div><h3>Prioridades para a próxima reunião</h3><p>Itens vencidos, sem prazo ou com verificação pendente. Dados da carteira atual.</p></div></div><div class="pd-priority">'+[['Vencidos',overdue,'late'],['Sem prazo',noDate,'nodate'],['Verificação',check,'check']].map(([label,list,k])=>'<div class="pd-priority-col"><h4>'+label+' <span>'+list.length+'</span></h4>'+(list.length?list.slice(0,4).map(x=>'<button type="button" data-pdca-detail="'+x.col+':'+safeId(x.r)+'"><b>'+e(itemTitle(x.r,x.col))+'</b><small>'+e(x.col==='cioCases'?x.r.operation||'':x.r.owner||'A definir')+' · '+date(x.r.dueDate)+'</small></button>').join(''):'<p>Nenhum item nesta situação.</p>')+'</div>').join('')+'</div></section>';
 h+='<section class="pd-panel" id="pdca-work"><div class="pd-section-head"><div><h3>Carteira de melhoria</h3><p>Casos priorizados e ações, organizados por fase.</p></div><div class="pd-controls"><button type="button" class="btn sm" data-pdca-export>CSV da carteira</button>'+add('cioCases','+ Caso')+add('cioActions','+ Ação')+'</div></div><div class="pd-filter"><label>Pesquisar<input class="input" id="pdca-search" value="'+e(view.search)+'" placeholder="Indicador, operação ou responsável"></label><label>Tipo<select class="select" data-pdca-filter="kind">'+[['all','Todos'],['cioCases','Casos'],['cioActions','Ações']].map(([v,l])=>'<option value="'+v+'" '+(view.kind===v?'selected':'')+'>'+l+'</option>').join('')+'</select></label><label>Situação<select class="select" data-pdca-filter="status">'+[['open','Ativos'],['late','Vencidos'],['closed','Encerrados / cancelados'],['all','Todos']].map(([v,l])=>'<option value="'+v+'" '+(view.status===v?'selected':'')+'>'+l+'</option>').join('')+'</select></label><label>Área / operação<select class="select" data-pdca-filter="area"><option value="all">Todas</option>'+areas.map(a=>'<option value="'+e(a)+'" '+(view.area===a?'selected':'')+'>'+e(a)+'</option>').join('')+'</select></label><button type="button" class="btn sm" data-pdca-reset>Limpar</button></div><div class="pd-list-caption">'+filtered.length+' de '+rows.length+' registros'+(view.phase==='all'?'':' · '+PHASES[Number(view.phase)].name)+'</div>'+(selected?detail(selected.r,selected.col,ctx):'')+'<div class="pd-board">'+PHASES.map((p,i)=>{const records=filtered.filter(x=>phaseIndex(x.r)===i);return '<div class="pd-lane" style="'+phaseStyle(p)+'"><div class="pd-lane-head"><span>'+p.letter+'</span><h4>'+p.name+'</h4><b>'+records.length+'</b></div><div class="pd-lane-items">'+(records.length?records.map(x=>card(x.r,x.col,ctx)).join(''):'<div class="pd-empty">Nenhum registro neste filtro.</div>')+'</div></div>';}).join('')+'</div></section>';
 h+='<section class="pd-panel"><div class="pd-section-head"><div><h3>Reuniões e atas</h3><p>Ações anteriores · indicadores · diagnóstico · intervenções · responsáveis e prazos</p></div>'+add('cioMeetings','+ Reunião')+'</div><div class="tbl-wrap"><table class="compact"><thead><tr><th>Data</th><th>Local</th><th>Pauta</th><th>Decisões</th><th>Presença</th><th>Status</th><th>Ações</th></tr></thead><tbody>'+meetings.slice().sort((a,b)=>String(b.date).localeCompare(String(a.date))).map(m=>'<tr><td>'+date(m.date)+'</td><td>'+e(m.place||'—')+'</td><td>'+e(m.agenda||'—')+'</td><td>'+e(m.decisions||'—')+'</td><td>'+e(m.participants||'—')+'</td><td>'+badge(m.status||'Agendada')+'</td><td>'+button('cioMeetings',m.id)+'</td></tr>').join('')+'</tbody></table></div></section>';
 h+='<section class="pd-panel"><div class="pd-section-head"><div><h3>Membros e áreas</h3><p>Composição do procedimento (REV00, em validação).</p></div></div><div class="pd-members">'+(ctx.members||[]).map(m=>'<div><span>'+e(String(m[0]).split(' ').slice(0,2).map(x=>x[0]).join(''))+'</span><div><b>'+e(m[0])+'</b><small>'+e(m[1])+'</small></div></div>').join('')+'</div></section></div>';
 return h;
}
function bind(app,ctx){
 const redraw=(focus)=>{ctx.render();if(focus){const input=document.getElementById('pdca-search');input?.focus();input?.setSelectionRange(focus[0],focus[1]);}};
 const listen=(s,event,fn)=>app.querySelectorAll(s).forEach(el=>el.addEventListener(event,()=>fn(el)));
 listen('[data-pdca-phase]','click',el=>{view.phase=el.dataset.pdcaPhase;redraw();});
 listen('[data-pdca-filter]','change',el=>{view[el.dataset.pdcaFilter]=el.value;redraw();});
 listen('#pdca-search','input',el=>{view.search=el.value;redraw([el.selectionStart,el.selectionEnd]);});
 listen('[data-pdca-reset]','click',()=>{view={search:'',phase:'all',status:'open',kind:'all',selected:null,area:'all'};redraw();});
 listen('[data-pdca-detail]','click',el=>{view.selected=el.dataset.pdcaDetail;redraw();document.getElementById('pdca-detail')?.scrollIntoView({block:'start',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});});
 listen('[data-pdca-close]','click',()=>{view.selected=null;redraw();});
 listen('[data-pdca-link]','click',el=>{ctx.openModal('cioActions',null);const input=document.querySelector('#modalForm [name="caseId"]');if(input)input.value=el.dataset.pdcaLink;});
 async function patch(el,col,id,body){el.disabled=true;try{await ctx.api('api/'+col+'/'+encodeURIComponent(id),{method:'PATCH',body:JSON.stringify(body)});ctx.toast('Ciclo atualizado.');await ctx.loadState();}catch(err){ctx.toast(err.message);el.disabled=false;}}
 listen('[data-pdca-advance]','click',el=>{const [col,id]=el.dataset.pdcaAdvance.split(':');const r=(col==='cioCases'?ctx.cio.cases:ctx.cio.actions).find(x=>x.id===id);if(!r||phaseIndex(r)>=3)return;patch(el,col,id,{pdca:PHASES[phaseIndex(r)+1].value});});
 listen('[data-pdca-reopen]','click',el=>{if(!confirm('Reabrir o caso? A verificação anterior será arquivada no histórico e os campos de evidência e medição do novo ciclo ficarão em branco.'))return;patch(el,'cioCases',el.dataset.pdcaReopen,{pdca:PHASES[0].value});});
 listen('[data-pdca-export]','click',()=>{const quote=v=>{let s=String(v??'');if(/^[\s]*[=+@-]/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"';};const header=['Tipo','ID','Título','Área / operação','Responsável','Prazo','Status','PDCA','Indicador','Unidade','Inicial','Meta','Resultado','Decisão','Caso vinculado'];const lines=[header,...ctx.cio.cases.map(c=>['Caso',c.id,c.indicator,c.operation,c.instructor,c.dueDate,c.status,c.pdca,c.indicator,c.unit,c.baseline,c.target,c.actual,c.decision,'']),...ctx.cio.actions.map(a=>['Ação',a.id,a.title,a.area,a.owner,a.dueDate,a.status,a.pdca,'','','','','',a.efficacy,a.caseId])];ctx.baixar('cio-pdca-'+ctx.today+'.csv','\ufeff'+lines.map(l=>l.map(quote).join(';')).join('\r\n'),'text/csv;charset=utf-8');});
}
root.DecamPDCA={render,bind,prepareCase,measurement,checklist,missing,phaseIndex,PHASES};
})(typeof window!=='undefined'?window:globalThis);
