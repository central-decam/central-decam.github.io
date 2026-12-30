/* Central DECAM · Interface operacional 2027. No database or calculation writes. */
(function(root){
'use strict';
const e=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const rows=(s,k)=>Array.isArray(s?.[k])?s[k]:[];
const number=n=>Number.isFinite(n)?n.toLocaleString('pt-BR'):'—';
const date=v=>/^\d{4}-\d{2}-\d{2}$/.test(v||'')?v.split('-').reverse().join('/'):'A definir';
const svg={
 overview:'<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
 demands:'<path d="m9 11 3 3 9-9"/><path d="M20 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/>',
 equipe:'<circle cx="9" cy="8" r="3.5"/><path d="M3 20c0-4 3-6 6-6s6 2 6 6M16 5a3 3 0 0 1 0 6m1 3c3 0 5 2 5 6"/>',
 ferias:'<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18m-11 5 2 2 4-4"/>',
 remuneracao:'<path d="M12 2v20m5-15H9a3 3 0 0 0 0 6h6a3 3 0 0 1 0 6H7"/>',
 projects:'<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><path d="M8 12h8m-8 4h5"/>',
 cio:'<path d="M20 7a9 9 0 1 0 1 8M20 3v5h-5M9 12l2 2 4-5"/>',
 clock:'<circle cx="12" cy="12" r="9"/><path d="M12 6v6l4 2"/>',
 flag:'<path d="M5 21V4h13l-3 4 3 4H5"/>',
 alert:'<path d="M12 3 2 20h20L12 3zM12 9v4m0 3h.01"/>',
 check:'<circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/>',
 truck:'<path d="M2 5h12v12H2zM14 10h4l4 4v3h-8M7 17v2m11-2v2"/><circle cx="7" cy="18" r="2"/><circle cx="18" cy="18" r="2"/>'
};
const icon=k=>'<svg class="dx-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+(svg[k]||svg.overview)+'</svg>';
function stat(label,n,detail,k='overview',tone='',action=''){
 const tag=action?'button':'div';
 return '<'+tag+' '+(action?'type="button" data-goto="'+e(action)+'"':'')+' class="dx-stat '+e(tone)+'"><span class="dx-stat-icon">'+icon(k)+'</span><div><span class="dx-stat-label">'+e(label)+'</span><strong>'+e(n)+'</strong><small>'+e(detail)+'</small></div>'+(action?'<span class="dx-stat-arrow" aria-hidden="true">↗</span>':'')+'</'+tag+'>';
}
function btn(label,attr,value,primary=false){return '<button type="button" class="dx-button '+(primary?'dx-primary':'')+'" '+attr+'="'+e(value)+'">'+e(label)+' <span aria-hidden="true">↗</span></button>';}
function hero(tab,title,desc,actions,side){
 return '<section class="dx-hero dx-hero-'+tab+'" aria-label="'+e(title)+'"><div class="dx-hero-content"><div class="dx-hero-brand">'+icon(tab)+'<span>Central DECAM</span><i></i><span>Plano Integrado 2027</span></div><h2>'+title+'</h2><p>'+e(desc)+'</p>'+(actions?'<div class="dx-hero-actions">'+actions+'</div>':'')+'</div><div class="dx-hero-side">'+side+'</div></section>';
}
const side=(label,value,description)=>'<div class="dx-hero-insight"><span>'+e(label)+'</span><strong>'+e(value)+'</strong><small>'+e(description)+'</small></div>';
const isClosed=x=>x.status==='Concluído'||x.status==='Cancelado';
function overview(s,m,can,td){
 const instructors=rows(s,'instructors'),active=instructors.filter(i=>i.type==='Especialista DECAM'&&i.status!=='Inativo');
 const logged=new Set(rows(s,'teamDays').filter(d=>d.date===td&&active.some(i=>i.name===d.instructor)).map(d=>d.instructor)).size;
 const acts=btn('Agenda da equipe','data-goto','equipe',true)+btn('Demandas','data-goto','demands')+(can('cio')?btn('CIO / PDCA','data-goto','cio'):'');
 return hero('overview','Inteligência que move<br><em>a operação.</em>','Acompanhe o dia da equipe, prioridades e projetos da Central em um só lugar.',acts,side('AGENDA DE HOJE',number(logged)+' / '+number(active.length),'Especialistas com lançamento registrado')+side('DEMANDAS ABERTAS',number(m.openD.length),number(m.overdueD.length)+' vencidas · '+date(td)))+
 '<div class="dx-stats">'+stat('Demandas abertas',number(m.openD.length),'Carteira atual','demands','','demands')+stat('Prazo vencido',number(m.overdueD.length),'Demandas que exigem atenção','alert',m.overdueD.length?'warning':'','demands')+stat('Instrutores cadastrados',number(instructors.length),number(active.length)+' especialistas ativos','equipe','','equipe-cadastro')+stat('Projetos cadastrados',number(rows(s,'projects').length),'Portfólio do plano integrado','projects','','projects')+'</div>';
}
function page(tab,s,m,td,admin,month){
 const ins=rows(s,'instructors'),specialists=ins.filter(i=>i.type==='Especialista DECAM'&&i.status!=='Inativo');
 const planned=ins.filter(i=>String(i.vacation||'').trim()),confirmed=planned.filter(i=>i.vacationConfirmed==='Sim');
 let h='',stats='';
 if(tab==='demands'){
  h=hero(tab,'Demandas sob<br><em>controle.</em>','Organize solicitações por status, próxima ação, responsável e prazo.',btn('Nova demanda','data-add','demands',true),side('ATENÇÃO IMEDIATA',number(m.overdueD.length),number(m.dueTodayD.length)+' vencendo hoje'));
  stats=stat('Abertas',number(m.openD.length),'Demandas em tratamento','demands')+stat('Vencidas',number(m.overdueD.length),'Prazo excedido','alert',m.overdueD.length?'warning':'')+stat('Aguardando áreas',number(m.waitingD.length),'Dependência de terceiros','clock')+stat('Concluídas',number(m.closedD.length),'Histórico de resolução','check');
 }else if(tab==='equipe'){
  const today=rows(s,'teamDays').filter(d=>d.date===td&&specialists.some(i=>i.name===d.instructor));
  const logged=new Set(today.map(d=>d.instructor)).size,monthLogs=rows(s,'teamDays').filter(d=>String(d.date||'').startsWith(month||td.slice(0,7))&&specialists.some(i=>i.name===d.instructor)).length;
  h=hero(tab,'Pessoas em campo.<br><em>Operação conectada.</em>','Agenda dos especialistas, programação e cadastro de instrutores.',btn('Ver agenda mensal','data-dx-equipe','agenda',true)+btn('Cadastro de instrutores','data-dx-equipe','cadastro'),side('ESPECIALISTAS ATIVOS',number(specialists.length),number(logged)+' com atividade registrada hoje'));
  stats=stat('Especialistas ativos',number(specialists.length),'Equipe corporativa','equipe')+stat('Com atividade hoje',number(logged),date(td),'check')+stat('Lançamentos no mês',number(monthLogs),month||td.slice(0,7),'ferias')+stat('Total cadastrados',number(ins.length),'Inclui todos os tipos','equipe');
 }else if(tab==='ferias'){
  h=hero(tab,'Planeje a cobertura.<br><em>Antecipe as férias.</em>','Consulte as programações registradas, confirme períodos e organize o apoio entre operações.',btn('Cadastro de instrutores','data-goto','equipe-cadastro',true),side('FÉRIAS CONFIRMADAS',number(confirmed.length),number(planned.length)+' instrutores com período informado'));
  stats=stat('Com programação',number(planned.length),'Registros com férias informadas','ferias')+stat('Confirmadas',number(confirmed.length),'Período confirmado','check')+stat('A confirmar',number(planned.length-confirmed.length),'Período informado sem confirmação','clock','warning')+stat('Sem programação',number(ins.length-planned.length),'Sem período informado','flag');
 }else if(tab==='projects'){
  const ps=rows(s,'projects'),open=ps.filter(p=>!isClosed(p)),complete=ps.filter(p=>p.status==='Concluído'),late=open.filter(p=>p.targetDate&&p.targetDate<td);
  h=hero(tab,'O plano ganha<br><em>forma e direção.</em>','Acompanhe frentes estratégicas, próximos marcos, responsáveis, dependências e aprovações.',btn('Nova frente','data-add','projects',true),side('PORTFÓLIO 2027',number(ps.length),number(open.length)+' frentes em aberto'));
  stats=stat('Frentes cadastradas',number(ps.length),'Plano integrado','projects')+stat('Em aberto',number(open.length),'Não concluídas nem canceladas','flag')+stat('Data ultrapassada',number(late.length),'Frentes abertas com data vencida','alert',late.length?'warning':'')+stat('Concluídas',number(complete.length),'Status cadastrado','check');
 }else if(tab==='remuneracao'&&admin){
  h=hero(tab,'Fechamento com<br><em>precisão e clareza.</em>','Consulte a competência, os resultados individuais e as particularidades de cada filial. As fórmulas continuam vinculadas à base de remuneração.', '',side('ACESSO RESTRITO','RV','Dados privados · base e cálculos preservados'));
 }
 return h+(stats?'<div class="dx-stats">'+stats+'</div>':'');
}
function projectCards(projects,today,safeHref,statusTone){
 const counts={};projects.forEach(p=>{const st=p.status||'Sem status';counts[st]=(counts[st]||0)+1;});
 return '<section class="dx-section"><div class="dx-section-header"><div><h3>Portfólio em acompanhamento</h3><p>Frentes cadastradas e próximos marcos.</p></div><button type="button" class="btn primary" data-add="projects">+ Nova frente</button></div><div class="dx-project-status">'+Object.entries(counts).map(([status,n])=>'<span class="pill '+e(statusTone(status))+'">'+e(status)+' · '+n+'</span>').join('')+'</div><div class="dx-project-grid">'+(projects.length?projects.map(p=>{const late=!isClosed(p)&&p.targetDate&&p.targetDate<today,access=safeHref(p.fluigUrl);return '<article class="dx-project-card"><div class="dx-project-top"><span class="dx-project-icon">'+icon('projects')+'</span><span class="pill '+e(statusTone(p.status))+'">'+e(p.status||'Sem status')+'</span></div><h4>'+e(p.front||'Frente sem título')+'</h4><p class="dx-project-plan">'+e(p.currentPlan||'Planejamento não informado')+'</p><div class="dx-project-next"><span>PRÓXIMO MARCO</span><b>'+e(p.milestone||'A definir')+'</b></div><div class="dx-project-data"><div><span>Responsável</span><b>'+e(p.owner||'A definir')+'</b></div><div><span>Data-alvo</span><b class="'+(late?'dx-late':'')+'">'+date(p.targetDate)+(late?' · Vencida':'')+'</b></div><div><span>Dependência</span><b>'+e(p.dependency||'Não informada')+'</b></div><div><span>Aprovação</span><b>'+e(p.approval||'Não informada')+'</b></div></div><div class="dx-project-actions"><button type="button" class="btn sm primary" data-edit="projects" data-id="'+e(p.id)+'">Editar frente</button>'+(access?'<a class="btn sm" href="'+e(access)+'" target="_blank" rel="noopener noreferrer">Fluig ↗</a>':'<span class="small muted">Sem link Fluig</span>')+'<button type="button" class="icon-btn del" data-del="projects" data-id="'+e(p.id)+'" title="Excluir" aria-label="Excluir frente">×</button></div></article>';}).join(''):'<div class="dx-empty">Nenhuma frente cadastrada.</div>')+'</div></section>';
}
function vacationCalendar(months,map,undated,unplanned){
 const max=Math.max(1,...months.map((_,i)=>(map[i+1]||[]).length));
 return '<section class="dx-section dx-vac-calendar"><div class="dx-section-header"><div><h3>Calendário de cobertura</h3><p>Selecione um mês com registros para consultar os períodos. Um instrutor pode aparecer em mais de um mês.</p></div></div><div class="dx-month-grid">'+months.map((m,i)=>{const people=map[i+1]||[],n=people.length,confirmed=people.filter(x=>x.vacationConfirmed==='Sim').length;return '<'+(n?'a href="#dx-vac-month-'+(i+1)+'"':'div')+' class="dx-month '+(n?'has-data':'')+'"><span>'+e(m)+'</span><strong>'+n+'</strong><div class="dx-month-track"><i style="width:'+Math.round(n/max*100)+'%"></i></div><small>'+confirmed+' confirmada'+(confirmed===1?'':'s')+'</small></'+(n?'a':'div')+'>';}).join('')+'</div><div class="dx-vac-extra">'+((map[0]||[]).length?'<a href="#dx-vac-month-0">Entressafra · '+map[0].length+'</a>':'')+(undated.length?'<a href="#dx-vac-month-undated">Sem data definida · '+undated.length+'</a>':'')+(unplanned.length?'<a href="#dx-vac-month-unplanned">Sem programação · '+unplanned.length+'</a>':'')+'</div></section>';
}
root.DecamExperience={overview,page,projectCards,vacationCalendar,icon,stat};
})(typeof window!=='undefined'?window:globalThis);
