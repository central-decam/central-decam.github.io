const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
require('./decam-experience.js');const X=globalThis.DecamExperience;
const state={instructors:[{id:'i1',name:'Instrutor Exemplo',type:'Especialista DECAM',status:'Ativo',branch:'Filial A',vacation:'04/02/2027 a 20/02/2027',vacationConfirmed:'Sim',registration:'123',phone:'teste',email:'teste@exemplo.test',segments:['Rodoviário'],admission:'01/01/2020',fabet:'Sim',tpp:'Validade teste'},{id:'i2',name:'Outra Pessoa',type:'Multiplicador',status:'Ativo',branch:'Filial B'}],teamDays:[{id:'d1',instructor:'Instrutor Exemplo',date:'2027-01-05',activity:'DECAM',car:'Sim',paytrack:'Sim'}],demands:[{id:'d1',subject:'<b>Demanda teste</b>',owner:'Pessoa A',status:'Novo',priority:'Alta',segment:'Rodoviário',unit:'Filial A',origin:'E-mail',dueDate:'2027-01-01',nextAction:'Tratar',reviewDate:'2027-01-05'},{id:'d2',subject:'Concluída teste',status:'Concluído',owner:'Pessoa B'}],projects:[{id:'p1',front:'Frente teste',currentPlan:'Descrição',milestone:'Marco',owner:'Pessoa A',dependency:'Apoio',approval:'Pendente',targetDate:'2027-01-03',status:'Em execução',fluigUrl:'https://example.test/'}],decisions:[]};
const m={openD:[state.demands[0]],overdueD:[state.demands[0]],waitingD:[],closedD:[state.demands[1]],dueTodayD:[]};
const before=JSON.stringify(state),td='2027-01-05';
for(const tab of ['demands','equipe','ferias','projects','remuneracao']){
 const h=X.page(tab,state,m,td,true,'2027-01');assert(h.includes('dx-hero-'+tab),tab);
 assert(!h.includes('undefined'),tab);
}
assert.equal(X.page('remuneracao',state,m,td,false,'2027-01'),'');
assert(X.overview(state,m,()=>true,td).includes('Inteligência que move'));
assert(X.projectCards(state.projects,td,u=>u,()=> 'blue').includes('Marco'));
assert(!X.projectCards([{front:'<script>alert(1)</script>'}],td,()=>'',()=> 'gray').includes('<script>'));
const html=fs.readFileSync('index.html','utf8');
const slice=(name,next)=>html.slice(html.indexOf('    function '+name+'('),html.indexOf('    function '+next+'('));
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const ctx={DecamExperience:X,STATE:state,CURRENT_USER:{role:'admin',tabs:['*']},rvOverview:{month:null},todayStr:()=>td,fmtDate:v=>v||'—',esc,initials:n=>n.slice(0,2),demoBanner:()=>'',isOverdue:d=>d.dueDate<td&&d.status!=='Concluído',prioTone:()=> 'amber',statusTone:()=> 'blue',safeHref:u=>typeof u==='string'&&u.startsWith('https:')?u:'',filters:{q:'',status:'ALL',segment:'ALL',owner:'ALL',priority:'ALL'},STATUSES:['Novo','Em execução','Concluído','Cancelado'],SEGMENTS:['Rodoviário'],PRIORITIES:['Alta'],demandView:'table',HOLIDAYS_2027:{},equipeMonth:'2027-01',equipeAgendaOpen:true,cadOpen:true,cadFilter:{q:'',type:'',branch:'',segment:''},countDecamByYear:()=>({'Instrutor Exemplo':1}),countFolgasByYear:()=>({}),filteredDemands:()=>state.demands};
vm.createContext(ctx);
for(const [a,b] of [['renderOverview','renderRoutine'],['renderDemands','renderFerias'],['renderFerias','renderEquipe'],['renderEquipe','editEquipe'],['renderProjects','renderGovernance']]){
 let code=slice(a,b);
 if(a==='renderDemands')code=code.slice(0,code.indexOf('    const HOLIDAYS_2027'));
 vm.runInContext(code,ctx);
}
assert(ctx.renderOverview(m).includes('dx-overview-grid'));
let d=ctx.renderDemands();assert(d.includes('Lista editável')&&d.includes('data-field="unit"')&&d.includes('Concluídas'));
ctx.demandView='kanban';d=ctx.renderDemands();assert(d.includes('class="kanban"')&&d.includes('Concluída teste')&&d.includes('data-status="d2"'));
let f=ctx.renderFerias();assert(f.includes('dx-vac-month-2')&&f.includes('dx-vac-month-unplanned')&&f.includes('Outra Pessoa'));
let team=ctx.renderEquipe();assert(team.includes('dx-today-grid')&&team.includes('dx-instructor-grid')&&team.includes('agendaScroll')&&team.includes('Validade teste')&&team.includes('data-dx-activity="Instrutor Exemplo"'));
let project=ctx.renderProjects();assert(project.includes('dx-project-grid')&&project.includes('Visão tabular')&&project.includes('data-edit="projects"'));
assert.equal(JSON.stringify(state),before,'A renderização não pode alterar os registros');
console.log('PASS: seis telas, dados intactos, Kanban/lista, férias, agenda, cards de instrutores, projetos, acesso RV.');
