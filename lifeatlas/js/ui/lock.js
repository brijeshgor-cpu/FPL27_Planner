// Welcome, vault creation, unlock and restore. Nothing from the vault is shown here.
import { h, icon, logo } from './dom.js';
import { Vault, Throttled, Locked, passwordAdvice } from '../core/vault.js';
import { DEMO_PASSWORD } from '../core/demo.js';
import { longDate, today } from '../core/dates.js';

const frame = (title, ...kids) => h('main', { class: 'gate' }, h('div', { class: 'brand' }, logo(), h('span', {}, 'LifeAtlas')), h('h1', {}, title), ...kids);
const pwField = (id, label, auto, extra = {}) => { const input = h('input', { id, type: 'password', autocomplete: auto, ...extra }); return { input, box: h('div', { class: 'fld' }, h('label', { for: id }, label), input) }; };
const errBox = () => h('p', { class: 'err', role: 'alert' });

export function welcome(app) {
  return frame('Your life, organised.', h('p', {}, 'One private place for the details you always end up looking for: rates, renewals, policies and dates. They are encrypted and stay on this device.'),
    h('div', { class: 'stack' }, app.demoOnly ? null : h('button', { class: 'btn main', type: 'button', onclick: () => app.gate('create') }, 'Create my vault'),
      h('button', { class: app.demoOnly ? 'btn main' : 'btn', type: 'button', onclick: () => app.startDemo() }, 'Look around with made-up data'),
      app.demoOnly ? null : h('button', { class: 'btn quiet', type: 'button', onclick: () => app.gate('restore') }, 'Restore from a backup')),
    h('p', { class: 'hint' }, 'This is an early version and hasn’t had an independent security review. Please don’t store real information in it yet.'));
}

export function create(app) {
  const a = pwField('new1', 'Master password', 'new-password'), b = pwField('new2', 'Type it again', 'new-password'), err = errBox(), tip = h('p', { class: 'hint', 'aria-live': 'polite' }, 'Use at least 12 characters. Four unrelated words work well.');
  const agree = h('input', { type: 'checkbox', id: 'agree' }), go = h('button', { class: 'btn main' }, 'Create vault');
  a.input.addEventListener('input', () => { tip.textContent = passwordAdvice(a.input.value).text; });
  return frame('Create your vault', h('form', { novalidate: true, onsubmit: async e => {
    e.preventDefault(); err.textContent = '';
    const adv = passwordAdvice(a.input.value);
    if (!adv.ok) { err.textContent = adv.text; return a.input.focus(); }
    if (a.input.value !== b.input.value) { err.textContent = 'The two passwords don’t match.'; return b.input.focus(); }
    if (!agree.checked) { err.textContent = 'Please confirm you understand that the password can’t be recovered.'; return agree.focus(); }
    go.disabled = true; go.textContent = 'Creating…';
    try { await app.createVault(a.input.value); } catch (x) { err.textContent = `Your browser could not create the vault. ${x.message}`; go.disabled = false; go.textContent = 'Create vault'; }
    finally { a.input.value = b.input.value = ''; }
  } }, a.box, tip, b.box,
  h('div', { class: 'plain' }, h('p', {}, h('b', {}, 'There is no password reset.'), ' If you forget it, nobody can open your vault, including us. Keep a copy somewhere safe, such as a password manager.'), h('p', {}, h('b', {}, 'Backups are up to you.'), ' Clearing browser data or losing this device deletes the vault. Save an encrypted backup from Settings.')),
  h('label', { class: 'chk' }, agree, 'I understand'), err, go, h('button', { class: 'btn quiet', type: 'button', onclick: () => app.gate('welcome') }, 'Back')));
}

export function unlock(app) {
  const p = pwField('pw', 'Master password', 'current-password'), err = errBox(), go = h('button', { class: 'btn main' }, 'Unlock');
  let timer;
  const hold = ms => {
    const end = Date.now() + ms; clearInterval(timer); go.disabled = true;
    const tick = () => { const s = Math.ceil((end - Date.now()) / 1000); if (s <= 0 || !go.isConnected) { clearInterval(timer); go.disabled = false; err.textContent = ''; return; } err.textContent = `Too many attempts. Try again in ${s} ${s === 1 ? 'second' : 'seconds'}.`; };
    timer = setInterval(tick, 1000); tick();
  };
  app.vault.waitMs().then(ms => ms > 0 && setTimeout(() => hold(ms)));
  return frame('Unlock your vault', h('form', { novalidate: true, onsubmit: async e => {
    e.preventDefault(); const pw = p.input.value; if (!pw) return p.input.focus();
    err.textContent = ''; go.disabled = true; go.textContent = 'Unlocking…'; p.input.value = '';
    try { await app.unlock(pw); return; }
    catch (x) {
      go.disabled = false; go.textContent = 'Unlock';
      if (x instanceof Throttled) return hold(x.ms);
      if (x instanceof Locked) return;
      const ms = await app.vault.waitMs();
      if (ms) return hold(ms);
      err.textContent = x.name === 'WrongPassword' ? 'That password didn’t work. Check it and try again.' : x.message; p.input.focus();
    }
  } }, p.box, err, go),
  app.demo ? h('p', { class: 'hint' }, `This is the demo. The password is: ${DEMO_PASSWORD}`) : h('p', { class: 'hint' }, 'Forgotten it? There is no reset. If you have a backup made with a password you remember, you can restore that instead.'),
  app.demo ? h('button', { class: 'btn quiet', type: 'button', onclick: () => app.leaveDemo() }, 'Leave the demo') : h('button', { class: 'btn quiet', type: 'button', onclick: () => app.gate('restore') }, 'Restore from a backup'));
}

export function restore(app) {
  const file = h('input', { type: 'file', id: 'bf', accept: '.lifeatlas,application/json' }), p = pwField('bp', 'Password when the backup was made', 'current-password'), err = errBox(), go = h('button', { class: 'btn main' }, 'Check backup'), box = h('div', {});
  const back = () => app.gateBack();
  box.append(h('form', { novalidate: true, onsubmit: async e => {
    e.preventDefault(); err.textContent = '';
    if (!file.files[0]) { err.textContent = 'Choose a backup file first.'; return; }
    go.disabled = true; go.textContent = 'Checking…';
    try {
      if (file.files[0].size > 60_000_000) throw new Error('This file is too large to be a LifeAtlas backup.');
      const b = await Vault.readBackup(await file.files[0].text(), p.input.value), has = await app.vault.exists();
      if (!box.isConnected) return; // locked while checking
      box.replaceChildren(h('dl', { class: 'facts' }, h('div', {}, h('dt', {}, 'Backup made'), h('dd', {}, longDate(today(new Date(b.createdAt))))), h('div', {}, h('dt', {}, 'Records'), h('dd', {}, String(b.records.length)))),
        h('p', {}, b.records.slice(0, 6).map(r => r.title).join(', ') + (b.records.length > 6 ? ` and ${b.records.length - 6} more` : '')),
        h('p', { class: 'plain' }, has ? 'Restoring replaces everything in the vault on this device. ' : '', 'You will unlock it with the password this backup was made with.'),
        h('div', { class: 'stack' }, h('button', { class: has ? 'btn danger' : 'btn main', type: 'button', onclick: () => app.restore(b) }, has ? 'Replace this vault' : 'Restore'), h('button', { class: 'btn quiet', type: 'button', onclick: back }, 'Cancel')));
    } catch (x) { err.textContent = x.name === 'WrongPassword' ? 'That password doesn’t open this backup, or the file has been changed.' : x.message; go.disabled = false; go.textContent = 'Check backup'; }
    finally { p.input.value = ''; }
  } }, h('div', { class: 'fld' }, h('label', { for: 'bf' }, 'Backup file'), file), p.box, err, go, h('button', { class: 'btn quiet', type: 'button', onclick: back }, 'Back')));
  return frame('Restore a backup', h('p', {}, 'You’ll see what’s inside before anything is replaced.'), box);
}
