/* Central DECAM — RV: visualização fiel do arquivo XLSX original.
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
  function summary(book){
    const s=book?.sheets.find(s=>s.name.trim().toUpperCase()==='RELATÓRIO PRINCIPAL');let total=0,count=0;
    if(!s)return null;
    for(let r=1;r<=s.maxRow;r++){const id=s.cells['B'+r]?.value, event=s.cells['D'+r]?.value, amount=s.cells['E'+r]?.value;
      // Conta somente linhas com matrícula e evento de pagamento; não soma cabeçalhos/subtotais.
      if((typeof id==='number'||(typeof id==='string'&&/^\d+$/.test(id)))&&typeof event==='string'&&typeof amount==='number'){total+=amount;count++;}}
    return {total,count};
  }
  const b64 = bytes=>{let s='';for(let i=0;i<bytes.length;i+=8192)s+=String.fromCharCode(...bytes.subarray(i,i+8192));return btoa(s);};
  const unb64=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
  const hash=async bytes=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(b=>b.toString(16).padStart(2,'0')).join('');
  const brl=n=>n.toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
  const validMonth=m=>/^\d{4}-(0[1-9]|1[0-2])$/.test(m);
  function docFor(month){return view.db.collection('rvWorkbooks').doc(month);}
  function rerender(){if($('rv-workbook'))mount($('rv-workbook'));}
  function status(msg,error=false){view.status=msg;view.error=error;rerender();}
  function authorized(){return view.user?.role==='admin';}
  function attach(db,user,onUpdate){view.db=db;view.user=user;view.onUpdate=onUpdate;}
  async function selectMonth(month){
    if(!authorized()||!validMonth(month))return;
    const token=++view.token;view.month=month;view.loaded=false;view.busy=true;view.book=null;view.bytes=null;view.filename=null;view.storedHash=null;view.index=0;view.status='Carregando arquivo da competência…';view.error=false;rerender();
    try{
      const snap=await docFor(month).get({source:'server'});
      if(token!==view.token)return;
      if(snap.exists){
        const d=snap.data(),bytes=unb64(d.file),digest=await hash(bytes);if(digest!==d.sha256)throw Error('Integridade do arquivo não confirmada.');
        const book=await readWorkbook(bytes);if(token!==view.token)return;
        Object.assign(view,{book,bytes,filename:d.filename,storedHash:digest,status:'Arquivo original salvo na nuvem.',error:false});
      }else view.status='Nenhum arquivo salvo nesta competência. Importe o XLSX original.';
    }catch(e){if(token!==view.token)return;view.status='Não foi possível consultar o armazenamento privado. Confira as regras do Firestore. '+e.message;view.error=true;}
    finally{if(token===view.token){view.loaded=true;view.busy=false;rerender();}}
  }
  async function importFile(file){
    if(!authorized()||!file)return;
    if(!/\.xlsx$/i.test(file.name)||file.size>MAX_FILE){status('Selecione um arquivo XLSX de até 600 KB.',true);return;}
    const token=++view.token;view.busy=true;view.status='Conferindo abas, células e fórmulas…';view.error=false;rerender();
    try{
      const bytes=new Uint8Array(await file.arrayBuffer()),book=await readWorkbook(bytes);
      if(token!==view.token)return;
      Object.assign(view,{book,bytes,filename:file.name,index:0,status:'Arquivo carregado. Confira a competência e salve para migrar para a nuvem.',error:false});
    }catch(e){if(token===view.token){view.status='Não foi possível ler o XLSX: '+e.message;view.error=true;}}
    finally{if(token===view.token){view.busy=false;rerender();}}
  }
  async function save(){
    if(!authorized()||!validMonth(view.month)||!view.bytes||view.busy)return;
    const month=view.month,bytes=view.bytes,filename=view.filename,book=view.book,token=++view.token;
    view.busy=true;status('Salvando arquivo original…');
    try{
      const sha256=await hash(bytes),ref=docFor(month),current=await ref.get({source:'server'});
      if(current.exists&&current.data().sha256!==sha256&&!window.confirm('Já existe um arquivo para '+month+'. Substituir a versão atual, preservando a anterior no histórico?')){view.status='Salvamento cancelado.';return;}
      const data={filename,file:b64(bytes),size:bytes.length,sha256,uploadedAt:firebase.firestore.FieldValue.serverTimestamp(),month};
      await view.db.runTransaction(async tx=>{
        const latest=await tx.get(ref);
        if((latest.exists?latest.data().sha256:null)!==(current.exists?current.data().sha256:null))throw Error('A competência foi alterada em outra sessão. Reabra e confira antes de salvar.');
        if(latest.exists&&latest.data().sha256!==sha256){const old=latest.data();tx.set(ref.collection('versions').doc(old.sha256),old);}
        tx.set(ref,data);
      });
      const saved=await ref.get({source:'server'});
      if(!saved.exists||await hash(unb64(saved.data().file))!==sha256)throw Error('A conferência após salvar não confirmou o arquivo.');
      if(token!==view.token)return;
      view.storedHash=sha256;view.status='Importação concluída. Arquivo original conferido byte a byte.';view.error=false;
      view.onUpdate?.(month,summary(book));
    }catch(e){if(token===view.token){view.status='Arquivo não salvo: '+e.message+'. Os dados continuam apenas nesta sessão.';view.error=true;}}
    finally{if(token===view.token){view.busy=false;rerender();}}
  }
  function download(){if(!view.bytes||!authorized())return;const url=URL.createObjectURL(new Blob([view.bytes],{type:XLSX})),a=document.createElement('a');a.href=url;a.download=view.filename||'remuneracao.xlsx';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
  function table(sheet,styles){
    const occupied=new Set(),merged=new Map();
    for(const m of sheet.merges){merged.set(m.r1+'|'+m.c1,m);for(let r=m.r1;r<=m.r2;r++)for(let c=m.c1;c<=m.c2;c++)if(r!==m.r1||c!==m.c1)occupied.add(r+'|'+c);}
    let h='<div class="rv-sheet-scroll"><table class="rv-sheet-table"><colgroup><col style="width:46px">';
    for(let c=1;c<=sheet.maxCol;c++)h+='<col style="width:'+Math.round(sheet.widths[c]||115)+'px">';
    h+='</colgroup><thead><tr><th>#</th>';
    for(let c=1;c<=sheet.maxCol;c++)h+='<th>'+colName(c)+'</th>';h+='</tr></thead><tbody>';
    for(let r=1;r<=sheet.maxRow;r++){
      h+='<tr><th scope="row">'+r+'</th>';
      for(let c=1;c<=sheet.maxCol;c++){
        const key=r+'|'+c;if(occupied.has(key))continue;const ref=colName(c)+r,cell=sheet.cells[ref],style=styles[cell?.style]||{},m=merged.get(key);
        const css=[style.bold?'font-weight:700':'',style.italic?'font-style:italic':'',style.color?'color:'+style.color:'',style.fill?'background:'+style.fill:'', ['left','right','center'].includes(style.align)?'text-align:'+style.align:typeof cell?.value==='number'?'text-align:right':''].filter(Boolean).join(';');
        const title=[ref,cell?.formula,sheet.notes[ref]].filter(Boolean).join('\n');
        h+='<td style="'+esc(css)+'" title="'+esc(title)+'"'+(m?' rowspan="'+(m.r2-r+1)+'" colspan="'+(m.c2-m.c1+1)+'"':'')+' data-rv-cell="'+ref+'" class="'+(cell?.formula?'rv-formula':'')+'">'+esc(display(cell?.value,style.format))+(sheet.notes[ref]?'<span class="rv-note-mark" aria-label="Comentário"> •</span>':'')+'</td>';
      }h+='</tr>';
    }
    return h+'</tbody></table></div>';
  }
  function mount(root){
    if(!authorized()){root.innerHTML='<div class="banner rose">Acesso exclusivo do administrador.</div>';return;}
    if(!view.month){const now=new Date();const prev=new Date(now.getFullYear(),now.getMonth()-1,1);view.month=prev.getFullYear()+'-'+String(prev.getMonth()+1).padStart(2,'0');}
    const book=view.book, sh=book?.sheets[view.index], sum=summary(book);
    root.innerHTML='<div class="card rv-workspace"><div class="rv-workbook-head"><div><h3>Remuneração Variável</h3><p class="small muted">Planilha original por competência. Resultados e fórmulas preservados, sem recálculo ou arredondamento adicional.</p></div><label>Competência <input type="month" id="rv-w-month" value="'+esc(view.month)+'" '+(view.busy?'disabled':'')+'></label></div><div class="rv-actions"><button type="button" class="btn" id="rv-w-import" '+(view.busy?'disabled':'')+'>Importar XLSX</button><input type="file" id="rv-w-file" accept=".xlsx" '+(view.busy?'disabled':'')+'><button type="button" class="btn primary" id="rv-w-save" '+(!book||view.busy?'disabled':'')+'>Salvar na nuvem</button><button type="button" class="btn" id="rv-w-download" '+(!book?'disabled':'')+'>Baixar original</button></div><div class="rv-status'+(view.error?' rv-error':'')+'" role="status">'+esc(view.status||'Selecione a competência.')+'</div>'+
      (book?'<div class="rv-info"><div><span>Arquivo</span><strong>'+esc(view.filename)+'</strong></div><div><span>Abas</span><strong>'+book.sheets.length+'</strong></div><div><span>Fórmulas</span><strong>'+book.sheets.reduce((n,s)=>n+Object.values(s.cells).filter(c=>c.formula).length,0)+'</strong></div>'+(sum?'<div><span>Total do relatório</span><strong>'+brl(sum.total)+'</strong></div>':'')+'</div><div class="rv-sheet-tabs" role="tablist">'+book.sheets.map((s,i)=>'<button type="button" class="btn '+(view.index===i?'primary':'')+'" role="tab" aria-selected="'+(view.index===i)+'" data-rv-tab="'+i+'">'+esc(s.name)+(s.hidden!=='visible'?' (oculta)':'')+'</button>').join('')+'</div><div class="rv-cell-inspector" id="rv-w-cell">Selecione uma célula para conferir seu endereço, valor bruto e fórmula.</div>'+table(sh,book.styles)+(sh.images.length?'<div class="rv-sheet-images"><h4>Imagens incorporadas na aba</h4>'+sh.images.map((x,i)=>'<img alt="'+esc(x.name)+'" data-rv-image="'+i+'">').join('')+'</div>':''):'<div class="empty">Escolha o arquivo original de remuneração da competência selecionada.</div>')+'</div>';
    $('rv-w-month').onchange=e=>selectMonth(e.target.value);
    $('rv-w-import').onclick=()=>$('rv-w-file').click();$('rv-w-file').onchange=e=>importFile(e.target.files[0]);
    $('rv-w-save').onclick=save;$('rv-w-download').onclick=download;
    root.querySelectorAll('[data-rv-tab]').forEach(b=>b.onclick=()=>{view.index=Number(b.dataset.rvTab);mount(root);});
    root.querySelectorAll('[data-rv-cell]').forEach(td=>td.onclick=()=>{const ref=td.dataset.rvCell,c=sh.cells[ref];$('rv-w-cell').textContent=ref+' | Valor: '+(c?.value===null||c?.value===undefined?'(vazio)':String(c.value))+(c?.formula?' | Fórmula: '+c.formula:'')+(sh.notes[ref]?' | Comentário: '+sh.notes[ref]:'');});
    root.querySelectorAll('[data-rv-image]').forEach(img=>{const i=sh.images[Number(img.dataset.rvImage)];img.src='data:'+i.type+';base64,'+b64(i.data);});
    if(!view.loaded&&!view.busy)selectMonth(view.month);
  }
  async function loadSummary(month){
    if(!authorized()||!validMonth(month))return null;
    try{const snap=await docFor(month).get({source:'server'});if(!snap.exists)return null;const d=snap.data(),bytes=unb64(d.file);if(await hash(bytes)!==d.sha256)return null;return summary(await readWorkbook(bytes));}catch(_){return null;}
  }
  window.DecamRV={attach,mount,loadSummary,readWorkbook,summary,display};
})();
