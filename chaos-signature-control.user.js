// ==UserScript==
// @name         Chaos Signature Control
// @namespace    ChaosSignatures
// @version      1.0.0
// @match        https://www.torn.com/*
// @match        https://torn.com/*
// @run-at       document-end
// @noframes
// @grant        GM.getValue
// @grant        GM.setValue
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
    :host {all:initial;position:fixed;right:10px;bottom:60px;z-index:2147483646;color-scheme:dark}
    * {box-sizing:border-box} [hidden]{display:none!important}
    section,button,input,select,textarea {font:15px/1.4 system-ui,sans-serif;color:#fafafa}
    section {width:min(350px,calc(100vw - 20px));max-height:calc(100dvh - 60px - 62px);overflow:auto;
      background:#19191b;border:1px solid #ff974c;border-radius:9px;padding:12px;margin-bottom:6px}
    h2{font-size:18px;margin:0 0 8px;color:#ffa25c} p{margin:8px 0}
    label{display:block;margin:6px 0} input:not([type=checkbox]),select,textarea{display:block;width:100%;padding:7px;background:#101012;border:1px solid #777;border-radius:5px;font-size:16px}
    button{cursor:pointer;background:#303033;border:1px solid #a55e31;border-radius:6px;min-height:42px;padding:5px 10px;margin:2px}
    button:disabled{opacity:.5} #launch{display:block;margin-left:auto;background:#242124;border-color:#ff974c}
    img{display:block;max-width:100%;max-height:155px;margin:8px auto} fieldset{display:grid;grid-template-columns:1fr 1fr;border:1px solid #555}
    fieldset label{margin:0;padding:5px 0;font-size:14px} textarea{resize:vertical}
  </style><section hidden><h2>Chaos Signature Control</h2><label>Saved player<select id="saved"><option value="">New player</option></select></label>
    <label>Torn ID<input id="id" inputmode="numeric"></label>
    <label>Approved artwork URL<input id="art" type="url"></label>
    <label>Finished public PNG URL<input id="png" type="url"></label>
    <fieldset><legend>Stats on the finished image</legend></fieldset>
    <img hidden alt="Finished signature preview" referrerpolicy="no-referrer">
    <button id="draft">Save pending</button><button id="preview">Preview PNG</button>
    <button id="approve" disabled>Approve</button><button id="revoke">Revoke</button>
    <button id="export">Export approved JSON</button><p role="status"></p></section><button id="launch" aria-expanded="false">Signatures</button>`;
  const $ = selector => root.querySelector(selector);
  const panel = $('section'), status = $('[role=status]'), launch = $('#launch');
  launch.onclick = () => {
    panel.hidden = !panel.hidden;
    launch.setAttribute('aria-expanded', String(!panel.hidden));
    toggle();
  };

  const boxes = Object.entries(stats).map(([id, label]) => {
    const row = document.createElement('label'), box = document.createElement('input');
    box.type = 'checkbox'; box.value = id;
    row.append(box, label); $('fieldset').append(row);
    return box;
  });
  const saved = $('#saved'), preview = $('img');
  let revision = 0;
  function invalidate() {
    revision++;
    preview.hidden = true; preview.removeAttribute('src');
    $('#approve').disabled = true;
  }
  panel.oninput = () => { invalidate(); status.textContent = 'Unsaved changes'; };
  const read = () => GM.getValue('players', {});
  async function menu(selected = '') {
    const entries = await read();
    saved.replaceChildren(new Option('New player', ''));
    for (const [id, row] of Object.entries(entries)) saved.add(new Option(id + ' · ' + row.state, id));
    saved.value = selected;
    return entries[selected];
  }
  function fill(row) {
    invalidate();
    $('#id').value = row?.tornId || ''; $('#art').value = row?.artworkUrl || '';
    $('#png').value = row?.imageUrl || '';
    boxes.forEach(b => b.checked = row?.statIds.includes(b.value) || false);
    status.textContent = row?.state || 'Pending';
  }
  const toggle = () => { if (!panel.hidden) run(async () => fill(await menu(saved.value))); };
  function run(action) {
    panel.inert = true;
    return Promise.resolve().then(action).catch(() => {
      status.textContent = 'Check the Torn ID, public HTTPS URLs and userscript storage.';
    }).finally(() => { panel.inert = false; });
  }
  saved.onchange = () => run(async () => fill(await menu(saved.value)));
  function record() {
    const tornId = $('#id').value.trim(), raw = $('#png').value.trim();
    if (!/^[1-9]\d{0,14}$/.test(tornId)) throw Error();
    return {tornId, artworkUrl:publicUrl($('#art').value.trim()), imageUrl:raw ? publicUrl(raw,true) : '',
      statIds:boxes.filter(b => b.checked).map(b => b.value)};
  }
  $('#preview').onclick = () => run(async () => {
    invalidate();
    const row = record(), current = revision;
    if (!row.imageUrl) { status.textContent = 'Enter the finished PNG URL to preview.'; return; }
    status.textContent = 'Loading finished PNG…';
    preview.src = row.imageUrl;
    try { await preview.decode(); } catch { status.textContent = 'Finished image could not be loaded.'; return; }
    if (current !== revision) return;
    preview.hidden = false; $('#approve').disabled = false;
    status.textContent = 'Check the image and selected stats before approving.';
  });
  async function write(state) {
    await navigator.locks.request('chaos-signature-owner', async () => {
      const entries = await read();
      const row = state === 'Revoked' ? entries[saved.value] : record();
      if (!row) { status.textContent = 'Select a saved player to revoke.'; return; }
      if (state === 'Approved' && (preview.hidden || preview.src !== row.imageUrl)) throw Error();
      entries[row.tornId] = {...row, state};
      await GM.setValue('players', entries);
      fill(await menu(row.tornId));
    });
  }
  $('#draft').onclick = () => run(() => write('Pending'));
  $('#approve').onclick = () => run(() => write('Approved'));
  $('#revoke').onclick = () => run(() => write('Revoked'));
  $('#export').onclick = () => run(async () => {
    const rows = Object.values(await read()).filter(r => r.state === 'Approved')
      .map(({tornId, artworkUrl, imageUrl, statIds}) => ({tornId, artworkUrl, imageUrl, statIds}));
    const url = URL.createObjectURL(new Blob([JSON.stringify(rows,null,2)], {type:'application/json'}));
    const link = document.createElement('a');
    link.href = url; link.download = 'approved-signatures.json'; link.click();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
    status.textContent = 'Exported ' + rows.length + ' approved. Publish the file to apply changes.';
  });
})();
