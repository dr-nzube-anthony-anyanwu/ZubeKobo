'use strict';
const el=id=>document.getElementById(id);
const fmt=k=>new Intl.NumberFormat('en-NG',{style:'currency',currency:'NGN'}).format(k/100);
let session='', last=null, busy=false, uncertain=false, draft='';
function lock(value){
  busy=value;
  el('send').disabled=busy||!session||uncertain;
  el('replay').disabled=busy||!last||!session||uncertain;
  el('retry').hidden=!uncertain;
  for(const id of ['reset','retry']) el(id).disabled=busy;
  for(const id of ['q1','q2','q3','amount']) el(id).disabled=busy||uncertain;
}
function node(tag,text){
  const element=document.createElement(tag);
  element.textContent=text;
  return element;
}
function receipt(entry){
  el('paid').textContent=fmt(entry.credit);
  el('reference').textContent=entry.id;
  el('receipt').showModal();
}
function show(data){
  for(const name of ['ada','emeka']) el(name).textContent=fmt(data[name]);
  el('total').textContent=fmt(data.ada+data.emeka);
  const n=data.entries.length;
  el('count').textContent=n+(n===1?' transfer':' transfers');
  el('entries').replaceChildren();
  el('journal').replaceChildren();
  for(const item of data.entries.slice().reverse()){
    const row=node('div','');
    row.className='row';
    const info=node('div','');
    info.append(node('strong','To Emeka'),node('small','Ref '+item.id.slice(0,8)));
    const open=node('button','Receipt');
    open.onclick=()=>receipt(item);
    row.append(info,node('strong',fmt(item.debit)),open);
    el('entries').append(row);
    el('journal').append(node('p','Ref '+item.id.slice(0,8)+' · Ada '+fmt(item.debit)+' · Emeka +'+fmt(item.credit)+' · Net '+fmt(item.debit+item.credit)));
  }
  const message=data.status==='READY'?'Ready to send demo funds.':
    data.status==='POSTED'?'Transfer successful.':'Declined. Insufficient funds.';
  el('status').textContent=(data.replay?'Replay · no new debit. ':'')+message;
  el('proofStatus').textContent=data.id?el('status').textContent+' Ref '+data.id.slice(0,8):'Send money to see a pair of entries.';
  if(data.status==='POSTED'&&(!data.replay||uncertain)) receipt(data.entries.find(e=>e.id===data.id));
}
async function request(command){
  if(busy) return;
  lock(true);
  el('status').textContent=command?'Checking transfer…':'Opening your demo account…';
  try{
    const headers={'X-Lab':'1'};
    if(session) headers['X-Session']=session;
    if(command) headers['Idempotency-Key']=command.key;
    const response=await fetch(command?'/send':'/start',{
      method:'POST',headers,body:command?.amount,signal:AbortSignal.timeout(6000)
    });
    const data=await response.json();
    if(!response.ok){
      if(response.status===401){
        session='';last=null;uncertain=false;
        el('entries').replaceChildren();
        el('journal').replaceChildren();
        for(const id of ['ada','emeka','total','count']) el(id).textContent='—';
      }
      el('status').textContent=response.status===422?'Check the amount and try again.':
        response.status===401?'Session expired. Reset the demo to start again.':
        data.error+' · Reset the demo or restart Java.';
      el('proofStatus').textContent=el('status').textContent;
      return;
    }
    if(!command){session=response.headers.get('X-Session');el('amount').value='20000';}
    last=command;
    show(data);
    uncertain=false;
  }catch{
    if(command){last=command;uncertain=true;el('amount').value=command.amount;}
    el('status').textContent=command?'No confirmed reply. Retry safely with the original request.':'Could not start. Check the Java terminal and reload.';
    if(command) el('status').scrollIntoView({block:'center'});
    el('proofStatus').textContent=el('status').textContent;
  }finally{lock(false);}
}
document.querySelector('form').onsubmit=e=>{
  e.preventDefault();
  if(uncertain||busy||!session) return;
  draft=el('amount').value.trim();
  if(!/^[0-9]{1,7}([.][0-9]{1,2})?$/.test(draft)||Number(draft)<=0||Number(draft)>1000000){
    el('status').textContent='Enter ₦0.01 to ₦1,000,000 with up to two decimals and no commas.';
    return;
  }
  el('preview').textContent=fmt(Math.round(Number(draft)*100));
  el('review').showModal();
};
el('confirm').onclick=()=>{
  el('review').close();
  return request({key:crypto.randomUUID(),amount:draft});
};
el('edit').onclick=()=>el('review').close();
el('done').onclick=()=>el('receipt').close();
el('print').onclick=()=>window.print();
el('replay').onclick=el('retry').onclick=()=>request(last);
el('reset').onclick=()=>el('restart').showModal();
el('no').onclick=()=>el('restart').close();
el('yes').onclick=()=>{el('restart').close();return request(null);};
el('tech').onclick=()=>{el('behind').hidden=false;el('closeTech').focus();el('behind').scrollIntoView();};
el('closeTech').onclick=()=>{el('behind').hidden=true;el('tech').focus();};
for(const [i,value] of ['5000','10000','20000'].entries()){
  el('q'+(i+1)).onclick=()=>{el('amount').value=value;};
}
request(null);
