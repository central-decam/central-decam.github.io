/* Central DECAM — RV: módulo nativo de cálculo por competência.
 * Nenhum dado de pagamento é distribuído neste código. O arquivo é lido no
 * dispositivo e salvo somente pelo administrador no Firestore privado. */
(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const esc = x => String(x ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const nodes = (e, tag) => e ? [...e.getElementsByTagNameNS('*', tag)] : [];
  const first = (e, tag) => nodes(e,tag)[0];
  const text = (e,tag) => first(e,tag)?.textContent ?? '';
  const child = (e,tag) => e ? [...e.children].find(c=>c.localName===tag) : null;
  const dec = new TextDecoder();
  const parser = new DOMParser();
  const MAX_FILE = 600000;
  const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  const view = {month:null, token:0, loaded:false, busy:false, book:null, bytes:null, filename:null, storedHash:null, status:'', error:false, index:0, user:null, db:null, overview:null, onUpdate:null};
  const xml = b => { const x=parser.parseFromString(dec.decode(b),'application/xml'); if(first(x,'parsererror'))throw Error('XML inválido na planilha.');return x; };
  const pathJoin = (base,relative) => {
    const parts=(relative.startsWith('/')?relative.slice(1):base.substring(0,base.lastIndexOf('/')+1)+relative).split('/');
    const stack=[];for (const p of parts) { if(p==='..')stack.pop();else if(p&&p!=='.')stack.push(p); }return stack.join('/');
  };
  function relPath(path){const pos=path.lastIndexOf('/');return path.slice(0,pos+1)+'_rels/'+path.slice(pos+1)+'.rels';}
  function colNum(a){return [...a.toUpperCase()].reduce((s,c)=>s*26+c.charCodeAt(0)-64,0);}
  function colName(n){let s='';while(n){n--;s=String.fromCharCode(65+n%26)+s;n=Math.floor(n/26);}return s;}
  function address(a){const m=/^\$?([A-Z]+)\$?(\d+)$/i.exec(a);if(!m)throw Error('Endereço inválido: '+a);return [Number(m[2]),colNum(m[1])];}
  async function zip(bytes){
    const a=bytes instanceof Uint8Array?bytes:new Uint8Array(bytes), d=new DataView(a.buffer,a.byteOffset,a.byteLength);
    let e=-1;for(let i=a.length-22;i>=Math.max(0,a.length-65557);i--){if(d.getUint32(i,true)===0x06054b50 && i+22+d.getUint16(i+20,true)===a.length){e=i;break;}}
    if(e<0)throw Error('Arquivo XLSX inválido ou protegido por senha.');
    let p=d.getUint32(e+16,true), count=d.getUint16(e+10,true), expanded=0; const entries=new Map();
    if(count>10000)throw Error('Arquivo complexo demais.');
    for(let i=0;i<count;i++){
      if(d.getUint32(p,true)!==0x02014b50)throw Error('Diretório ZIP inválido.');
      const flags=d.getUint16(p+8,true),method=d.getUint16(p+10,true),size=d.getUint32(p+20,true),original=d.getUint32(p+24,true),len=d.getUint16(p+28,true),extra=d.getUint16(p+30,true),comment=d.getUint16(p+32,true),offset=d.getUint32(p+42,true);
      const name=dec.decode(a.subarray(p+46,p+46+len));p+=46+len+extra+comment;
      expanded+=original;if(expanded>40*1024*1024||flags&1)throw Error('Arquivo muito grande ou criptografado.');
      entries.set(name,{method,size,original,offset});
    }
    async function get(name){
      const f=entries.get(name);if(!f)return null;
      const o=f.offset;if(d.getUint32(o,true)!==0x04034b50)throw Error('Registro ZIP inválido.');
      const start=o+30+d.getUint16(o+26,true)+d.getUint16(o+28,true), data=a.slice(start,start+f.size);
      let result;
      if(f.method===0)result=data;
      else if(f.method===8)result=new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
      else throw Error('Compactação não suportada.');
      if(result.length!==f.original)throw Error('Arquivo XLSX incompleto.');
      return result;
    }
    return {get};
  }
  async function readWorkbook(bytes){
    const z=await zip(bytes), read=async p=>{const b=await z.get(p);return b?xml(b):null;};
    const relations=async path=>new Map(nodes(await read(relPath(path)),'Relationship').filter(r=>r.getAttribute('TargetMode')!=='External').map(r=>[r.getAttribute('Id'),{type:r.getAttribute('Type')?.split('/').pop(),path:pathJoin(path,r.getAttribute('Target'))}]));
    const wb=await read('xl/workbook.xml');if(!wb)throw Error('O arquivo não contém uma pasta de trabalho.');
    const rel=await relations('xl/workbook.xml');
    const ref=(kind)=>[...rel.values()].find(x=>x.type===kind)?.path;
    const strings=ref('sharedStrings')?nodes(await read(ref('sharedStrings')),'si').map(s=>nodes(s,'t').map(t=>t.textContent).join('')):[];
    const styleDoc=ref('styles')?await read(ref('styles')):null;
    const builtin={0:'General',1:'0',2:'0.00',3:'#,##0',4:'#,##0.00',9:'0%',10:'0.00%',14:'mm-dd-yy'};
    const formats={...builtin};nodes(styleDoc,'numFmt').forEach(n=>formats[n.getAttribute('numFmtId')]=n.getAttribute('formatCode'));
    const fonts=[...(first(styleDoc,'fonts')?.children||[])],fills=[...(first(styleDoc,'fills')?.children||[])];
    const color=e=>{const rgb=e?.getAttribute('rgb');return rgb&&/^[0-9A-F]{8}$/i.test(rgb)?'#'+rgb.slice(2):null;};
    const styles=[...(first(styleDoc,'cellXfs')?.children||[])].map(x=>{
      const font=fonts[Number(x.getAttribute('fontId'))],fill=fills[Number(x.getAttribute('fillId'))],pattern=first(fill,'patternFill'),align=first(x,'alignment');
      return {format:formats[x.getAttribute('numFmtId')]||'General',bold:!!child(font,'b'),italic:!!child(font,'i'),color:color(child(font,'color')),fill:pattern?.getAttribute('patternType')==='solid'?color(child(pattern,'fgColor')):null,align:align?.getAttribute('horizontal')||null};
    });
    const sheets=[];
    for(const sh of nodes(wb,'sheet')){
      const rId=sh.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships','id')||sh.getAttribute('r:id');
      const path=rel.get(rId)?.path, doc=path&&await read(path);if(!doc)throw Error('Aba sem conteúdo: '+sh.getAttribute('name'));
      const name=sh.getAttribute('name'), cells={},merges=[],widths={},notes={},images=[],shared=new Map();
      let maxRow=1,maxCol=1;
      for(const n of nodes(doc,'c')){
        const ref=n.getAttribute('r'), [row,col]=address(ref), t=n.getAttribute('t')||'n', f=child(n,'f'), v=child(n,'v'), inline=child(n,'is');
        const raw=v?.textContent??null;
        if(f?.getAttribute('t')==='shared'&&f.textContent)shared.set(f.getAttribute('si'),{ref,formula:f.textContent});
        let value=null;
        if(t==='s'&&raw!==null)value=strings[Number(raw)]??null;
        else if(t==='inlineStr')value=nodes(inline,'t').map(x=>x.textContent).join('');
        else if(t==='b'&&raw!==null)value=raw==='1';
        else if(t==='n'&&raw!==null&&raw!=='')value=Number(raw);
        else if(raw!==null)value=raw;
        if(row>1000||col>100) {if(value!==null||f)throw Error('Aba excede os limites do visualizador (1000 linhas, 100 colunas).');continue;}
        if(value!==null||f){maxRow=Math.max(maxRow,row);maxCol=Math.max(maxCol,col);}
        cells[ref]={value,formula:f?'='+f.textContent:null,formulaAttributes:f?Object.fromEntries([...f.attributes].map(a=>[a.name,a.value])):null,style:Number(n.getAttribute('s')||0),type:t,raw};
      }
      // Excel comprime fórmulas repetidas na representação shared. Expande as
      // referências relativas para exibir exatamente a fórmula de cada célula.
      for(const [ref,cell] of Object.entries(cells)){
        if(cell.formula==='='&&cell.formulaAttributes?.t==='shared'){
          const master=shared.get(cell.formulaAttributes.si);if(!master)throw Error('Fórmula compartilhada sem origem em '+name+'!'+ref);
          const [r1,c1]=address(master.ref),[r2,c2]=address(ref),dr=r2-r1,dc=c2-c1;
          cell.formula='='+master.formula.replace(/("(?:[^"]|"")*")|(?<![A-Za-z0-9_.])([$]?)([A-Z]{1,3})([$]?)([1-9][0-9]*)(?![A-Za-z0-9_.!(])/g,(all,quoted,ac,c,ar,r)=>quoted||ac+colName(colNum(c)+(ac?0:dc))+ar+(Number(r)+(ar?0:dr)));
        }
      }
      for(const m of nodes(doc,'mergeCell')){
        const [start,end]=m.getAttribute('ref').split(':'),[r1,c1]=address(start),[r2,c2]=address(end);
        if(r2<=1000&&c2<=100){merges.push({r1,c1,r2,c2});maxRow=Math.max(maxRow,r2);maxCol=Math.max(maxCol,c2);}
      }
      for(const c of nodes(doc,'col'))for(let i=Number(c.getAttribute('min'));i<=Math.min(100,Number(c.getAttribute('max')));i++)widths[i]=Math.max(54,Math.min(450,Number(c.getAttribute('width')||12)*7.2));
      if(path){
        const sr=await relations(path);
        for(const r of sr.values()){
          if(r.type==='comments'){const comments=await read(r.path);for(const n of nodes(comments,'comment'))notes[n.getAttribute('ref')]=nodes(n,'t').map(t=>t.textContent).join('');}
          if(r.type==='drawing'){const dr=await relations(r.path);for(const img of dr.values())if(img.type==='image'&&/\.(png|jpe?g|gif|webp)$/i.test(img.path)){const data=await z.get(img.path);if(data)images.push({name:img.path.split('/').pop(),data,type:/\.png$/i.test(img.path)?'image/png':/\.gif$/i.test(img.path)?'image/gif':/\.webp$/i.test(img.path)?'image/webp':'image/jpeg'});}}
        }
      }
      sheets.push({name,cells,merges,widths,notes,images,maxRow,maxCol,hidden:sh.getAttribute('state')||'visible'});
    }
    if(!sheets.length||!sheets.some(s=>s.name.trim().toUpperCase()==='RELATÓRIO PRINCIPAL'))throw Error('A planilha não contém a aba RELATÓRIO PRINCIPAL.');
    return {sheets,styles};
  }
  function display(val,fmt){
    if(val===null||val===undefined)return '';
    if(typeof val==='boolean')return val?'VERDADEIRO':'FALSO';
    if(typeof val!=='number')return String(val);
    const f=(fmt||'General').split(';')[0];
    const decimals=(f.match(/\.([0#]+)/)||[])[1]?.length||0;
    if(f.includes('%'))return val.toLocaleString('pt-BR',{style:'percent',minimumFractionDigits:decimals,maximumFractionDigits:decimals});
    if(f.includes('R$'))return val.toLocaleString('pt-BR',{style:'currency',currency:'BRL',minimumFractionDigits:decimals,maximumFractionDigits:decimals});
    if(f==='General')return String(val).replace('.',',');
    return val.toLocaleString('pt-BR',{useGrouping:f.includes(','),minimumFractionDigits:decimals,maximumFractionDigits:decimals});
  }
/* Motor de cálculo das fórmulas da pasta de trabalho em RV.
   Sem eval, sem execução de fórmulas como código JavaScript e sem regras reconstruídas. */
function createEngine(book, changes = {}) {
  const names = new Map(book.sheets.map((s,i)=>[s.name.toLocaleLowerCase('pt-BR'),i]));
  const memo = new Map(), active = new Set(), astCache = new Map();
  const refKey = (idx,ref) => idx+':'+ref.replace(/\$/g,'').toUpperCase();
  const blank = v => v === null || v === undefined;
  const err = code => {throw new Error(code);};
  function num(v) { if(blank(v)||v==='')return 0; if(typeof v==='number'&&Number.isFinite(v))return v; if(typeof v==='boolean')return v?1:0; if(typeof v==='string'&&v.trim()!==''&&Number.isFinite(Number(v)))return Number(v); return err('#VALUE!'); }
  function truth(v){return typeof v==='string'?v.toLowerCase()==='true':!!v;}
  function lex(formula) {
    const out=[], s=formula.startsWith('=')?formula.slice(1):formula;let p=0;
    while(p<s.length){
      const t=s.slice(p);let m;
      if((m=/^\s+/.exec(t))){p+=m[0].length;continue;}
      if((m=/^("(?:[^"]|"")*")/.exec(t))){out.push({t:'str',v:m[0].slice(1,-1).replace(/""/g,'"')});}
      else if((m=/^(?:'((?:[^']|'')+)'|([A-Za-z_À-ÿ][A-Za-z0-9_.À-ÿ]*))!([$]?[A-Z]{1,3}[$]?\d+)/i.exec(t))){out.push({t:'ref',sheet:m[1]!==undefined?m[1].replace(/''/g,"'"):m[2],v:m[3]});}
      else if((m=/^([$]?[A-Z]{1,3}[$]?\d+)(?![A-Za-z0-9_.])/i.exec(t))){out.push({t:'ref',v:m[1]});}
      else if((m=/^(?:\d+(?:\.\d*)?|\.\d+)(?:[Ee][+-]?\d+)?/.exec(t))){out.push({t:'num',v:Number(m[0])});}
      else if((m=/^[A-Za-z_][A-Za-z0-9_.]*/.exec(t))){out.push({t:'id',v:m[0].toUpperCase()});}
      else if((m=/^(>=|<=|<>|[+\-*/^%=<>,:();])/.exec(t))){out.push({t:m[0],v:m[0]});}
      else err('#NOME? Token não suportado: '+t.slice(0,18));
      p+=m[0].length;
    }
    out.push({t:'end'});return out;
  }
  function parse(formula) {
    const tokens=lex(formula);let p=0;const peek=()=>tokens[p],take=()=>tokens[p++],eat=t=>peek().t===t?(take(),true):false,expect=t=>{if(!eat(t))err('#FORMULA! Esperado '+t);};
    function atom(){
      const t=take();
      if(t.t==='num'||t.t==='str')return {kind:'literal',v:t.v};
      if(t.t==='ref'){
        const a={kind:'ref',sheet:t.sheet,ref:t.v};
        if(eat(':')){const b=take();if(b.t!=='ref')err('#REF!');return {kind:'range',a,b:{kind:'ref',sheet:b.sheet??a.sheet,ref:b.v}};}
        return a;
      }
      if(t.t==='('){let n=expr(0);expect(')');return n;}
      if(t.t==='+'||t.t==='-')return {kind:'unary',op:t.t,a:expr(5)};
      if(t.t==='id'){
        if(t.v==='TRUE'||t.v==='FALSE')return {kind:'literal',v:t.v==='TRUE'};
        expect('(');const args=[];
        if(!eat(')')){do{args.push(expr(0));}while(eat(',')||eat(';'));expect(')');}
        return {kind:'fn',name:t.v,args};
      }
      return err('#FORMULA! Token '+t.t);
    }
    const precedence={'=':1,'<>':1,'<':1,'>':1,'<=':1,'>=':1,'+':2,'-':2,'*':3,'/':3,'^':4};
    function expr(min){let left=atom();while(true){if(eat('%')){left={kind:'percent',a:left};continue;}const op=peek().t,prec=precedence[op];if(!prec||prec<min)break;take();left={kind:'binary',op,a:left,b:expr(prec+(op==='^'?0:1))};}return left;}
    const ast=expr(0);if(peek().t!=='end')err('#FORMULA! Expressão incompleta');return ast;
  }
  const resolve=(name,idx)=>name===undefined?idx:(names.get(name.toLocaleLowerCase('pt-BR'))??err('#REF! Aba não encontrada'));
  function calcNode(n,idx){
    if(n.kind==='literal')return n.v;
    if(n.kind==='ref')return value(resolve(n.sheet,idx),n.ref);
    if(n.kind==='range'){
      const a=resolve(n.a.sheet,idx),b=resolve(n.b.sheet,idx);if(a!==b)err('#REF!');
      const [r1,c1]=address(n.a.ref),[r2,c2]=address(n.b.ref), vv=[];
      if(Math.abs(r2-r1+1)*Math.abs(c2-c1+1)>10000)err('#REF! Intervalo extenso');
      for(let r=Math.min(r1,r2);r<=Math.max(r1,r2);r++)for(let c=Math.min(c1,c2);c<=Math.max(c1,c2);c++)vv.push(value(a,colName(c)+r));return vv;
    }
    if(n.kind==='percent')return num(calcNode(n.a,idx))/100;
    if(n.kind==='unary')return (n.op==='-'?-1:1)*num(calcNode(n.a,idx));
    if(n.kind==='binary'){
      let a=calcNode(n.a,idx), b=calcNode(n.b,idx);
      if(['=','<>','<','>','<=','>='].includes(n.op)){
        if(blank(a))a=typeof b==='string'?'':0;if(blank(b))b=typeof a==='string'?'':0;
        if(typeof a==='string'&&typeof b==='string'){a=a.toLocaleLowerCase('pt-BR');b=b.toLocaleLowerCase('pt-BR');}
        const equal=a===b;return ({'=':()=>equal,'<>':()=>!equal,'<':()=>a<b,'>':()=>a>b,'<=':()=>a<=b,'>=':()=>a>=b})[n.op]();
      }
      a=num(a);b=num(b);switch(n.op){case '+':return a+b;case '-':return a-b;case '*':return a*b;case '/':return b===0?err('#DIV/0!'):a/b;case '^':return Math.pow(a,b);default:return err('#FORMULA!');}
    }
    if(n.kind==='fn'){
      if(n.name==='IF'){if(n.args.length!==3)err('#FORMULA! IF');return calcNode(truth(calcNode(n.args[0],idx))?n.args[1]:n.args[2],idx);}
      const vals=n.args.flatMap(a=>{const v=calcNode(a,idx);return Array.isArray(v)?v:[v];});
      if(n.name==='AND')return vals.every(truth);if(n.name==='OR')return vals.some(truth);
      if(n.name==='ABS')return Math.abs(num(vals[0]));
      const nums=vals.filter(v=>typeof v==='number'||typeof v==='boolean').map(num);
      if(n.name==='SUM')return nums.reduce((a,b)=>a+b,0);if(n.name==='MIN')return nums.length?Math.min(...nums):0;if(n.name==='MAX')return nums.length?Math.max(...nums):0;
      return err('#NOME? '+n.name);
    }
    return err('#FORMULA!');
  }
  function value(idx,ref){
    const key=refKey(idx,ref), normalized=key.slice(key.indexOf(':')+1);
    if(memo.has(key)){const v=memo.get(key);if(v.error)err(v.error);return v.value;}
    if(active.has(key))err('#CIRC! '+key);active.add(key);
    try{
      const c=book.sheets[idx]?.cells[normalized];let v;
      if(c?.formula){let ast=astCache.get(c.formula);if(!ast){ast=parse(c.formula);astCache.set(c.formula,ast);}v=calcNode(ast,idx);}
      else if(Object.prototype.hasOwnProperty.call(changes,key))v=changes[key];
      else {if(c?.type==='e')err(String(c.value));v=c?.value??null;}
      if(typeof v==='number'&&!Number.isFinite(v))err('#NUM!');
      memo.set(key,{value:v});return v;
    } catch(e){const error=e.message||String(e);memo.set(key,{error});err(error);}
    finally{active.delete(key);}
  }
  function get(idx,ref){try{return {value:value(idx,ref)}}catch(e){return {value:null,error:e.message}}}
  // Percorre todas as referências da fórmula original, inclusive ramos IF
  // e vínculos entre abas, sem alterá-las nem inferir um vínculo por nome.
  function trace(idx,ref){
    const deps=new Set(),visited=new Set();
    function collect(i,r){
      const k=refKey(i,r);if(visited.has(k))return;visited.add(k);deps.add(k);
      const c=book.sheets[i]?.cells[k.slice(k.indexOf(':')+1)];
      if(!c?.formula)return;
      try{const ast=astCache.get(c.formula)||parse(c.formula);walk(ast,i);}catch(_){}
    }
    function walk(n,i){
      if(n.kind==='ref'){collect(resolve(n.sheet,i),n.ref);return;}
      if(n.kind==='range'){
        const si=resolve(n.a.sheet,i),[r1,c1]=address(n.a.ref),[r2,c2]=address(n.b.ref);
        for(let r=Math.min(r1,r2);r<=Math.max(r1,r2);r++)for(let c=Math.min(c1,c2);c<=Math.max(c1,c2);c++)collect(si,colName(c)+r);
        return;
      }
      if(n.a)walk(n.a,i);if(n.b)walk(n.b,i);if(n.args)n.args.forEach(x=>walk(x,i));
    }
    collect(idx,ref);return deps;
  }
  let allRefs;
  function referenced(idx,ref){
    if(!allRefs){allRefs=new Set();for(let i=0;i<book.sheets.length;i++)for(const [r,c] of Object.entries(book.sheets[i].cells))if(c.formula){for(const k of trace(i,r))if(k!==refKey(i,r))allRefs.add(k);}}
    return allRefs.has(refKey(idx,ref));
  }
  return {get,trace,referenced};
}

// Painel nativo: as fórmulas continuam vinculadas à base XLSX, porém o usuário
// trabalha com os indicadores, as operações e os resultados, não com uma grade Excel.
const GROUPS=[
 {name:'Condução',caption:'Gobrax, Smart Drive e combustível',sheet:1,sections:[
  {title:'Aplicativo de condução',rows:[5,6,7,8,9,10,11,12,13,14],label:'C',fields:[['D','Meta'],['E','Nota / resultado'],['G','Plataforma'],['I','Peso integral']],outputs:[['F','Premiação']]},
  {title:'Combustível e eficiência',rows:[18,19],label:'C',fields:[['D','Meta'],['E','Resultado'],['G','Plataforma'],['I','Peso integral']],outputs:[['F','Premiação']]}]},
 {name:'Telemetria',caption:'IDT e remuneração por operação',sheet:2,sections:[
  {title:'Índice de desvios de telemetria',rows:[5,6,7,8,9,10,11,12,13,14,15],label:'C',fields:[['D','IDT atingido']],outputs:[['E','Remuneração']],notes:['G4']}]},
 {name:'Eficiência',caption:'Meta, atingimento e prêmio',sheet:3,sections:[
  {title:'Eficiência energética',rows:[5,6,7,8,9,10,11,12,13,14],label:'A',fields:[['B','Meta'],['C','Atingido'],['G','Plataforma'],['H','Peso integral']],outputs:[['E','Nota'],['F','Premiação']],notes:['D5']}]},
 {name:'Vistorias',caption:'Adesão e descontos',sheet:4,sections:[
  {title:'Operador instrutor',rows:[6,7,9],label:'C',fields:[['D','Previstos'],['E','Realizados']],outputs:[['F','Aderência'],['G','Remuneração']]},
  {title:'Motorista instrutor',rows:[15,16,17,18,19,20,21,22,23,24],label:'C',fields:[['D','Previstos'],['E','Realizados']],outputs:[['F','Aderência'],['G','Remuneração']]}]},
 {name:'Produtividade',caption:'Bracell, Aracruz, MMI e Score Card',sheet:5,sections:[
  {title:'Bracell',rows:[6,7,8],label:'C',detail:'B',fields:[['D','Produtividade (%)'],['E','Meta']],outputs:[['F','Premiação']]},
  {title:'Aracruz',rows:[10,11],label:'C',fields:[['D','Produtividade (%)'],['E','Meta']],outputs:[['F','Premiação']]},
  {title:'Mercado Livre — Score Card',rows:[6],label:'H',fields:[['I','Pontuação'],['J','Meta']],outputs:[['K','Premiação']]},
  {title:'MMI — Produtividade',rows:[15,16],label:'C',fields:[['D','Produtividade do mês']],outputs:[['E','Fator'],['F','Premiação']]},
  {title:'MMI — Nota Gobrax',rows:[20,21],label:'C',fields:[['D','Nota Gobrax (pontos)']],outputs:[['E','Fator'],['F','Premiação']]},
  {title:'MMI — Detratores compartilhados',rows:[25,26,27],label:'C',fields:[['D','Aplicar desconto?']],outputs:[['E','Desconto']],total:'E28'}]},
 {name:'Treinamentos',caption:'Adesão aos cursos e critérios',sheet:6,sections:[
  {title:'Treinamentos obrigatórios',rows:[6,7,8,9,10,11,12,13,14,15,16,17,18],label:'C',fields:[['D','Motoristas totais'],['E','Cursos concluídos'],['G','Meta']],outputs:[['F','Aderência'],['H','Remuneração']],notes:['K8','K9','K10']}]}
];
const REPORT_SECTIONS=[
 {label:'Motorista instrutor',rows:Array.from({length:20},(_,i)=>i+5),headers:{I:'App Condução',J:'Eficiência / Produtividade',K:'Telemetria',L:'Vistorias',M:'Treinamento',N:'Total dos indicadores'}},
 {label:'Operador instrutor',rows:[27],headers:{I:'Combustível',K:'Produtividade',L:'Vistorias',M:'Treinamentos'}},
 {label:'Motorista instrutor leves',rows:[30],headers:{I:'Score Card',K:'Combustível',M:'Treinamentos'}}
];
const RULE_SECTIONS=[{title:'Geral',rows:[7,8,9,10,11],total:'G12'},{title:'Bracell',rows:[18,19,20,21]},{title:'CMOC',rows:[27,28,29,30,31]},{title:'Aracruz',rows:[38,39,40,41]},{title:'Mercado Livre',rows:[47,48,49]}];
const has=(o,k)=>Object.prototype.hasOwnProperty.call(o,k);
const b64 = bytes=>{let s='';for(let i=0;i<bytes.length;i+=8192)s+=String.fromCharCode(...bytes.subarray(i,i+8192));return btoa(s);};
const unb64=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
const hash=async bytes=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(b=>b.toString(16).padStart(2,'0')).join('');
const brl=n=>n.toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
const validMonth=m=>/^\d{4}-(0[1-9]|1[0-2])$/.test(m);
Object.assign(view,{changes:{},savedChanges:{},revision:0,sourceHash:null,tab:'summary',search:'',branch:'',operation:'',detail:null,dirty:false});
function docFor(month){return view.db.collection('rvWorkbooks').doc(month);}
function editDoc(month,sha){return docFor(month).collection('edits').doc(sha);}
function authorized(){return view.user?.role==='admin';}
function attach(db,user,onUpdate){view.db=db;view.user=user;view.onUpdate=onUpdate;}
function rerender(){if($('rv-workbook'))mount($('rv-workbook'));}
function status(msg,error=false){view.status=msg;view.error=error;rerender();}
function formatFor(book,idx,ref){return book.styles[book.sheets[idx]?.cells[ref]?.style]?.format||'General';}
function data(engine,idx,ref){return engine.get(idx,ref);}
function raw(engine,idx,ref){return data(engine,idx,ref).value;}
function cellText(book,engine,idx,ref){const r=data(engine,idx,ref);return r.error?r.error:display(r.value,formatFor(book,idx,ref))||'—';}
function key(idx,ref){return idx+':'+ref;}
function editableInputs(book){
  const set=new Set();
  const add=(i,r)=>{const c=book.sheets[i]?.cells[r];if(c&&!c.formula&&c.value!==null&&(typeof c.value==='number'||typeof c.value==='string'))set.add(key(i,r));};
  GROUPS.forEach(g=>g.sections.forEach(s=>s.rows.forEach(r=>[...s.fields,...s.outputs].forEach(([col])=>add(g.sheet,col+r)))));
  REPORT_SECTIONS.forEach(s=>s.rows.forEach(r=>{['H',...Object.keys(s.headers)].forEach(col=>add(0,col+r));}));
  RULE_SECTIONS.forEach(s=>s.rows.forEach(r=>add(7,'F'+r)));add(7,'H4');return set;
}
function validateEdits(book,changes){
 const valid=editableInputs(book), out={};
 for(const [k,v] of Object.entries(changes||{})){
   if(!valid.has(k))continue;
   const [i,ref]=k.split(':'),original=book.sheets[Number(i)].cells[ref].value;
   if(v===null||(typeof original==='number'&&typeof v==='number'&&Number.isFinite(v))||(typeof original==='string'&&typeof v==='string'&&v.length<=1000))out[k]=v;
 }return out;
}
function reportRows(book,engine){
  const out=[];
  for(const group of REPORT_SECTIONS)for(const row of group.rows){
    const id=raw(engine,0,'B'+row),name=raw(engine,0,'C'+row),event=raw(engine,0,'D'+row),branch=raw(engine,0,'F'+row),cap=data(engine,0,'H'+row),payment=data(engine,0,'E'+row);
    if(!id&&!name&&!branch)continue;
    out.push({row,group,id,name,event,branch,cap,payment,eligible:id!==null&&id!==''&&typeof event==='string',role:raw(engine,0,'G'+row)});
  }return out;
}
function summary(book,changes={}){
 if(!book)return null;const en=createEngine(book,changes), rows=reportRows(book,en);
 let total=0,count=0,missing=0,cap=0,errors=0;
 for(const row of rows){if(row.eligible&&typeof row.cap.value==='number')cap+=row.cap.value;if(row.eligible&&typeof row.payment.value==='number'&&!row.payment.error){total+=row.payment.value;count++;}else missing++;}
 for(let i=0;i<book.sheets.length;i++)for(const [ref,c] of Object.entries(book.sheets[i].cells))if(c.formula&&en.get(i,ref).error)errors++;
 return {total,count,missing,cap,errors};
}
function baseChecks(book){
  const expected=['RELATÓRIO PRINCIPAL','Combustivel','Telemetria','Eficiencia','Vistorias','Produtividade | SCORE CARD','Treinamentos','(REQUISITOS PESOS)'];
  if(!expected.every((name,i)=>book.sheets[i]?.name===name))throw Error('Este modelo exige as oito abas na ordem da base DECAM. Use a planilha homologada.');
}
async function selectMonth(month){
 if(!authorized()||!validMonth(month))return;
 if(view.dirty&&!window.confirm('Há alterações não salvas. Trocar de competência e descartá-las?')){rerender();return;}
 const token=++view.token;
 Object.assign(view,{month,loaded:false,busy:true,book:null,bytes:null,filename:null,storedHash:null,sourceHash:null,changes:{},savedChanges:{},revision:0,dirty:false,search:'',branch:'',operation:'',detail:null,status:'Carregando competência…',error:false});
 rerender();
 try{
   const snap=await docFor(month).get({source:'server'});if(token!==view.token)return;
   if(snap.exists){
     const d=snap.data(),bytes=unb64(d.file),digest=await hash(bytes);if(digest!==d.sha256)throw Error('Integridade da base não confirmada.');
     const book=await readWorkbook(bytes);baseChecks(book);if(token!==view.token)return;
     Object.assign(view,{book,bytes,filename:d.filename,storedHash:digest,sourceHash:digest,status:'Base original carregada. Todos os resultados são recalculados.',error:false});
     try{
       const edits=await editDoc(month,digest).get({source:'server'});if(token!==view.token)return;
       const payload=edits.exists?edits.data():null,changes=validateEdits(book,payload?.changes);
       Object.assign(view,{changes,savedChanges:{...changes},revision:payload?.revision||0});
     }catch(e){if(token===view.token){view.status='A base foi carregada, mas as alterações salvas não puderam ser consultadas. Verifique as regras privadas do Firebase antes de salvar.';view.error=true;view.revision=null;}}
   }else view.status='Nenhuma base salva nesta competência. Importe o modelo homologado para iniciar.';
 }catch(e){if(token===view.token){view.status='Não foi possível consultar esta competência: '+e.message;view.error=true;}}
 finally{if(token===view.token){view.loaded=true;view.busy=false;rerender();}}
}
async function importFile(file){
 if(!authorized()||!file)return;if(!/\.xlsx$/i.test(file.name)||file.size>MAX_FILE){status('Selecione um arquivo XLSX de até 600 KB.',true);return;}
 if(view.dirty&&!window.confirm('Substituir a base carregada e descartar as alterações atuais?'))return;
 const token=++view.token;view.busy=true;view.status='Conferindo base e recalculando fórmulas…';view.error=false;rerender();
 try{
   const bytes=new Uint8Array(await file.arrayBuffer()),book=await readWorkbook(bytes),digest=await hash(bytes);baseChecks(book);if(token!==view.token)return;
   const s=summary(book);
   Object.assign(view,{book,bytes,filename:file.name,sourceHash:digest,changes:{},savedChanges:{},revision:0,dirty:true,detail:null,tab:'summary',status:s.errors?'Base carregada com '+s.errors+' erros de cálculo. Confira os dados.':'Base carregada. Confira a competência e salve os lançamentos.',error:!!s.errors});
 }catch(e){if(token===view.token){view.status='Não foi possível importar: '+e.message;view.error=true;}}
 finally{if(token===view.token){view.busy=false;rerender();}}
}
async function save(){
 if(!authorized()||!validMonth(view.month)||!view.book||view.busy)return;
 if(view.revision===null){status('Não foi possível verificar os dados salvos. Recarregue após publicar as regras do Firebase.',true);return;}
 const month=view.month,bytes=view.bytes,filename=view.filename,book=view.book,changes=validateEdits(book,view.changes),token=++view.token;
 view.busy=true;status('Salvando competência e lançamentos…');
 try{
   const sha256=await hash(bytes),ref=docFor(month),er=editDoc(month,sha256),current=await ref.get({source:'server'});
   if(current.exists&&current.data().sha256!==sha256&&!window.confirm('Substituir a base desta competência? A versão anterior e seus lançamentos ficam preservados.')){view.status='Salvamento cancelado.';return;}
   const currentEdit=await er.get({source:'server'}),latestRevision=currentEdit.exists?currentEdit.data().revision:0;
   if(latestRevision!==view.revision)throw Error('Os lançamentos foram alterados em outra sessão. Reabra a competência e confira.');
   const original={filename,file:b64(bytes),size:bytes.length,sha256,uploadedAt:firebase.firestore.FieldValue.serverTimestamp(),month};
   await view.db.runTransaction(async tx=>{
     const latest=await tx.get(ref),lastEdit=await tx.get(er);
     if((latest.exists?latest.data().sha256:null)!==(current.exists?current.data().sha256:null)||(lastEdit.exists?lastEdit.data().revision:0)!==latestRevision)throw Error('Competência alterada em outra sessão.');
     if(latest.exists&&latest.data().sha256!==sha256){const old=latest.data();tx.set(ref.collection('versions').doc(old.sha256),old);}
     if(!latest.exists||latest.data().sha256!==sha256)tx.set(ref,original);
     tx.set(er,{sourceHash:sha256,changes,revision:latestRevision+1,updatedAt:firebase.firestore.FieldValue.serverTimestamp()});
   });
   const verify=await er.get({source:'server'});
   if(!verify.exists||verify.data().revision!==latestRevision+1||verify.data().sourceHash!==sha256)throw Error('Não foi possível confirmar a gravação.');
   if(token!==view.token)return;
   Object.assign(view,{storedHash:sha256,sourceHash:sha256,savedChanges:{...changes},revision:latestRevision+1,dirty:false,status:'Lançamentos salvos. Os cálculos da competência foram atualizados.',error:false});
   view.onUpdate?.(month,summary(book,changes));
 }catch(e){if(token===view.token){view.status='Não foi possível salvar: '+e.message+'. Alterações continuam nesta sessão.';view.error=true;}}
 finally{if(token===view.token){view.busy=false;rerender();}}
}
function downloadOriginal(){if(!view.bytes||!authorized())return;downloadFile(new Blob([view.bytes],{type:XLSX}),view.filename||'base-rv.xlsx');}
function downloadFile(blob,name){const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
function downloadReport(){
 if(!authorized()||!view.book)return;const e=createEngine(view.book,view.changes),sum=summary(view.book,view.changes);
 if(sum.errors){status('Corrija os erros de cálculo antes de exportar o relatório.',true);return;}
 const rows=reportRows(view.book,e).filter(r=>r.eligible&&typeof r.payment.value==='number');
 if(sum.missing&&!window.confirm('Existem registros sem valor calculado ou sem chapa. Exportar somente os resultados disponíveis?'))return;
 const csvCell=v=>{let s=String(v??'');if(typeof v==='string'&&/^[=+\-@\t\r]/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"';};
 const data=[['CHAPA','NOME','EVENTO','VALOR A RECEBER','FILIAL','CARGO','TETO MÁXIMO'],...rows.map(r=>[r.id,r.name,r.event,r.payment.value.toFixed(2).replace('.',','),r.branch,r.role,typeof r.cap.value==='number'?r.cap.value.toFixed(2).replace('.',','):''])];
 downloadFile(new Blob(['\ufeff'+data.map(row=>row.map(csvCell).join(';')).join('\r\n')],{type:'text/csv;charset=utf-8'}),'RV-'+view.month+'.csv');
}
function changeValue(idx,ref,input){
 const original=view.book.sheets[idx]?.cells[ref],k=key(idx,ref);if(!editableInputs(view.book).has(k)||!original)return;
 let v=input.value;
 if(typeof original.value==='number'){
   if(v==='')v=null;
   else{v=Number(v);if(!Number.isFinite(v)){status('Valor inválido.',true);return;}if(formatFor(view.book,idx,ref).includes('%'))v/=100;}
 }
 if(v===original.value)delete view.changes[k];else view.changes[k]=v;
 view.dirty=Object.keys({...view.changes,...view.savedChanges}).some(k=>has(view.changes,k)!==has(view.savedChanges,k)||view.changes[k]!==view.savedChanges[k]);
 view.status=view.dirty?'Alterações locais recalculadas. Salve para gravar na nuvem.':'Valores iguais à última versão salva.';view.error=false;refreshResults();
}
function field(book,e,idx,ref,label,kind='input'){
 const cell=book.sheets[idx]?.cells[ref],r=data(e,idx,ref),v=r.value, editable=editableInputs(book).has(key(idx,ref));
 const pct=formatFor(book,idx,ref).includes('%'),number=typeof cell?.value==='number',kindClass=kind==='output'?' rv-output':'';
 if(!editable||r.error){
   return '<div class="rv-field'+kindClass+'"><span>'+esc(label)+'</span><strong data-rv-result="'+idx+':'+ref+'" class="'+(r.error?'rv-error-text':'')+'" title="'+esc(cell?.formula||'')+'">'+esc(cellText(book,e,idx,ref))+'</strong>'+(cell?.formula?'<small>Calculado</small>':'')+'</div>';
 }
 const control=number?'<div class="rv-number"><input type="number" step="any" value="'+esc(v===null?'':pct?Number((v*100).toPrecision(14)):v)+'" data-rv-edit="'+idx+':'+ref+'" aria-label="'+esc(label)+'" '+(view.busy?'disabled':'')+'>'+(pct?'<span>%</span>':'')+'</div>':idx===5&&/^D(25|26|27)$/.test(ref)?'<select data-rv-edit="'+idx+':'+ref+'" aria-label="'+esc(label)+'" '+(view.busy?'disabled':'')+'><option'+(v==='Não'?' selected':'')+'>Não</option><option'+(v==='Sim'?' selected':'')+'>Sim</option></select>':'<input maxlength="1000" value="'+esc(v??'')+'" data-rv-edit="'+idx+':'+ref+'" aria-label="'+esc(label)+'" '+(view.busy?'disabled':'')+'>';
 return '<label class="rv-field'+kindClass+'"><span>'+esc(label)+'</span>'+control+(!e.referenced(idx,ref)?'<small>Informativo: não referenciado por fórmulas</small>':kind==='output'?'<small>Valor informado na base</small>':'')+'</label>';
}
function formulaDetail(book,idx,refs){
 const formulas=refs.map(([ref,label])=>({label,ref,f:book.sheets[idx]?.cells[ref]?.formula})).filter(f=>f.f);
 if(!formulas.length)return '';
 return '<details class="rv-formulas"><summary>Fórmula de cálculo</summary>'+formulas.map(f=>'<div><b>'+esc(f.label)+'</b><code>'+esc(f.f)+'</code></div>').join('')+'</details>';
}
function renderSummary(book,e,sum){
  const rows=reportRows(book,e),branches=[...new Set(rows.map(r=>r.branch).filter(Boolean))].sort((a,b)=>String(a).localeCompare(String(b),'pt-BR'));
  const q=view.search.toLocaleLowerCase('pt-BR'),filtered=rows.filter(r=>(!view.branch||String(r.branch)===view.branch)&&(!q||[r.name,r.id,r.branch,r.role].some(x=>String(x??'').toLocaleLowerCase('pt-BR').includes(q))));
  let h='<div class="rv-kpis"><div class="rv-kpi rv-kpi-main"><span>Valor calculado</span><strong data-rv-stat="total">'+brl(sum.total)+'</strong><small data-rv-stat="count">'+sum.count+' registros com valor</small></div><div class="rv-kpi"><span>Teto somado dos cadastrados</span><strong data-rv-stat="cap">'+brl(sum.cap)+'</strong><small>Conforme base original</small></div><div class="rv-kpi"><span>Operações</span><strong>'+branches.length+'</strong><small>Resultados por filial</small></div><div class="rv-kpi"><span>Registros incompletos</span><strong data-rv-stat="missing">'+sum.missing+'</strong><small>Sem chapa ou sem resultado</small></div></div>';
  h+='<div class="rv-alert" data-rv-stat="errors" '+(!sum.errors?'hidden':'')+'>Existem '+sum.errors+' fórmulas com erro. Os resultados afetados não serão convertidos em zero.</div>';
  h+='<div class="rv-summary-head"><div><h3>Resultado por instrutor</h3><p>Selecione um registro para consultar indicadores, teto e fórmula de pagamento.</p></div><div class="rv-filter"><input id="rv-search" placeholder="Buscar nome, chapa ou filial" value="'+esc(view.search)+'" aria-label="Buscar instrutor"><select id="rv-branch" aria-label="Filial"><option value="">Todas as filiais</option>'+branches.map(b=>'<option'+(view.branch===b?' selected':'')+'>'+esc(b)+'</option>').join('')+'</select></div></div>';
  for(const group of REPORT_SECTIONS){
    const items=filtered.filter(r=>r.group===group);if(!items.length)continue;
    let total=items.reduce((n,r)=>n+(r.eligible&&typeof r.payment.value==='number'?r.payment.value:0),0);
    h+='<div class="rv-result-group"><div class="rv-result-title"><h4>'+esc(group.label)+'</h4><strong data-rv-group="'+REPORT_SECTIONS.indexOf(group)+'">'+brl(total)+'</strong></div><div class="rv-result-scroll"><table class="rv-result-table"><thead><tr><th>Instrutor</th><th>Filial</th><th>Teto</th><th>Valor a receber</th><th></th></tr></thead><tbody>';
    for(const r of items){
      const result=r.payment.error?'Erro de cálculo':typeof r.payment.value==='number'?brl(r.payment.value):'Sem lançamento';
      h+='<tr><td><strong>'+esc(r.name||'Cadastro incompleto')+'</strong><small>'+esc(r.id??'Sem chapa')+' · '+esc(r.event??'')+'</small></td><td>'+esc(r.branch||'—')+'</td><td data-rv-cap="'+r.row+'">'+esc(typeof r.cap.value==='number'?brl(r.cap.value):'—')+'</td><td data-rv-payment="'+r.row+'" class="rv-money '+(r.payment.error?'rv-error-text':'')+'">'+esc(result)+'</td><td><button class="rv-detail-btn" type="button" data-rv-detail="'+r.row+'" aria-expanded="'+(view.detail===r.row)+'">'+(view.detail===r.row?'Fechar':'Detalhar')+'</button></td></tr>';
      if(view.detail===r.row){
        h+='<tr class="rv-detail-row"><td colspan="5"><div class="rv-detail-panel"><div class="rv-card-fields">'+field(book,e,0,'H'+r.row,'Teto máximo')+Object.entries(group.headers).map(([c,l])=>field(book,e,0,c+r.row,l,'output')).join('')+'</div>'+formulaDetail(book,0,[['E'+r.row,'Valor a receber'],...Object.entries(group.headers).map(([c,l])=>[c+r.row,l])])+'</div></td></tr>';
      }
    }
    h+='</tbody></table></div></div>';
  }
  if(!filtered.length)h+='<div class="rv-empty">Nenhum registro corresponde à busca.</div>';
  return h;
}
function renderIndicators(book,e,g,dependencies=null){
 let h='<div class="rv-section-intro"><h3>'+esc(g.name)+'</h3><p>'+esc(g.caption)+'. Ajuste os campos de entrada para recalcular os resultados da competência.</p></div>';
 for(const s of g.sections){
   const relevant=s.rows.filter(row=>!dependencies||[...s.fields,...s.outputs].some(([c])=>dependencies.has(key(g.sheet,c+row))));
   if(!relevant.length)continue;
   h+='<section class="rv-ind-section"><div class="rv-result-title"><h4>'+esc(s.title)+'</h4>'+(s.total?'<strong data-rv-result="'+g.sheet+':'+s.total+'">'+esc(cellText(book,e,g.sheet,s.total))+'</strong>':'')+'</div>';
   if(s.notes?.length)h+='<details class="rv-source-note"><summary>Critério informado na base</summary>'+s.notes.map(ref=>'<p>'+esc(raw(e,g.sheet,ref)||'')+'</p>').join('')+'</details>';
   h+='<div class="rv-ind-grid">';
   for(const row of relevant){
     const title=raw(e,g.sheet,s.label+row);if(!title)continue;
     const detail=s.detail?raw(e,g.sheet,s.detail+row):null;
     h+='<article class="rv-ind-card"><h5>'+esc(title)+'</h5>'+(detail?'<small class="rv-card-sub">'+esc(detail)+'</small>':'')+'<div class="rv-card-fields">'+s.fields.map(([c,l])=>field(book,e,g.sheet,c+row,l)).join('')+'</div><div class="rv-card-results">'+s.outputs.map(([c,l])=>field(book,e,g.sheet,c+row,l,'output')).join('')+'</div>'+formulaDetail(book,g.sheet,[...s.fields,...s.outputs].map(([c,l])=>[c+row,l]))+'</article>';
   }
   h+='</div></section>';
 }return h;
}
function renderOperations(book,e){
 const rows=reportRows(book,e),branches=[...new Set(rows.map(r=>r.branch).filter(Boolean))].sort((a,b)=>String(a).localeCompare(String(b),'pt-BR'));
 const selected=branches.includes(view.operation)?view.operation:branches[0];view.operation=selected||'';
 const items=rows.filter(r=>r.branch===selected),deps=new Set();
 for(const row of items){
   for(const col of ['E','H',...Object.keys(row.group.headers)])for(const k of e.trace(0,col+row.row))deps.add(k);
 }
 let h='<div class="rv-operation-header"><div class="rv-section-intro"><h3>Fechamento por filial</h3><p>Mostra os indicadores utilizados pelas fórmulas da operação, inclusive referências entre linhas e unidades.</p></div><label>Operação<select id="rv-operation">'+branches.map(b=>'<option'+(b===selected?' selected':'')+'>'+esc(b)+'</option>').join('')+'</select></label></div>';
 const total=items.reduce((n,r)=>n+(r.eligible&&typeof r.payment.value==='number'?r.payment.value:0),0);
 h+='<div class="rv-operation-card"><div><span>Filial</span><h3>'+esc(selected||'—')+'</h3></div><div><span>Valor calculado</span><strong data-rv-stat="operationTotal">'+brl(total)+'</strong></div><div><span>Registros</span><strong>'+items.length+'</strong></div></div>';
 h+='<div class="rv-ind-section"><div class="rv-result-title"><h4>Resultados individuais</h4></div><div class="rv-ind-grid">';
 for(const r of items){h+='<article class="rv-ind-card"><h5>'+esc(r.name||'Cadastro incompleto')+'</h5><small class="rv-card-sub">'+esc(r.id??'Sem chapa')+' · '+esc(r.role||'')+'</small><div class="rv-card-fields">'+field(book,e,0,'H'+r.row,'Teto máximo')+Object.entries(r.group.headers).map(([c,l])=>field(book,e,0,c+r.row,l,'output')).join('')+'</div><div class="rv-card-results">'+field(book,e,0,'E'+r.row,'Valor calculado','output')+'</div>'+formulaDetail(book,0,[['E'+r.row,'Valor a receber'],...Object.entries(r.group.headers).map(([c,l])=>[c+r.row,l])])+'</article>';}
 h+='</div></div>';
 for(const g of GROUPS){const relevant=g.sections.some(s=>s.rows.some(row=>[...s.fields,...s.outputs].some(([c])=>deps.has(key(g.sheet,c+row)))));if(relevant)h+=renderIndicators(book,e,g,deps);}
 return h;
}
function renderRules(book,e){
 let h='<div class="rv-section-intro"><h3>Requisitos e pesos</h3><p>Descrição e pesos originais por grupo. As fórmulas operacionais preservam os valores e limites que constam na base; o texto descritivo não substitui a fórmula.</p></div>';
 for(const s of RULE_SECTIONS){
   h+='<section class="rv-ind-section"><div class="rv-result-title"><h4>'+esc(s.title)+'</h4>'+(s.total?'<strong data-rv-result="7:'+s.total+'">'+esc(cellText(book,e,7,s.total))+'</strong>':'')+'</div><div class="rv-rule-grid">';
   if(s.title==='Geral')h+='<article class="rv-ind-card">'+field(book,e,7,'H4','Teto de referência')+'</article>';
   for(const row of s.rows){
     h+='<article class="rv-rule-card"><h5>'+esc(raw(e,7,'C'+row))+'</h5><p>'+esc(raw(e,7,'D'+row))+'</p><div class="rv-rule-criterion">'+esc(raw(e,7,'E'+row))+'</div><div class="rv-card-results">'+field(book,e,7,'F'+row,'Peso')+(book.sheets[7]?.cells['G'+row]?.formula?field(book,e,7,'G'+row,'Valor','output'):'')+'</div>'+formulaDetail(book,7,[['G'+row,'Valor']])+'</article>';
   }h+='</div></section>';
 }return h;
}
function refreshResults(){
 const root=$('rv-workbook');if(!root||!view.book)return;
 const b=view.book,e=createEngine(b,view.changes),s=summary(b,view.changes),rows=reportRows(b,e);
 const statusEl=$('rv-live-status');if(statusEl){statusEl.className='rv-status'+(view.error?' rv-error':'');statusEl.innerHTML=esc(view.status)+(view.dirty?' <span class="rv-unsaved">Não salvo</span>':'');}
 root.querySelectorAll('[data-rv-result]').forEach(el=>{const [i,ref]=el.dataset.rvResult.split(':');const r=e.get(Number(i),ref);el.textContent=cellText(b,e,Number(i),ref);el.classList.toggle('rv-error-text',!!r.error);});
 root.querySelectorAll('[data-rv-stat]').forEach(el=>{const k=el.dataset.rvStat;if(k==='total')el.textContent=brl(s.total);else if(k==='cap')el.textContent=brl(s.cap);else if(k==='count')el.textContent=s.count+' registros com valor';else if(k==='missing')el.textContent=s.missing;else if(k==='operationTotal')el.textContent=brl(rows.filter(r=>r.branch===view.operation&&r.eligible&&typeof r.payment.value==='number').reduce((n,r)=>n+r.payment.value,0));else if(k==='errors'){el.hidden=!s.errors;el.textContent='Existem '+s.errors+' fórmulas com erro. Os resultados afetados não serão convertidos em zero.';}});
 root.querySelectorAll('[data-rv-payment]').forEach(el=>{const r=rows.find(x=>x.row===Number(el.dataset.rvPayment));if(r){el.textContent=r.payment.error?'Erro de cálculo':typeof r.payment.value==='number'?brl(r.payment.value):'Sem lançamento';el.classList.toggle('rv-error-text',!!r.payment.error);}});
 root.querySelectorAll('[data-rv-cap]').forEach(el=>{const r=rows.find(x=>x.row===Number(el.dataset.rvCap));if(r)el.textContent=typeof r.cap.value==='number'?brl(r.cap.value):'—';});
 const q=view.search.toLocaleLowerCase('pt-BR');
 root.querySelectorAll('[data-rv-group]').forEach(el=>{const group=REPORT_SECTIONS[Number(el.dataset.rvGroup)], rs=rows.filter(r=>r.group===group&&(!view.branch||String(r.branch)===view.branch)&&(!q||[r.name,r.id,r.branch,r.role].some(x=>String(x??'').toLocaleLowerCase('pt-BR').includes(q))));el.textContent=brl(rs.filter(r=>r.eligible&&typeof r.payment.value==='number').reduce((n,r)=>n+r.payment.value,0));});
}
function mount(root){
 if(!authorized()){root.innerHTML='<div class="banner rose">Acesso exclusivo do administrador.</div>';return;}
 if(!view.month){const now=new Date(),prev=new Date(now.getFullYear(),now.getMonth()-1,1);view.month=prev.getFullYear()+'-'+String(prev.getMonth()+1).padStart(2,'0');}
 const book=view.book, e=book?createEngine(book,view.changes):null, sum=book?summary(book,view.changes):null;
 let h='<div class="rv-native"><div class="rv-header"><div><div class="rv-overline">Fechamento mensal</div><h2>Remuneração variável</h2><p>Resultados e indicadores por operação</p></div><div class="rv-header-actions"><label>Competência<input type="month" id="rv-w-month" value="'+esc(view.month)+'" '+(view.busy?'disabled':'')+'></label><button class="btn primary rv-save" type="button" id="rv-w-save" '+(!book||view.busy?'disabled':'')+'>Salvar lançamentos</button><button class="btn rv-export" type="button" id="rv-w-export" '+(!book||view.busy?'disabled':'')+'>Exportar pagamento</button></div></div>';
 h+='<div id="rv-live-status" class="rv-status'+(view.error?' rv-error':'')+'" role="status">'+esc(view.status||'Selecione a competência.')+(view.dirty?' <span class="rv-unsaved">Não salvo</span>':'')+'</div>';
 h+='<details class="rv-base" '+(!book?'open':'')+'><summary>Base de cálculo '+(book?'— '+esc(view.filename):'')+'</summary><div class="rv-base-controls"><span>Importe a planilha homologada. Ela fornece os dados e as fórmulas; a operação diária é feita por este painel.</span><button class="btn" type="button" id="rv-w-import" '+(view.busy?'disabled':'')+'>Importar base XLSX</button><input type="file" id="rv-w-file" accept=".xlsx" hidden '+(view.busy?'disabled':'')+'><button class="btn" type="button" id="rv-w-download" '+(!book?'disabled':'')+'>Baixar base original</button></div></details>';
 if(book){
   const tabs=[{id:'summary',name:'Visão geral'},{id:'operations',name:'Por filial'},...GROUPS.map((g,i)=>({id:'g'+i,name:g.name})),{id:'rules',name:'Requisitos e pesos'}];
   h+='<nav class="rv-tabs" aria-label="Módulos de remuneração">'+tabs.map(t=>'<button type="button" class="'+(view.tab===t.id?'active':'')+'" data-rv-tab="'+t.id+'" aria-current="'+(view.tab===t.id?'page':'false')+'">'+esc(t.name)+'</button>').join('')+'</nav><div class="rv-tab-body">';
   if(view.tab==='summary')h+=renderSummary(book,e,sum);
   else if(view.tab==='operations')h+=renderOperations(book,e);
   else if(view.tab==='rules')h+=renderRules(book,e);
   else {const g=GROUPS[Number(view.tab.slice(1))];h+=g?renderIndicators(book,e,g):'';}
   h+='</div>';
 }else h+='<div class="rv-empty rv-initial"><h3>Inicie o fechamento da competência</h3><p>Importe a base DECAM para ativar os indicadores e o cálculo automático por filial.</p><button class="btn primary" type="button" id="rv-start" '+(view.busy?'disabled':'')+'>Importar base de cálculo</button></div>';
 root.innerHTML=h+'</div>';
 $('rv-w-month').onchange=ev=>selectMonth(ev.target.value);
 $('rv-w-save').onclick=save;$('rv-w-export').onclick=downloadReport;$('rv-w-download').onclick=downloadOriginal;
 $('rv-w-file').onchange=ev=>importFile(ev.target.files[0]);$('rv-w-import').onclick=()=>$('rv-w-file').click();if($('rv-start'))$('rv-start').onclick=()=>$('rv-w-file').click();
 root.querySelectorAll('[data-rv-tab]').forEach(b=>b.onclick=()=>{view.tab=b.dataset.rvTab;view.detail=null;mount(root);});
 root.querySelectorAll('[data-rv-detail]').forEach(b=>b.onclick=()=>{const row=Number(b.dataset.rvDetail);view.detail=view.detail===row?null:row;mount(root);});
 root.querySelectorAll('[data-rv-edit]').forEach(input=>{const changed=()=>{if(input.validity?.badInput)return;const [i,ref]=input.dataset.rvEdit.split(':');changeValue(Number(i),ref,input);};input.onchange=changed;if(input.type==='number')input.oninput=changed;});
 if($('rv-search'))$('rv-search').onchange=ev=>{view.search=ev.target.value;view.detail=null;mount(root);};
 if($('rv-operation'))$('rv-operation').onchange=ev=>{view.operation=ev.target.value;mount(root);};
 if($('rv-branch'))$('rv-branch').onchange=ev=>{view.branch=ev.target.value;view.detail=null;mount(root);};
 if(!view.loaded&&!view.busy)selectMonth(view.month);
}
async function loadSummary(month){
 if(!authorized()||!validMonth(month))return null;
 try{
   const snap=await docFor(month).get({source:'server'});if(!snap.exists)return null;const d=snap.data(),bytes=unb64(d.file);
   if(await hash(bytes)!==d.sha256)return null;const book=await readWorkbook(bytes);baseChecks(book);
   const edits=await editDoc(month,d.sha256).get({source:'server'});return summary(book,validateEdits(book,edits.exists?edits.data().changes:{}));
 }catch(_){return null;}
}
window.DecamRV={attach,mount,loadSummary,readWorkbook,summary,display,createEngine,editableInputs,reportRows,renderSummary,renderIndicators,renderRules,renderOperations,baseChecks};

})();
