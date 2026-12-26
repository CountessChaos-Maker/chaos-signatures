// ==UserScript==
// @name         Chaos Signature
// @namespace    ChaosSignatures
// @version      1.2.0
// @match        https://www.torn.com/*
// @match        https://torn.com/*
// @run-at       document-end
// @noframes
// @grant        GM.getValue
// @grant        GM.setValue
// @grant        GM.deleteValue
// @grant        GM.xmlHttpRequest
// @connect      api.torn.com
// @connect      chaos-signature-publisher.onrender.com
// @connect      countesschaos-maker.github.io
// ==/UserScript==
(() => {
  'use strict';
  if (window.top !== window.self) return;
  const stats = {
    snow_globes: 'Snow globes collected', ornaments: 'Ornaments collected',
    christmas_bucks: 'Christmas Bucks', prize_coupons: 'Prize coupons',
    known_spawn_bonus_percent: 'Item spawn bonus', seconds: 'Total time sentenced',
    arrests: 'Arrests on record', busts: 'Unauthorised releases', escapes: 'Escaped custody',
    offences: 'Known offences', warrant: 'Outstanding warrant'
  };
  function publicUrl(value, png = false) {
    if (typeof value !== 'string' || !/^https:\/\//i.test(value)) throw Error();
    const url = new URL(value);
    if (url.username || url.password || url.search || url.hash || url.port ||
        !/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(url.hostname) ||
        /\.(localhost|local|internal|test|invalid)$/i.test(url.hostname) ||
        (png && !/\.png$/i.test(url.pathname))) throw Error();
    return url.href;
  }
  const host = document.createElement('div');
  host.id='chaos-signature-dock-player';
  document.body.append(host);
  const root = host.attachShadow({mode:'closed'});
  root.innerHTML = `<style>
    :host {all:initial;position:fixed;left:0;top:0;width:max-content;z-index:2147483646;color-scheme:dark}
    * {box-sizing:border-box} [hidden]{display:none!important}
    section,button,input,select,textarea {font:15px/1.4 system-ui,sans-serif;color:#fafafa}
    section {width:min(350px,calc(100vw - 20px));max-height:calc(100dvh - 8px - 62px);overflow:auto;
      background:#19191b;border:1px solid #ff974c;border-radius:9px;padding:12px;margin-bottom:6px}
    h2{font-size:18px;margin:0 0 8px;color:#ffa25c} p{margin:8px 0}
    label{display:block;margin:6px 0} input:not([type=checkbox]),select,textarea{display:block;width:100%;padding:7px;background:#101012;border:1px solid #777;border-radius:5px;font-size:16px}
    button{cursor:pointer;background:#303033;border:1px solid #a55e31;border-radius:6px;min-height:42px;padding:5px 10px;margin:2px}
    section{position:fixed;margin:0} button:disabled{opacity:.5}
    #launch{display:block;white-space:nowrap;min-height:0;margin:0;padding:4px 6px;font:13px system-ui;border-radius:4px;background:#242124;border-color:#ff974c}
    img{display:block;max-width:100%;max-height:155px;margin:8px auto} fieldset{display:grid;grid-template-columns:1fr 1fr;border:1px solid #555}
    fieldset label{margin:0;padding:5px 0;font-size:14px} textarea{resize:vertical}
  </style><section hidden><h2>Chaos Signature</h2><label>Torn API key · Public access<input type="password" autocomplete="off" spellcheck="false" placeholder="Enter or replace key"></label>
    <button id="check">Verify signature</button><button id="clear">Clear key</button>
    <div id="kerpo" hidden><p>Sync shares five criminal-record totals with Chaos. Full Access is needed for your jail history.</p>
    <button id="sync">Enable / sync now</button><button id="stop">Stop sync</button>
    <p id="syncState" aria-live="polite"></p><p id="pair" style="overflow-wrap:anywhere"></p></div>
    <div id="result" hidden><img alt="Approved signature" referrerpolicy="no-referrer">
    <label>Signature HTML<textarea readonly rows="3"></textarea></label><button id="copy">Copy Code</button>
    <p>Open your Profile → Settings → Profile Signature. Click the { } Source Code button at the bottom right of the text panel. Paste the copied code. Click { } again to close source view, then Save.</p></div><p role="status"></p></section><button id="launch" aria-expanded="false">Signatures</button>`;
  const $ = selector => root.querySelector(selector);
  const panel = $('section'), status = $('[role=status]'), launch = $('#launch');
  // Lay out both slots in the same order regardless of userscript startup order.
  const chatRoots = '#chatRoot,#chat-root,#chatRootContainer,[id*="chat" i],[class*="chat-box" i],[class*="chatBox" i],[class*="chat-root" i]';
  const settings = '[aria-label*="setting" i],[title*="setting" i],[class*="setting" i],[data-testid*="setting" i],[class*="gear" i],[id*="chat-setting" i]';
  const visible = r => r.width > 0 && r.height > 0 && r.right > 0 && r.bottom > 0 && r.left < innerWidth && r.top < innerHeight;
  let gear, frame = 0;
  function layout() {
    const quick = document.getElementById('oops-standalone-chat-helper')?.shadowRoot;
    const q = quick?.querySelector('#launch')?.getBoundingClientRect();
    if (!gear?.isConnected || !visible(gear.getBoundingClientRect())) {
      gear = Array.from(document.querySelectorAll(settings)).find(el =>
        el.closest(chatRoots) && visible(el.getBoundingClientRect()) && el.getBoundingClientRect().width <= 80);
    }
    const g = gear?.getBoundingClientRect();
    const reference = q && visible(q) ? q : g;
    const blocked = [];
    if (gear) {
      const dock = gear.closest('#chatRoot,#chat-root,#chatRootContainer') || gear.closest(chatRoots);
      for (let el = gear; el && el.parentElement !== document.body; el = el.parentElement) {
        if (el === dock && el.getBoundingClientRect().width > g.width * 2) break;
        for (const sibling of el.parentElement.children) {
          if (sibling === el) continue;
          const r = sibling.getBoundingClientRect();
          if (visible(r) && r.height < innerHeight * .95) blocked.push(r);
        }
      }
      for (const el of dock.querySelectorAll('button,[role="tab"],input,textarea,[contenteditable="true"],[role="textbox"]')) {
        const r = el.getBoundingClientRect();
        if (visible(r)) blocked.push(r);
      }
      blocked.push(g);
    }
    if (q && visible(q)) blocked.push(q);
    const quickPanel = quick?.querySelector('article')?.getBoundingClientRect();
    if (quickPanel && visible(quickPanel)) blocked.push(quickPanel);
    const height = q && visible(q) ? q.height : launch.offsetHeight;
    launch.style.height = q && visible(q) ? q.height+'px' : '';
    const gap = 4, edge = 3;
    let right = reference ? reference.left-gap : innerWidth-edge;
    const row = Math.max(edge, Math.min(innerHeight-height-edge,
      reference ? reference.top+(reference.height-height)/2 : innerHeight-height-edge));
    for (const role of ['player','owner']) {
      const slot = document.getElementById('chaos-signature-dock-'+role);
      if (!slot) continue;
      const width = slot.getBoundingClientRect().width;
      let left = Math.min(right-width,innerWidth-width-edge), top = row;
      // Scan left across occupied chat controls. Wrap above the dock on narrow screens.
      for (;;) {
        if (left < edge) {
          left = Math.max(edge, Math.min(innerWidth-width-edge,(reference?.right ?? innerWidth)-width));
          top -= height+gap;
          if (top < edge) { top=edge; break; }
        }
        const hits = blocked.filter(r => left < r.right && left+width > r.left && top < r.bottom && top+height > r.top);
        if (!hits.length) break;
        left = Math.min(...hits.map(r => r.left))-width-gap;
      }
      blocked.push({left,top,right:left+width,bottom:top+height});
      right=left-gap;
      if (slot !== host) continue;
      host.style.left=left+'px'; host.style.top=top+'px';
      panel.style.left=Math.max(edge,Math.min(left+width-panel.offsetWidth,innerWidth-panel.offsetWidth-edge))+'px';
      panel.style.bottom=(innerHeight-top+gap)+'px';
      panel.style.maxHeight=Math.max(0,top-gap-edge)+'px';
    }
  }
  function scheduleLayout() {
    if (!frame) frame=requestAnimationFrame(()=>{ frame=0; layout(); });
  }
  new MutationObserver(scheduleLayout).observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:['class','hidden','aria-expanded']});
  new ResizeObserver(scheduleLayout).observe(host);
  window.addEventListener('resize',scheduleLayout);
  window.addEventListener('scroll',scheduleLayout,true);
  // The helper positions its button inside its own shadow root after Torn's layout.
  setInterval(()=>{ if (!document.hidden) scheduleLayout(); },400);
  scheduleLayout();
  launch.onclick = () => {
    scheduleLayout();
    panel.hidden = !panel.hidden;
    launch.setAttribute('aria-expanded', String(!panel.hidden));
    toggle();
  };

  const api = 'https://api.torn.com/v2/user/basic';
  const list = 'https://countesschaos-maker.github.io/chaos-signatures/approved-signatures.json';
  const pda = typeof PDA_httpGet === 'function' || typeof PDA_storage !== 'undefined';
  const input = $('input'), result = $('#result'), source = $('textarea'), pic = $('img');
  let generation = 0, edits = Promise.resolve();
  function reset(message) {
    $('#kerpo').hidden = true;
    result.hidden = true; source.value = ''; pic.removeAttribute('src');
    status.textContent = message;
    return ++generation;
  }
  function changeKey(value) {
    edits = edits.catch(() => {}).then(() => {
      if (pda) return value ? PDA_storage.set('key',value) : PDA_storage.delete('key');
      return value ? GM.setValue('key',value) : GM.deleteValue('key');
    });
    return edits;
  }
  async function json(url, headers = {}, timeout = 30000) {
    const request = pda ? PDA_httpGet(url, headers) : GM.xmlHttpRequest({
      method:'GET', url, headers, anonymous:true, redirect:'error', nocache:true, timeout
    });
    let timer;
    try {
      const deadline = new Promise((_, reject) => { timer = setTimeout(() => reject(Error('Request timed out.')),timeout); });
      const response = await Promise.race([request, deadline]);
      if (response.status !== 200) throw Error();
      return JSON.parse(response.responseText);
    } finally { clearTimeout(timer); }
  }
  function findApproved(rows,id) {
    if (!Array.isArray(rows)) throw Error();
    const seen = new Set();
    for (const row of rows) {
      if (!row || Object.keys(row).sort().join() !== 'artworkUrl,imageUrl,statIds,tornId' ||
          typeof row.tornId !== 'string' || !/^[1-9]\d{0,14}$/.test(row.tornId) || seen.has(row.tornId) ||
          !Array.isArray(row.statIds) || !row.statIds.every(s => typeof s === 'string' && Object.hasOwn(stats,s))) throw Error();
      publicUrl(row.artworkUrl); publicUrl(row.imageUrl,true); seen.add(row.tornId);
    }
    return rows.find(row => row.tornId === id);
  }
  async function verify(copy = false) {
    const ticket = reset('Checking signature…');
    let failure = 'Device storage unavailable. Check your userscript manager.';
    try {
      const replacement = input.value.trim();
      input.value = '';
      if (replacement) { syncRevision++; await save('kerpoEnabled',false); await changeKey(replacement); }
      await edits;
      const key = pda ? await PDA_storage.get('key','') : await GM.getValue('key','');
      if (ticket !== generation) return;
      if (!key) { status.textContent = 'Enter your Torn API key.'; return; }
      failure = 'Could not verify your key with Torn. Check your connection and retry.';
      const identity = await json(api,{Authorization:'ApiKey ' + key});
      if (ticket !== generation) return;
      if ([1,2,13].includes(identity.error?.code)) { status.textContent = 'Invalid Torn API key. Enter a replacement.'; return; }
      if (!Number.isSafeInteger(identity.profile?.id) || identity.profile.id < 1) throw Error();
      $('#kerpo').hidden = identity.profile.id !== 4606694;
      failure = 'Could not verify the approvals list. Check your connection and retry.';
      const rows = await json(list + '?t=' + Date.now());
      const entry = findApproved(rows,String(identity.profile.id));
      if (ticket !== generation) return;
      if (!entry) { status.textContent = 'Waiting for Chaos to approve your signature.'; return; }
      pic.src = publicUrl(entry.imageUrl,true);
      const tag = document.createElement('img'); tag.src = pic.src;
      source.value = tag.outerHTML; result.hidden = false; status.textContent = 'Approved';
      if (copy) {
        try { await navigator.clipboard.writeText(source.value); if (ticket === generation) status.textContent = 'Code copied.'; }
        catch { if (ticket === generation) { source.select(); status.textContent = 'Select Copy to copy the highlighted code.'; } }
      }
    } catch { if (ticket === generation) reset(failure); }
  }
  const syncPeriod = 30 * 60 * 1000;
  const read = (k,d) => pda ? PDA_storage.get(k,d) : GM.getValue(k,d);
  const save = (k,v) => pda ? PDA_storage.set(k,v) : GM.setValue(k,v);
  const hex = bytes => Array.from(bytes,n => n.toString(16).padStart(2,'0')).join('');
  const syncState = $('#syncState');
  let syncRevision = 0, busy = false;
  async function snapshot(get, checkpoint, progress, check) {
    const s = {...checkpoint.totals};
    const floor = Math.max(0,checkpoint.high-60);
    const retained = new Map(checkpoint.recent);
    const seen = new Set(retained.keys()), cursors = new Set();
    let high = checkpoint.high, cursor = {};
    for (let page=1; ; page++) {
      check(); progress('Reading jail history · page '+page);
      const params = {cat:45,limit:100,sort:'DESC',...cursor};
      if (floor) params.from = floor;
      const {log,_metadata} = await get('log',params);
      if (!Array.isArray(log)) throw Error('Full Access jail logs unavailable.');
      for (const row of log) {
        if (!Number.isSafeInteger(row.timestamp) || row.timestamp < 0) throw Error('Invalid log timestamp.');
        high = Math.max(high,row.timestamp);
        const kind = row.details?.id;
        if (row.timestamp<floor || ![5350,5351,5361].includes(kind)) continue;
        if (!row.id || typeof row.id!=='string') throw Error('Missing log ID.');
        if (seen.has(row.id)) continue;
        seen.add(row.id); retained.set(row.id,row.timestamp);
        if (kind===5350) {
          if (!Number.isSafeInteger(row.data?.time) || row.data.time<0) throw Error('Missing sentence length.');
          s.seconds+=row.data.time; s.arrests++;
        } else if (kind===5351) s.escapes++;
        else s.busts++;
      }
      const prev = _metadata?.links?.prev;
      if (!log.length || (!prev && log.length<100)) break;
      const token = (prev && new URL(prev,'https://api.torn.com').searchParams.get('nanostamp')) || _metadata?.nanostamp;
      cursor = token ? {nanostamp:String(token)} : {to:Math.min(...log.map(r=>r.timestamp))};
      const marker=JSON.stringify(cursor);
      if (cursors.has(marker)) throw Error('Incomplete log pagination. Retry later.');
      cursors.add(marker);
      await new Promise(resolve=>setTimeout(resolve,1200));
    }
    s.offences=(await get('criminalrecord')).criminalrecord?.total;
    if (!Object.values(s).every(n=>Number.isSafeInteger(n)&&n>=0)) throw Error('Incomplete criminal record.');
    return {totals:s, high, recent:Array.from(retained).filter(([,ts])=>ts>=high-60)};
  }
  async function sync(manual) {
    if (busy) return;
    busy=true;
    const revision=syncRevision;
    const check=()=>{if (revision!==syncRevision) throw Error('Sync stopped.');};
    const run=async()=>{
      if (!manual && (!await read('kerpoEnabled',false) || Date.now()<await read('kerpoDue',0))) return;
      const key=await read('key','');
      if (!key) return;
      const get=async(path,params={})=>{
        check();
        let data;
        try { data=await json('https://api.torn.com/v2/user/'+path+'?'+new URLSearchParams(params),{Authorization:'ApiKey '+key}); }
        catch { throw Error('Could not reach Torn while reading '+path+'. Tap Enable / sync now to retry.'); }
        if (data.error) throw Error('Torn API error '+Number(data.error.code)+' reading '+path+'.');
        return data;
      };
      await save('kerpoDue',Date.now()+syncPeriod);
      if ((await get('basic')).profile?.id!==4606694) throw Error('Sync is paired to Kerpo only.');
      check();
      if (manual) await save('kerpoEnabled',true);
      let device=await read('kerpoDevice','');
      if (!device) {
        device=hex(crypto.getRandomValues(new Uint8Array(32)));
        await save('kerpoDevice',device);
      }
      const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(device));
      $('#pair').textContent='Share this pairing code privately with Chaos: '+hex(new Uint8Array(digest));
      let config;
      try { config=await json(list.replace('approved-signatures.json','publisher.json')+'?t='+Date.now()); }
      catch { throw Error('Pairing code ready. Waiting for Chaos to connect the publisher.'); }
      if (config?.origin!=='https://chaos-signature-publisher.onrender.com') throw Error('Publisher configuration unavailable.');
      syncState.textContent='Waking the publisher. This can take a minute…';
      try { await json(config.origin+'/health',{},120000); }
      catch { throw Error('Could not reach the publisher. Allow connections to chaos-signature-publisher.onrender.com in your userscript manager, then retry.'); }
      const prior=await read('kerpoRecord',{totals:{seconds:0,arrests:0,busts:0,escapes:0},high:0,recent:[]});
      const next=await snapshot(get,prior,msg=>{syncState.textContent=msg;},check);
      check(); await save('kerpoRecord',next); check();
      const headers={Authorization:'Bearer '+device,'Content-Type':'application/json'};
      const body=JSON.stringify(next.totals);
      const url=config.origin+'/sync';
      let response;
      syncState.textContent='Sending the five totals to Chaos…';
      try {
        response=pda ? await PDA_httpPost(url,headers,body) : await GM.xmlHttpRequest({
          method:'POST',url,headers,data:body,anonymous:true,redirect:'error',timeout:120000
        });
      } catch { throw Error('Publisher upload failed. Totals saved on this device. Tap Enable / sync now to retry.'); }
      check();
      if (response.status===403) throw Error('Waiting for Chaos to pair this device.');
      if (response.status!==200) throw Error('Publisher returned HTTP '+Number(response.status)+'. Totals saved. Tap Enable / sync now to retry.');
      syncState.textContent=JSON.parse(response.responseText).state==='published' ?
        'Signature published. Pages may take a moment.' : 'Totals received. Waiting for Chaos to approve the preview.';
    };
    try {
      if (navigator.locks) await navigator.locks.request('chaos-kerpo-sync',{ifAvailable:true},lock=>lock && run());
      else await run();
    } catch (err) { syncState.textContent=err?.message || 'Could not access device storage or sync lock. Reload Torn and retry.'; }
    finally {busy=false;}
  }
  $('#sync').onclick=()=>sync(true);
  $('#stop').onclick=async()=>{
    syncRevision++; await save('kerpoEnabled',false); syncState.textContent='Sync stopped.';
  };
  setInterval(()=>sync(false),60000);
  function toggle() {
    if (panel.hidden) { input.value = ''; reset(''); }
    else verify();
  }
  input.oninput = () => reset('Verify your replacement key.');
  $('#check').onclick = () => verify();
  $('#copy').onclick = () => verify(true);
  $('#clear').onclick = async () => {
    input.value = '';
    syncRevision++;
    const ticket = reset('Clearing key…');
    try { await changeKey(''); if (ticket === generation) status.textContent = 'Key cleared.'; }
    catch { if (ticket === generation) status.textContent = 'Could not clear device storage. Retry.'; }
  };
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) reset('');
    else if (!panel.hidden && !input.value) verify();
  });
  window.addEventListener('offline', () => reset('Connection unavailable. Verify again when online.'));
  setInterval(() => { if (!panel.hidden && !result.hidden && !document.hidden) verify(); },60000);
})();
