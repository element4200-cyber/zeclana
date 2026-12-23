'use strict';
(() => {
const api='https://1click.chaindefuser.com/v0/';
const target='nep141:zec.omft.near';
const assets = {
  SOL:{id:'nep141:sol.omft.near',places:9},
  USDC:{id:'nep141:sol-5ce3bf3a31af18be40ba30f721101b4341690186.omft.near',places:6,mint:'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v'},
  USDT:{id:'nep141:sol-c800a4bd850783ccb82c2b2c7e84175443606352.omft.near',places:6,mint:'Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB'},
  ZEC:{id:'1cs_v1:sol:spl:A7bdiYdS5GjqGFtxf17ppRHtDKPkkRqbKtR27dxvQXaS',places:8,mint:'A7bdiYdS5GjqGFtxf17ppRHtDKPkkRqbKtR27dxvQXaS'}
};
const fixed={depositMode:'SIMPLE',swapType:'EXACT_INPUT',depositType:'ORIGIN_CHAIN',destinationAsset:target,refundType:'ORIGIN_CHAIN',recipientType:'DESTINATION_CHAIN',slippageTolerance:100};
const panel=$('#bridge'), message=$('#bridge-error');
let epoch=0, quote=null, timer, polling, active=false, state, cutoff=0, inFlight=false;
const statuses={
  PENDING_DEPOSIT:['Waiting for deposit','If you already sent funds, wait for confirmation. Never send twice.'],
  KNOWN_DEPOSIT_TX:['Transaction detected','Wait for the deposit to confirm.'],
  INCOMPLETE_DEPOSIT:['Incomplete deposit','Do not send again. Check the deposit and refund status with 1Click.'],
  PROCESSING:['Processing','1Click is processing the transfer. Check back for the payout.'],
  SUCCESS:['Transfer completed','Check your Zcash wallet for the payout.'],
  REFUNDED:['Refund issued','Check the Solana refund wallet for the returned funds.'],
  FAILED:['Transfer failed','Do not resend. Contact the provider with your deposit address and transaction ID.']
};
const terminal=s=>['SUCCESS','FAILED','REFUNDED'].includes(s);
function ensure(ok,reason='The provider response did not match the requested route. Do not send funds.') {
  if(!ok) throw Error(reason);
}
function units(s,n) {
  const [whole,part='']=s.trim().split('.');
  ensure(/^([0-9]{1,15})(\.[0-9]+)?$/.test(s.trim()) && part.length<=n,'Enter a positive amount with up to '+n+' decimals.');
  const value=BigInt(whole+part.padEnd(n,'0'));
  ensure(value>0n && value<=18446744073709551615n,'Check the amount. It must be positive and fit the token limit.');
  return String(value);
}
const numeric=s=>typeof s==='string' && /^\d{1,22}$/.test(s);
function format(value,n=8) {
  ensure(numeric(value));
  const s=value.padStart(n+1,'0');
  return s.slice(0,-n)+('.'+s.slice(-n)).replace(/0+$/,'').replace(/\.$/,'');
}
function setView(view) {
  for(const id of ['swap','track','preview-swap','transfer']) $('#'+id).hidden=id!==view;
  $('#swap-tab').setAttribute('aria-pressed',String(view==='swap'||view==='preview-swap'));
  $('#track-tab').setAttribute('aria-pressed',String(view==='track'||view==='transfer'));
  message.textContent='';
  panel.scrollTop=0;
}
function reset(view) {
  epoch++;
  clearInterval(timer);
  clearInterval(polling);
  state=null;active=false;quote=null;inFlight=false;cutoff=0;
  $('#deposit').value='';
  $('#price').replaceChildren();$('#final-price').replaceChildren();
  $('#settled').textContent='';
  $('#transfer-state').textContent=$('#transfer-hint').textContent='';
  $('#instruct').hidden=$('#copy-deposit').hidden=true;
  $('#copy-deposit').textContent='Copy deposit address';
  $('#estimate').textContent='Get quote';
  $('#create-swap').textContent='Get deposit address';
  for(const b of all('#bridge button, #bridge input, #bridge select')) b.disabled=false;
  setView(view);
}
function fail(e){
  message.textContent=e.message||'Unable to reach 1Click. Try again later.';
  message.scrollIntoView({block:'nearest'});
}
async function call(path,body) {
  let response;
  try {
    response=await fetch(api+path,{
      method:body?'POST':'GET',credentials:'omit',cache:'no-store',redirect:'error',referrerPolicy:'no-referrer',
      signal:AbortSignal.timeout(20000),
      ...(body?{headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{})
    });
  } catch {throw Error('Cannot reach 1Click. Check the connection and try again.');}
  const result=await response.json().catch(()=>null);
  if(!response.ok){
    const hint=String(result?.message||'').toLowerCase();
    if(response.status===429) throw Error('1Click is rate limiting requests. Wait a minute and retry.');
    if(response.status===404) throw Error('Transfer not found. Check the deposit address and try again.');
    if(/minimum|too low|too small|amount is less/.test(hint)) throw Error('The amount is below the provider minimum. Try a larger amount.');
    if(/liquidity|no quotes/.test(hint)) throw Error('No liquidity for this amount. Try another amount or asset.');
    throw Error('1Click could not process the request ('+response.status+'). Check the amount and addresses or retry later.');
  }
  ensure(result,'No response from 1Click.');
  return result;
}
async function verify(result,expected,deposit) {
  ensure(RouteChecks.verifyQuoteSignature(result),'Invalid 1Click quote signature. Do not send funds.');
  const q=result.quote,r=result.quoteRequest;
  const symbol=Object.keys(assets).find(s=>assets[s].id===r.originAsset);
  const rules=expected||{...fixed,dry:false};
  ensure(symbol && Object.keys(rules).every(k=>r[k]===rules[k]));
  ensure(!r.appFees?.length && !q.depositMemo && !r.customRecipientMsg && !r.virtualChainRecipient);
  ensure(await validateTransparent(r.recipient) && RouteChecks.wallet(r.refundTo));
  ensure(numeric(q.amountIn) && q.amountIn===r.amount && BigInt(q.amountIn)>0n);
  ensure(numeric(q.minAmountOut) && numeric(q.amountOut) && BigInt(q.minAmountOut)>0n && BigInt(q.minAmountOut)<=BigInt(q.amountOut));
  if(expected) ensure(Math.abs(Date.now()-Date.parse(result.timestamp))<120000,'Quote is stale. Check the system clock and request a new quote.');
  if(!r.dry) {
    ensure(RouteChecks.solana(q.depositAddress) && q.depositAddress!==r.refundTo);
    if(deposit) ensure(q.depositAddress===deposit);
  } else ensure(!q.depositAddress);
  return {q,r,symbol,asset:assets[symbol]};
}
function describe(node,{q,r,symbol,asset},final) {
  const title=el('div',format(q.amountOut)+' ZEC');
  title.className='big-price';
  const dl=el('dl','');
  const row=(name,value)=>dl.append(el('dt',name),el('dd',value));
  row('You send',format(q.amountIn,asset.places)+' '+symbol+' on Solana');
  row('Minimum payout',format(q.minAmountOut)+' ZEC');
  if(numeric(q.withdrawFee))row('Withdrawal fee',format(q.withdrawFee)+' ZEC, included');
  if(numeric(q.refundFee))row('Fee if refunded',format(q.refundFee,asset.places)+' '+symbol);
  if(Number.isFinite(q.timeEstimate))row('Estimated time',Math.ceil(q.timeEstimate/60)+' min');
  node.replaceChildren(el('p',final?'Final quote · estimated payout':'Estimated payout'),title,dl);
  if(asset.mint) node.append(el('label',symbol+' mint on Solana'),el('code',asset.mint));
  node.append(el('label','Zcash destination'),el('code',r.recipient),el('label','Solana refund wallet'),el('code',r.refundTo));
}
function mintNote() {
  const asset=assets[$('#token').value];
  $('#mint-note').textContent=asset.mint?'Check the Solana token mint: '+asset.mint:'Keep enough SOL for the Solana network fee.';
}
$('#token').onchange=mintNote;
mintNote();
for(const btn of all('[data-bridge]')) btn.onclick=()=>{
  loadPayments();
  panel.showModal();
  if(quote && !quote.r.dry) {tick();poll();if(!terminal(state))track(false);}
};
panel.onclose=()=>{
  epoch++; clearInterval(polling);clearInterval(timer);inFlight=false;
  if(!quote || quote.r.dry) {reset('swap'); $('#swap').reset(); mintNote();}
  else {$('#update-swap').disabled=false;$('#tracking-id').value=quote.q.depositAddress;}
};
$('#swap-tab').onclick=()=>{if($('#swap-tab').getAttribute('aria-pressed')==='false')reset('swap');};
$('#track-tab').onclick=()=>{if($('#track-tab').getAttribute('aria-pressed')==='false'||!$('#transfer').hidden)reset('track');};
$('#new-swap').onclick=()=>{reset('swap');$('#swap').reset();mintNote();};
$('#change-swap').onclick=()=>reset('swap');
async function requestQuote(dry) {
  const seq=++epoch;
  const b=dry?$('#estimate'):$('#create-swap');
  message.textContent='';
  b.disabled=true;b.textContent='Checking route...';
  for(const field of all('#swap input, #swap select'))field.disabled=true;
  try{
    ensure(await loadPayments(),'Reload the page to enable address checks.');
    const asset=assets[$('#token').value],recipient=$('#receive-zec').value.trim(),refundTo=$('#return-sol').value.trim();
    const amount=units($('#give').value,asset.places);
    ensure(await validateTransparent(recipient),'Use a valid transparent Zcash mainnet address starting with t1 or t3.');
    ensure(RouteChecks.wallet(refundTo) && !Object.values(assets).some(a=>a.mint===refundTo),'Use a standard Solana wallet you control for refunds. Do not use a token mint or exchange address.');
    if(!dry) ensure(quote?.r.dry && quote.r.amount===amount && quote.r.recipient===recipient && quote.r.refundTo===refundTo && quote.r.originAsset===asset.id);
    if(seq!==epoch)return;
    const body={...fixed,dry,originAsset:asset.id,amount,recipient,refundTo,deadline:new Date(Date.now()+600000).toISOString()};
    const checked=await verify(await call('quote',body),body);
    if(seq!==epoch)return;
    if(dry){
      describe($('#price'),checked,false);
      quote=checked;
      setView('preview-swap');
    } else {
      const end=Math.min(Date.parse(checked.q.deadline||body.deadline),Date.parse(body.deadline));
      ensure(end>Date.now()+60000,'Deposit window too short. Get a fresh quote.');
      quote=checked;
      displayTransfer(checked,true,end);
    }
  }catch(e){if(seq===epoch)fail(e);}
  finally{
    if(seq===epoch){
      b.textContent=dry?'Get quote':'Get deposit address';
      b.disabled=false;
      for(const field of all('#swap input, #swap select'))field.disabled=false;
    }
  }
}
$('#swap').onsubmit=e=>{e.preventDefault();if(!$('#estimate').disabled) requestQuote(true);};
$('#create-swap').onclick=()=>requestQuote(false);
function tick() {
  const left=Math.floor((cutoff-Date.now())/1000);
  const eligible=active && state==='PENDING_DEPOSIT' && left>30;
  $('#instruct').hidden=$('#copy-deposit').hidden=!eligible;
  if(eligible) $('#ttl').textContent='Time left '+Math.floor(left/60)+':'+String(left%60).padStart(2,'0')+' · '+new Date(cutoff).toLocaleTimeString()+' deadline';
  if(state==='PENDING_DEPOSIT' && !eligible) {
    $('#transfer-state').textContent=left<=30?'Deposit window closed':'Tracking only';
    $('#transfer-hint').textContent='Do not send to this address. If already sent, track the original transfer. Otherwise request a new quote.';
  }
}
function updateStatus(result){
  const d=result.swapDetails||{};
  ensure(Object.hasOwn(statuses,result.status),'Unrecognized transfer status. Do not send funds.');
  state=result.status;
  if(state!=='PENDING_DEPOSIT')active=false;
  const [title,hint]=statuses[state];
  $('#transfer-state').textContent=title;
  $('#transfer-hint').textContent=hint;
  const info=$('#settled');
  info.replaceChildren();
  if(state==='REFUNDED' && numeric(d.refundedAmount))info.append('Refunded '+format(d.refundedAmount,quote.asset.places)+' '+quote.symbol+'. ');
  if(state==='SUCCESS' && numeric(d.amountOut))info.append('Payout '+format(d.amountOut)+' ZEC. ');
  for(const tx of d.destinationChainTxHashes||[]){
    if(!/^[a-f0-9]{64}$/i.test(tx.hash))continue;
    const link=el('a','View payout on ZecBlock ↗');
    link.href='https://zecblock.com/tx/'+tx.hash;link.target='_blank';link.rel='noopener';info.append(link);
  }
  if(terminal(state))clearInterval(polling);
  tick();
}
function displayTransfer(verified,created,end,info) {
  describe($('#final-price'),verified,true);
  active=created;cutoff=end;
  $('#deposit').value=$('#tracking-id').value=verified.q.depositAddress;
  $('#send-once').textContent='Check the final rate and both wallets above. From your Solana wallet, send exactly '+format(verified.q.amountIn,verified.asset.places)+' '+verified.symbol+' once to the address below. Compare every character before approval.';
  setView('transfer');
  updateStatus(info||{status:'PENDING_DEPOSIT'});
  poll();
}
async function track(manual) {
  if(inFlight)return;
  const seq=epoch;
  const id=manual?$('#tracking-id').value.trim():quote.q.depositAddress;
  inFlight=true;
  $('#update-swap').disabled=$('#check-swap').disabled=true;
  message.textContent='';
  try {
    ensure(await loadPayments(),'Reload the page to enable address checks.');
    ensure(RouteChecks.solana(id),'Enter a valid Solana deposit address.');
    if(seq!==epoch)return;
    const result=await call('status?depositAddress='+encodeURIComponent(id));
    const verified=await verify(result.quoteResponse,null,id);
    ensure(Object.hasOwn(statuses,result.status));
    if(seq!==epoch)return;
    if(manual) {
      quote=verified;
      displayTransfer(verified,false,Date.parse(verified.q.deadline||verified.r.deadline),result);
    } else {
      ensure(['recipient','refundTo','amount','originAsset'].every(k=>verified.r[k]===quote.r[k]));
      updateStatus(result);
    }
  }catch(e){
    if(seq!==epoch)return;
    if(manual)fail(e);
    else {
      message.textContent='Status check failed. Do not repeat a payment. '+e.message;
      if(state==='PENDING_DEPOSIT') {active=false;tick();}
    }
  }finally{
    if(seq===epoch){inFlight=false;$('#update-swap').disabled=$('#check-swap').disabled=false;}
  }
}
function poll() {
  clearInterval(polling);clearInterval(timer);
  if(terminal(state))return;
  timer=setInterval(tick,1000);
  polling=setInterval(()=>{if(!document.hidden && panel.open)track(false);},10000);
}
$('#track').onsubmit=e=>{e.preventDefault();track(true);};
$('#update-swap').onclick=()=>track(false);
$('#copy-deposit').onclick=async()=>{
  tick();if($('#copy-deposit').hidden)return;
  try{
    await navigator.clipboard.writeText($('#deposit').value);
    $('#copy-deposit').textContent='Copied. Verify the address in your wallet.';
  }catch{$('#deposit').select();message.textContent='Select and copy the full deposit address.';}
};
})();
