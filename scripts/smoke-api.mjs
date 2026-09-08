import assert from 'node:assert/strict';
const base='http://localhost:3000';
async function request(path,body,headers={}){const r=await fetch(base+path,{method:body?'POST':'GET',headers:{'Content-Type':'application/json',...headers},...(body?{body:JSON.stringify(body)}:{})});const data=await r.json();return{status:r.status,...data};}
const initial=await request('/api/state');assert.equal(initial.status,200,JSON.stringify(initial));let state=initial.state;let commits=0;
try{
 const mismatch=await request('/api/action',{version:-1,operations:[{type:'create',item:{kind:'shopping',title:'[smoke] no write'}}]});assert.equal(mismatch.status,409);
 const csrf=await request('/api/action',{version:state.version,operations:[{type:'create',item:{kind:'shopping',title:'[smoke] no write'}}]},{Origin:'https://untrusted.invalid'});assert.equal(csrf.status,403);
 const preview=await request('/api/action',{version:state.version,operations:[{type:'create',item:{kind:'expense',title:'[smoke] expensive',amount:999999}}]});assert.equal(preview.status,422);assert.equal(preview.requiresConfirmation,true);
 const payload={version:state.version,operations:[{type:'create',item:{kind:'shopping',title:'[smoke] concurrent',quantity:1}}],summary:'[smoke] concurrency test'};
 const raced=await Promise.all([request('/api/action',payload),request('/api/action',payload)]);assert.deepEqual(raced.map(r=>r.status).sort((a,b)=>a-b),[200,409]);state=raced.find(r=>r.status===200).state;commits++;
 const reloaded=await request('/api/state');assert.equal(reloaded.state.version,state.version);assert.ok(reloaded.state.items.some(i=>i.title==='[smoke] concurrent'));
 const assistant=await request('/api/assistant',{text:'Bugün 420 lira yemek yedim.'});assert.equal(assistant.status,200);assert.equal(assistant.plan.operations[0].item.amount,42000);assert.equal((await request('/api/state')).state.version,state.version,'preview must not write');
 const batch=await request('/api/action',{version:state.version,confirmed:true,operations:[{type:'create',item:{kind:'expense',title:'[smoke] invalid batch',amount:100}},{type:'create',item:{kind:'expense',title:'[smoke] negative',amount:-1}}]});assert.equal(batch.status,400);assert.equal((await request('/api/state')).state.version,state.version);
 const bill=await request('/api/action',{version:state.version,operations:[{type:'create',item:{kind:'bill',title:'[smoke] single bill',amount:9900,date:'2026-09-08'}}],summary:'[smoke] bill create'});assert.equal(bill.status,200);state=bill.state;commits++;const id=state.items.find(i=>i.title==='[smoke] single bill').id;
 const paid=await request('/api/action',{version:state.version,confirmed:true,operations:[{type:'pay',id}],summary:'[smoke] payment'});assert.equal(paid.status,200);state=paid.state;commits++;assert.equal(state.items.find(i=>i.id===id).done,true);assert.equal(state.items.filter(i=>i.referenceId===id).length,1);
 const repeat=await request('/api/action',{version:state.version,confirmed:true,operations:[{type:'pay',id}]});assert.equal(repeat.status,400);
 console.log('API integration: persistence, optimistic concurrency, origin protection, preview, Turkish parsing, batch atomicity and payment idempotency passed.');
}finally{
 while(commits>0){const latest=await request('/api/state');const r=await request('/api/action',{type:'undo',version:latest.state.version});assert.equal(r.status,200);commits--;}
 const final=await request('/api/state');assert.deepEqual(final.state.items,initial.state.items);console.log('Test records undone; original records preserved.');
}
