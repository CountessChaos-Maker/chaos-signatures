// ==UserScript==
// @name         Chaos Signature
// @namespace    ChaosSignatures
// @version      1.0.0
// @match        https://www.torn.com/*
// @match        https://torn.com/*
// @run-at       document-end
// @noframes
// @grant        GM.getValue
// @grant        GM.setValue
// @grant        GM.deleteValue
// @grant        GM.xmlHttpRequest
// @connect      api.torn.com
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
  document.body.append(host);
  const root = host.attachShadow({mode:'closed'});
  root.innerHTML = `<style>
    :host {all:initial;position:fixed;right:10px;bottom:8px;z-index:2147483646;color-scheme:dark}
    * {box-sizing:border-box} [hidden]{display:none!important}
    section,button,input,select,textarea {font:15px/1.4 system-ui,sans-serif;color:#fafafa}
    section {width:min(350px,calc(100vw - 20px));max-height:calc(100dvh - 8px - 62px);overflow:auto;
      background:#19191b;border:1px solid #ff974c;border-radius:9px;padding:12px;margin-bottom:6px}
    h2{font-size:18px;margin:0 0 8px;color:#ffa25c} p{margin:8px 0}
    label{display:block;margin:6px 0} input:not([type=checkbox]),select,textarea{display:block;width:100%;padding:7px;background:#101012;border:1px solid #777;border-radius:5px;font-size:16px}
    button{cursor:pointer;background:#303033;border:1px solid #a55e31;border-radius:6px;min-height:42px;padding:5px 10px;margin:2px}
    button:disabled{opacity:.5} #launch{display:block;margin-left:auto;background:#242124;border-color:#ff974c}
    img{display:block;max-width:100%;max-height:155px;margin:8px auto} fieldset{display:grid;grid-template-columns:1fr 1fr;border:1px solid #555}
    fieldset label{margin:0;padding:5px 0;font-size:14px} textarea{resize:vertical}
  </style><section hidden><h2>Chaos Signature</h2><label>Torn API key · Public access<input type="password" autocomplete="off" spellcheck="false" placeholder="Enter or replace key"></label>
    <button id="check">Verify signature</button><button id="clear">Clear key</button>
    <div id="result" hidden><img alt="Approved signature" referrerpolicy="no-referrer">
    <label>Signature HTML<textarea readonly rows="3"></textarea></label><button id="copy">Copy Code</button>
    <p>Open your Profile → Settings → Profile Signature. Click the { } Source Code button at the bottom right of the text panel. Paste the copied code. Click { } again to close source view, then Save.</p></div><p role="status"></p></section><button id="launch" aria-expanded="false">Signatures</button>`;
  const $ = selector => root.querySelector(selector);
  const panel = $('section'), status = $('[role=status]'), launch = $('#launch');
  launch.onclick = () => {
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
  async function json(url, headers = {}) {
    const request = pda ? PDA_httpGet(url, headers) : GM.xmlHttpRequest({
      method:'GET', url, headers, anonymous:true, redirect:'error', nocache:true, timeout:15000
    });
    let timer;
    try {
      const deadline = new Promise((_, reject) => { timer = setTimeout(reject,15000); });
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
      if (replacement) await changeKey(replacement);
      await edits;
      const key = pda ? await PDA_storage.get('key','') : await GM.getValue('key','');
      if (ticket !== generation) return;
      if (!key) { status.textContent = 'Enter your Torn API key.'; return; }
      failure = 'Could not verify your key with Torn. Check your connection and retry.';
      const identity = await json(api,{Authorization:'ApiKey ' + key});
      if (ticket !== generation) return;
      if ([1,2,13].includes(identity.error?.code)) { status.textContent = 'Invalid Torn API key. Enter a replacement.'; return; }
      if (!Number.isSafeInteger(identity.profile?.id) || identity.profile.id < 1) throw Error();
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
  function toggle() {
    if (panel.hidden) { input.value = ''; reset(''); }
    else verify();
  }
  input.oninput = () => reset('Verify your replacement key.');
  $('#check').onclick = () => verify();
  $('#copy').onclick = () => verify(true);
  $('#clear').onclick = async () => {
    input.value = '';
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
