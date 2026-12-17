// Optional Node 22+ integration test. It exercises real fetch against Java with a tiny simulated DOM.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const root = 'examples/java-lab/src/main/resources/lab/';
const ids = [...readFileSync(root+'index.html','utf8').matchAll(/id="(.*?)"/g)].map(m=>m[1]);
const element=()=>({children:[],showModal(){this.open=true},close(){this.open=false},focus(){},scrollIntoView(){}, append(...items){this.children.push(...items)},replaceChildren(){this.children=[]}});
const page=Object.fromEntries(ids.map(id=>[id,element()]));
const form={};
globalThis.document={getElementById:id=>page[id],createElement:element,querySelector:()=>form};
const origin='http://127.0.0.1:8068';
const realFetch=fetch;
globalThis.fetch=(url,opts)=>realFetch(origin+url,{...opts,headers:{...opts.headers,Origin:origin}});
await import('../'+root+'app.js');
async function wait(){
 for(let i=0;i<150 && page.reset.disabled;i++) await new Promise(resolve=>setTimeout(resolve,50));
 assert.equal(page.reset.disabled,false);
}
async function send(value){
 page.amount.value=value;
 form.onsubmit({preventDefault(){}});
 assert.equal(page.review.open,true);
 await page.confirm.onclick();
 await wait();
}
await wait();
assert.match(page.ada.textContent,/100,000/);
page.amount.value='0.001';
form.onsubmit({preventDefault(){}});
assert.match(page.status.textContent,/decimals/);
page.q3.onclick();
form.onsubmit({preventDefault(){}});
assert.match(page.preview.textContent,/20,000/);
page.edit.onclick();
assert.equal(page.entries.children.length,0);
await send('20000');
assert.equal(page.receipt.open,true);
const id=page.reference.textContent;
page.done.onclick();
page.tech.onclick();
assert.equal(page.behind.hidden,false);
assert.equal(page.journal.children.length,1);
assert.match(page.ada.textContent,/80,000/);
assert.match(page.emeka.textContent,/50,000/);
await page.replay.onclick();
assert.match(page.status.textContent,/Replay/);
assert.equal(page.entries.children.length,1);
page.entries.children[0].children[2].onclick();
assert.equal(page.reference.textContent,id);
page.done.onclick();
await send('90000');
assert.match(page.status.textContent,/Declined/);
page.reset.onclick();
page.no.onclick();
assert.equal(page.entries.children.length,1);
page.reset.onclick();
await page.yes.onclick();
assert.match(page.total.textContent,/130,000/);
assert.equal(page.entries.children.length,0);
console.log('PASS | JavaScript + live loopback API, simulated DOM');
