'use strict';
const $ = selector => document.querySelector(selector);
const all = selector => [...document.querySelectorAll(selector)];
const el = (tag, value) => {
  const node = document.createElement(tag);
  node.textContent = value;
  return node;
};
const menu = $('#links');
// Only the published HTML supplies the token address. Never use wallet or URL values.
(() => {
  const field = $('#ca-address'), button = $('#ca-copy');
  const ca = field.textContent.trim();
  if (!/^[a-zA-Z0-9]{32,64}$/.test(ca)) return;
  field.textContent = ca;
  $('#ca-pending').hidden = true;
  field.hidden = button.hidden = false;
  document.documentElement.classList.add('ca-live');
  let timer;
  const label = button.querySelector('span');
  button.onclick = async () => {
    try {
      await navigator.clipboard.writeText(ca);
      label.textContent = 'Copied';
    } catch {
      window.getSelection()?.selectAllChildren(field);
      label.textContent = 'Select and copy';
    }
    clearTimeout(timer);
    timer = setTimeout(() => { label.textContent = 'Copy'; }, 2500);
  };
})();
function showMenu(open) {
  menu.hidden = !open;
  $('#toggle').setAttribute('aria-expanded', String(open));
  $('#toggle').setAttribute('aria-label', open ? 'Close navigation' : 'Open navigation');
  $('#toggle use').setAttribute('href', open ? '#x' : '#menu');
}
$('#toggle').onclick = () => showMenu(menu.hidden);
document.addEventListener('click', e => {
  if (!e.target.closest('#toggle')) showMenu(false);
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && !menu.hidden) {
    showMenu(false);
    $('#toggle').focus();
  }
});
$('header').onfocusout = e => { if (!$('header').contains(e.relatedTarget)) showMenu(false); };
function topBar() { $('header').classList.toggle('scrolled', scrollY > 32); }
addEventListener('scroll', topBar, {passive:true});
topBar();

for (const b of all('[data-open]')) b.onclick = () => document.getElementById(b.dataset.open).showModal();
for (const d of all('dialog')) {
  d.querySelector('.close').onclick = () => d.close();
  d.addEventListener('click', e => {
    if (e.target !== d) return;
    const r = d.getBoundingClientRect();
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) d.close();
  });
}
const steps = all('.tabs button');
steps.forEach((btn, i) => btn.onclick = () => {
  steps.forEach(b => {
    b.setAttribute('aria-expanded', String(b === btn));
    b.nextElementSibling.hidden = b !== btn;
  });
  $('.illustration').dataset.step = String(i+1);
  $('.seal use').setAttribute('href', ['#wallet-icon','#out','#shield'][i]);
});

function setMotion(reduced) {
  document.documentElement.classList.toggle('reduced', reduced);
  $('#motion').setAttribute('aria-pressed', String(reduced));
}
const motionPreference = matchMedia('(prefers-reduced-motion: reduce)');
let reduce = motionPreference.matches;
try { reduce = JSON.parse(localStorage.getItem('zeclana.reduce')) ?? reduce; } catch {}
setMotion(reduce);
motionPreference.addEventListener?.('change', e => {
  try { if (localStorage.getItem('zeclana.reduce') !== null) return; } catch {}
  setMotion(reduce = e.matches);
});
$('#motion').onclick = () => {
  reduce = !reduce;
  setMotion(reduce);
  try { localStorage.setItem('zeclana.reduce', JSON.stringify(reduce)); } catch {}
};

// A fine mesh of particles behind the emblem. Redraw only when the stage resizes.
function drawField() {
  const canvas = $('#field'), ctx = canvas.getContext('2d');
  const w = canvas.clientWidth, h = canvas.clientHeight, scale = Math.min(devicePixelRatio,2);
  canvas.width = w * scale;
  canvas.height = h * scale;
  ctx.scale(scale,scale);
  let seed = 54891;
  const rand = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const mobile = w <= 800;
  for (let i=0;i<w*h/3500;i++) {
    const x = rand()*w, y = rand()*h, size = rand()*1.5;
    ctx.fillStyle='rgba(185,202,249,' + (rand()*.43) + ')';
    ctx.fillRect(x,y,size,size);
  }
  const gradient = ctx.createLinearGradient(0,0,w,0);
  gradient.addColorStop(0,'#a179fd');
  gradient.addColorStop(.48,'#8254db');
  gradient.addColorStop(.73,'#989aff');
  gradient.addColorStop(1,'#3bdfcc');
  ctx.fillStyle=gradient;
  for(let i=0;i<45;i++) {
    const t=i/44;
    for(let x=0;x<w;x+=mobile?4:5) {
      const u=x/w;
      const y=mobile ? .35+.08*Math.sin(5*u+4*t)+.09*t :
        .78+.13*Math.sin(5.4*u-.7+1.8*t)+.055*Math.sin(11*u+3*t)+.08*t-.19*Math.pow(u,5);
      ctx.globalAlpha=(.11+.23*Math.pow(Math.cos(3*t),4))*(mobile?.52:.36+.64*u);
      ctx.fillRect(x,h*y,1.25,1.25);
    }
  }
}
new ResizeObserver(drawField).observe($('#field'));

// Native ZEC payment links are created locally. The bridge has a separate request flow.
let modules, mode, request, revision=0;
const wallet = $('#wallet'), payment = $('#payment'), address = $('#address'), amount = $('#amount');
function loadScript(src) {
  return new Promise((resolve,reject)=>{
    const script = document.createElement('script');
    script.src = src;
    script.onload = resolve;
    script.onerror = reject;
    document.head.append(script);
  });
}
function clearReview() {
  revision++;
  request = '';
  $('#qr').replaceChildren();
  $('#total').textContent = $('#destination').textContent = $('#manual').value = '';
  $('#launch').removeAttribute('href');
  $('#review').hidden = $('#fallback').hidden = true;
  $('#copy').textContent = 'Copy payment link';
  $('#payment .error').textContent = '';
  payment.hidden = false;
  $('#prepare').disabled = false;
}
function setMode(next) {
  mode = next;
  const send = mode === 'send';
  clearReview();
  payment.reset();
  for(const b of all('[data-mode]')) b.setAttribute('aria-pressed',String(b.dataset.mode===mode));
  $('#instruction').textContent = send ?
    'Prepare a payment here. Your wallet checks the fee and asks you to sign.' :
    'Use your own Zcash address to create a payment link and QR code in this browser.';
  $('label[for="address"]').textContent = send ? 'Recipient address' : 'Your receiving address';
  $('label[for="amount"]').textContent = send ? 'Amount in ZEC' : 'Amount in ZEC (optional)';
  $('#prepare').textContent = send ? 'Review payment' : 'Create request';
}
wallet.onclose = () => {clearReview();payment.reset();};
function loadPayments() {
  modules ??= Promise.all([loadScript('addresses.js'),loadScript('qrcode.js')])
    .then(()=>true).catch(()=>{modules=null;return false;});
  return modules;
}
for(const b of all('[data-wallet]')) b.onclick = () => {
  loadPayments();
  setMode(b.dataset.wallet);
  wallet.showModal();
};
for(const b of all('[data-mode]')) b.onclick = () => {
  if (mode !== b.dataset.mode) setMode(b.dataset.mode);
};
$('#edit').onclick = () => { clearReview(); address.focus(); };
payment.oninput = clearReview;
payment.onsubmit = async e => {
  e.preventDefault();
  const current = ++revision;
  const send = mode === 'send';
  const dest = address.value.trim();
  let value = amount.value.trim();
  const fail = (msg,field) => {
    if(current !== revision) return;
    $('#payment .error').textContent = msg;
    $('#prepare').disabled = false;
    field?.focus();
  };
  if (!/^(u1|zs1)[a-z0-9]+$/.test(dest)) return fail('Use a Zcash mainnet Unified (u1) or Sapling (zs1) address.',address);
  if (value.startsWith('.')) value='0'+value;
  if (send || value) {
    if (!/^(0|[1-9]\d{0,7})(\.\d{1,8})?$/.test(value))
      return fail('Enter a positive ZEC amount with up to 8 decimal places.', amount);
    const [whole,fraction=''] = value.split('.');
    const zats = BigInt(whole + fraction.padEnd(8,'0'));
    if (zats===0n || zats>2100000000000000n) return fail('Enter an amount between 0.00000001 and 21,000,000 ZEC.',amount);
  }
  $('#prepare').disabled = true;
  try {
    if (!await modules || !window.validateZcash) throw Error();
    if (!await validateZcash(dest)) return fail('Check the complete address. It must include an Orchard or Sapling receiver.',address);
    if(current !== revision) return;
    request = 'zcash:'+dest+(value ? '?amount='+value : '');
    const qr = qrcode(0,'M');
    qr.addData(request,'Byte');
    qr.make();
    // The bundled encoder returns paths for the QR matrix only.
    $('#qr').innerHTML = qr.createSvgTag({cellSize:4,margin:16,scalable:true});
    $('#total').textContent = value ? value+' ZEC' : 'Any amount';
    $('#destination').textContent = dest;
    $('#review-intro').textContent = send ?
      'Scan with a Zcash wallet or open the link below. Verify the address, amount, fee and shielded receiver in your wallet before signing.' :
      'Share this QR code or link with the payer. Anyone who has it can read the address and any amount you entered.';
    $('#launch').hidden = !send;
    if(send) $('#launch').href = request;
    payment.hidden = true;
    $('#review').hidden = false;
    wallet.scrollTop=0;
    $('#edit').focus({preventScroll:true});
  } catch { fail('Could not prepare the request. Check that WebAssembly is enabled and reload this page.'); }
};
$('#copy').onclick = async () => {
  const current=revision;
  try {
    await navigator.clipboard.writeText(request);
    if (current!==revision) return;
    $('#copy').textContent='Copied';
    setTimeout(()=>{if (current===revision) $('#copy').textContent='Copy payment link';},2000);
  } catch {
    if(current!==revision)return;
    $('#fallback').hidden=false;
    $('#manual').value=request;
    $('#manual').select();
  }
};

// Read-only Zcash mainnet feed and lookups.
const integer = v => Number(v).toLocaleString('en-US');
const stamp = t => new Date(Number(t)*1000).toLocaleString();
const hash = s => /^[\da-f]{64}$/i.test(s);
const shorten = s => s.slice(0,11)+'…'+s.slice(-9);
const rows = $('#rows');
let latest = [], checked = 0, busy = false;
async function getData(path) {
  const r = await fetch('https://api.zecblock.com/v1/'+path, {
    signal:AbortSignal.timeout(12000),credentials:'omit',cache:'no-store',referrerPolicy:'no-referrer',redirect:'error'
  });
  if(!r.ok) throw Error(r.status===404 ? 'missing':'unavailable');
  const body=await r.json();
  if(!body.data || body.meta?.network!=='mainnet') throw Error('invalid');
  return body.data;
}
function renderFeed(success) {
  const b = latest[0];
  const fresh = success && !!b && Date.now()-checked<120000 && Math.abs(Date.now()-Number(b.timestamp)*1000)<1200000;
  document.body.classList.toggle('online',fresh);
  $('#tip').textContent = b ? (fresh?'Block ':'Last seen ')+integer(b.height) : 'Feed unavailable';
  $('#tip').dataset.short = b ? '#'+integer(b.height) : 'Offline';
  $('#feed').textContent = fresh ? 'Block feed live' : b ? 'Showing older data' : 'Block feed unavailable';
  $('#stamp').textContent = b ? 'Block '+integer(b.height)+' · '+stamp(b.timestamp)+' · Last fetched '+new Date(checked).toLocaleTimeString() : 'Try refreshing or check ZecBlock directly.';
  if(!b) {rows.textContent = 'No block data available.';return;}
  rows.replaceChildren();
  for(const entry of latest){
    const line=el('button','');
    line.className='block';
    line.innerHTML='<span><svg aria-hidden="true"><use href="#cube"/></svg></span>';
    line.firstChild.append(integer(entry.height));
    line.append(el('span',shorten(entry.hash)),el('span',integer(entry.transaction_count)),el('span',new Date(entry.timestamp*1000).toLocaleTimeString()));
    line.onclick=()=>lookup(String(entry.height));
    rows.append(line);
  }
}
async function refresh() {
  if (busy) return;
  busy=true;
  $('#refresh').disabled=true;
  $('#refresh').textContent='Checking...';
  try{
    const list = await getData('blocks?limit=6');
    if (!Array.isArray(list) || !list.length || list.some(b=>!hash(b.hash)||!/^\d+$/.test(b.height)||!Number.isFinite(Number(b.timestamp)))) throw Error();
    latest=list;
    checked=Date.now();
    renderFeed(true);
  } catch { renderFeed(false); }
  $('#refresh').disabled=false;
  $('#refresh').textContent='Refresh';
  busy=false;
}
$('#refresh').onclick=refresh;
refresh();
setInterval(()=>{if(!document.hidden) refresh();},60000);
document.addEventListener('visibilitychange',()=>{if(!document.hidden && Date.now()-checked>60000) refresh();});

const detail=$('#detail'), table=$('#detail dl');
function addRow(name, value) {
  if (value == null) return;
  const cell=el('dd','');
  cell.append(value);
  table.append(el('dt',name),cell);
}
function linked(value,label) {
  const b=el('button',label);
  b.className='more';
  b.onclick=()=>lookup(String(value));
  return b;
}
let serial=0;
detail.onclose=()=>serial++;
async function lookup(input) {
  const raw=input.trim().toLowerCase();
  const id=/^\d{1,3}(,\d{3}){1,2}$/.test(raw) ? raw.replaceAll(',','') : raw;
  const msg=$('#lookup-message');
  if (!/^\d{1,9}$/.test(id) && !hash(id)) {
    msg.textContent='Enter a block height or a 64-character block hash or transaction ID.';
    return;
  }
  const seq=++serial;
  msg.textContent='';
  table.replaceChildren();
  $('#detail-title').textContent='Looking up record...';
  $('#external').hidden=true;
  if(!detail.open) detail.showModal();
  detail.scrollTop=0;
  let block = !hash(id) || id.startsWith('0000');
  try {
    let result;
    const fetchRecord=()=>getData((block?'blocks/':'transactions/')+id);
    try { result=await fetchRecord(); }
    catch(e) {
      if(!hash(id)||e.message!=='missing'||seq!==serial)throw e;
      block=!block;
      result=await fetchRecord();
    }
    if(seq!==serial)return;
    if (block) {
      if(!hash(result.hash)||!/^\d+$/.test(result.height))throw Error();
      $('#detail-title').textContent='Block '+integer(result.height);
      addRow('Block hash',result.hash);
      addRow('Mined',stamp(result.timestamp));
      addRow('Confirmations',result.confirmations);
      addRow('Size',integer(result.size)+' bytes');
      addRow('Transactions',result.transaction_count);
      const ids=(result.transactions||[]).map(t=>t.txid).filter(hash);
      if(ids.length) {
        const list=el('div','');
        ids.slice(0,8).forEach(tx=>list.append(linked(tx,shorten(tx))));
        addRow(ids.length>8?'First 8 transaction IDs':'Transaction IDs',list);
      }
      $('#external').href='https://zecblock.com/block/'+result.height;
    } else {
      if(result.txid!==id) throw Error();
      $('#detail-title').textContent='Transaction';
      addRow('Transaction ID',id);
      addRow('Status',result.status);
      if(result.blockHeight!=null) addRow('Block',linked(result.blockHeight,integer(result.blockHeight)));
      if(result.blockTime) addRow('Block time',stamp(result.blockTime));
      addRow('Confirmations',result.confirmations);
      if(result.feeZat!=null) addRow('Network fee',integer(result.feeZat)+' zats');
      addRow('Size',integer(result.size)+' bytes');
      $('#external').href='https://zecblock.com/tx/'+id;
    }
    $('#external').hidden=false;
  } catch(e) {
    if(seq!==serial)return;
    $('#detail-title').textContent=e.message==='missing'?'No record found':'Lookup unavailable';
    table.append(el('p',e.message==='missing'?'Check the height or ID and try again.':'ZecBlock did not return a usable result. Try again later.'));
  }
}
$('#lookup').onsubmit=e=>{ e.preventDefault(); lookup($('#lookup input').value); };

// Reflections follow the metal silhouette. Glints can spill over its edges.
(() => {
  const hero = $('.hero'), logo = $('.sculpture'), img = logo.querySelector('img');
  const canvas = document.createElement('canvas'), ctx = canvas.getContext('2d');
  if (!ctx || !window.Path2D) return;
  canvas.className = 'shine';
  canvas.setAttribute('aria-hidden', 'true');
  const points = getComputedStyle(img).clipPath.match(/[\d.]+%/g);
  if (!points || points.length < 6) return;
  const metal = new Path2D();
  for (let i = 0; i < points.length; i += 2)
    metal.lineTo(parseFloat(points[i])*10, parseFloat(points[i+1])*10);
  metal.closePath();
  logo.append(canvas);
  const mint = '#69fff1', gold = '#ffbf54', violet = '#c496ff', ice = '#9ad8ff';
  const facets = [
    [913,153,51,mint],[179,604,30,ice],[452,54,38,gold],[754,802,42,violet],
    [565,355,25,mint],[83,772,53,violet],[577,923,40,gold],[269,156,40,ice],
    [903,608,48,ice],[443,823,25,gold],[770,332,38,mint],[118,325,29,violet],
    [573,52,33,gold],[508,490,34,ice],[447,919,26,gold],[435,607,29,violet]
  ];
  function glow(x,y,r,color) {
    const g = ctx.createRadialGradient(x,y,0,x,y,r);
    g.addColorStop(0,'white');
    g.addColorStop(.22,color+'94');
    g.addColorStop(1,color+'00');
    ctx.fillStyle = g;
    ctx.fillRect(x-r,y-r,2*r,2*r);
  }
  function star(x,y,r,color,light,angle) {
    if (light < .02) return;
    ctx.save();
    ctx.translate(x,y);
    ctx.rotate(angle);
    ctx.globalAlpha = light;
    const size = r*(.28+.72*light);
    glow(0,0,size*1.7,color);
    ctx.scale(size,size);
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.moveTo(0,-1);
    ctx.quadraticCurveTo(.07,-.07,1,0);
    ctx.quadraticCurveTo(.07,.07,0,1);
    ctx.quadraticCurveTo(-.07,.07,-1,0);
    ctx.quadraticCurveTo(-.07,-.07,0,-1);
    ctx.fill();
    ctx.globalAlpha = light*.44;
    ctx.fillRect(-1.65,-.012,3.3,.024);
    ctx.restore();
  }
  let visible = false, frame = 0, last = 0, time = 0, pointer = null, burst = null;
  function reflect() {
    ctx.save();
    ctx.clip(metal);
    const progress = (time % 5.6) / 3.3;
    if (progress < 1) {
      const x = progress*1910-480;
      const g = ctx.createLinearGradient(x,500,x+260,584);
      for (const [offset,alpha] of [[0,0],[.23,.11],[.33,.03],[.48,.31],[.515,.52],[.56,.25],[1,0]])
        g.addColorStop(offset,'rgba(231,253,255,'+alpha+')');
      ctx.fillStyle = g;
      ctx.fillRect(0,0,1000,1000);
    }
    if (pointer) {
      ctx.globalAlpha = .53*Math.max(0,1-(time-pointer.start)/1.3);
      glow(pointer.x,pointer.y,202,ice);
      if (time-pointer.start > 1.3) pointer = null;
    }
    ctx.restore();
  }
  function draw(now) {
    frame = requestAnimationFrame(draw);
    if (now-last < 32) return;
    time += Math.min(.06,(now-last)/1000);
    last = now;
    ctx.clearRect(0,0,1000,1000);
    reflect();
    facets.forEach(([x,y,size,tint],i) => {
      const phase = (time + .76 + i*4.57) % 8.1;
      if (phase < 1.68)
        star(x,y,size,tint,Math.sin(phase*Math.PI/1.68)**2,phase*.27-.08);
    });
    // Tiny particles rise alongside the two bright edges.
    for (let i=0; i<24; i++) {
      const p = (time*.21+i*.38197)%1;
      const x = 80+(i*173)%820+16*Math.sin(time+i);
      const y = (i%2 ? 945 : 355)-288*p;
      star(x,y,4+i%8,i%2 ? violet : mint,.8*Math.sin(p*Math.PI)**3,time*.45+i);
    }
    if (burst) {
      const p = Math.min(1,(time-burst.start)/1.12);
      for (let i=0; i<14; i++) {
        const angle = i*2.4, d = (1-(1-p)**3)*(68+i%5*31);
        star(burst.x+d*Math.cos(angle),burst.y+d*Math.sin(angle)-35*p,
          13+i%4*5,[mint,gold,violet][i%3],(1-p)**1.6,angle+p);
      }
      if (p === 1) burst = null;
    }
  }
  function interact(e) {
    if (!frame || e.target.closest('button,a,input')) return;
    const b = logo.getBoundingClientRect();
    const u = (e.clientX-b.left)/b.width-.5, v = (e.clientY-b.top)/b.height-.5;
    // Reverse the image's seven-degree tilt.
    const x = 500+992.55*u-121.87*v, y = 500+121.87*u+992.55*v;
    if (x<45 || x>955 || y<25 || y>970) return;
    pointer = {x,y,start:time};
    if (e.type === 'pointerdown') burst = pointer;
  }
  hero.addEventListener('pointermove',interact,{passive:true});
  hero.addEventListener('pointerdown',interact,{passive:true});
  function resize() {
    const width = Math.min(1400,Math.round(logo.clientWidth*Math.min(devicePixelRatio,2)));
    if (canvas.width === width && canvas.height === width) return;
    canvas.width = canvas.height = width;
    ctx.setTransform(width/1000,0,0,width/1000,0,0);
  }
  function sync() {
    if (visible && !document.hidden && !reduce) {
      resize();
      if (!frame) frame = requestAnimationFrame(draw);
    } else {
      cancelAnimationFrame(frame);
      frame = 0;
      pointer = burst = null;
    }
  }
  new ResizeObserver(resize).observe(logo);
  new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; sync(); }).observe(logo);
  new MutationObserver(sync).observe(document.documentElement,{attributes:true,attributeFilter:['class']});
  document.addEventListener('visibilitychange',sync);
})();
