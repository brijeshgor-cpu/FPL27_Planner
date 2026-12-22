import { h, icon } from './dom.js';
import { confirmBox, dialog } from './parts.js';
import { Vault, passwordAdvice } from '../core/vault.js';
import { longDate, today } from '../core/dates.js';

export const VERSION = '0.1.0';
const row = (label, sub, control) => h('div', { class: 'set' }, h('div', {}, h('b', {}, label), sub ? h('small', {}, sub) : null), control);
const pick = (label, value, opts, fn) => h('select', { class: 'pick', 'aria-label': label, onchange: e => fn(e.target.value) }, opts.map(([v, t]) => h('option', { value: v, selected: String(v) === String(value) }, t)));

export function settings(app) {
  const s = app.settings, status = h('p', { class: 'hint', 'aria-live': 'polite' }), kept = h('small', {}, 'Checking…');
  navigator.storage?.persisted?.().then(p => { kept.textContent = p ? 'This browser has agreed to keep your vault.' : 'This browser may delete stored data when space is low or the site is unused. Keep a backup.'; }).catch(() => { kept.textContent = 'This browser doesn’t say. Keep a backup.'; });
  if (!navigator.storage?.persisted) kept.textContent = 'This browser doesn’t say. Keep a backup.';

  const backup = async () => {
    const text = await app.vault.exportBackup(), name = `lifeatlas-${app.today}.lifeatlas`, url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
    const a = h('a', { href: url, download: name }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 60_000);
    if (!app.demo) await app.setSettings({ lastBackupAt: new Date().toISOString() }, false);
    status.textContent = app.demoOnly ? 'The encrypted backup was made, but this preview page isn’t allowed to save files.' : `Saved as ${name}. Check it’s in your downloads, then keep a copy off this device.`;
  };
  const changePw = () => {
    const f = (id, l, a) => { const i = h('input', { id, type: 'password', autocomplete: a }); return [i, h('div', { class: 'fld' }, h('label', { for: id }, l), i)]; };
    const [o, ob] = f('po', 'Current password', 'current-password'), [n, nb] = f('pn', 'New password', 'new-password'), [c, cb] = f('pc', 'Type the new password again', 'new-password'), err = h('p', { class: 'err', role: 'alert' }), b = h('button', { class: 'btn main' }, 'Change password');
    const d = dialog('Change master password', h('form', { novalidate: true, onsubmit: async e => {
      e.preventDefault(); const adv = passwordAdvice(n.value);
      if (!adv.ok) { err.textContent = adv.text; return; } if (n.value !== c.value) { err.textContent = 'The new passwords don’t match.'; return; }
      b.disabled = true;
      try { await app.vault.changePassword(o.value, n.value); d.close(); app.tell('replaced'); app.toast('Password changed. Make a new backup.'); }
      catch (x) { err.textContent = x.name === 'WrongPassword' ? 'The current password is wrong.' : x.message; b.disabled = false; }
    } }, ob, nb, cb, h('p', { class: 'hint' }, 'Backups you made earlier still open with the old password. Delete them if that password is no longer safe.'), err, h('div', { class: 'acts' }, h('button', { type: 'button', class: 'btn', onclick: () => d.close() }, 'Cancel'), b)));
  };
  const wipe = () => {
    let t = '';
    const b = h('button', { class: 'btn danger', disabled: true }, 'Delete everything');
    const d = dialog('Delete everything?', h('form', { onsubmit: e => { e.preventDefault(); if (t === 'DELETE') { d.close(); app.destroy(); } } }, h('p', {}, 'This removes the vault from this device for good. Backups you have saved elsewhere are not affected.'), h('label', {}, h('span', {}, 'Type DELETE to confirm'), h('input', { autocomplete: 'off', oninput: e => { t = e.target.value; b.disabled = t !== 'DELETE'; } })), h('div', { class: 'acts' }, h('button', { type: 'button', class: 'btn', onclick: () => d.close() }, 'Cancel'), b)));
  };
  const btn = (t, fn, cls = '') => h('button', { type: 'button', class: 'btn ' + cls, onclick: fn }, t);
  const sec = (t, ...k) => h('section', {}, h('h2', {}, t), h('div', { class: 'list' }, ...k));

  return h('div', { class: 'narrow' }, h('header', { class: 'top' }, h('h1', {}, 'Settings'), btn(app.demo ? 'Lock demo' : 'Lock now', () => app.lock())),
    sec('Display', row('Appearance', null, pick('Appearance', app.theme, [['system', 'Same as device'], ['light', 'Light'], ['dark', 'Dark']], v => app.setTheme(v))),
      row('Hide amounts', 'Masks money on screen. It isn’t a lock.', h('input', { type: 'checkbox', class: 'sw', role: 'switch', 'aria-label': 'Hide amounts', checked: s.privacy, onchange: () => app.togglePrivacy() }))),
    sec('Locking', row('Lock when unused', null, pick('Lock when unused', s.autoLock, [[1, 'After 1 minute'], [3, 'After 3 minutes'], [5, 'After 5 minutes'], [15, 'After 15 minutes']], v => app.setSettings({ autoLock: Number(v) }))),
      row('Lock in the background', 'Choosing a file can also count as leaving the app.', pick('Lock in the background', s.background, [[0, 'Straight away'], [30, 'After 30 seconds'], [120, 'After 2 minutes']], v => app.setSettings({ background: Number(v) }))),
      app.demo ? null : row('Master password', null, btn('Change', changePw))),
    sec('Backup', row('Encrypted backup', s.lastBackupAt ? `Last saved ${longDate(today(new Date(s.lastBackupAt)))}` : 'None saved yet', btn('Save', backup)), app.demo ? null : row('Restore', 'Shows what’s inside before replacing anything', btn('Choose file', () => app.gate('restore'))), h('div', { class: 'set' }, h('div', {}, h('b', {}, 'Storage'), kept))), status,
    h('section', {}, h('h2', {}, 'Privacy and security'), h('div', { class: 'prose' },
      h('p', {}, 'Records are encrypted with AES-256-GCM before they are saved. The key is protected by your master password, which is never stored. The app sends nothing anywhere: no account, analytics or cloud copy.'),
      h('p', {}, 'Encryption can’t protect an unlocked vault on a device that is already compromised, or against a tampered copy of this app. It hasn’t been independently audited.'))),
    app.demo ? h('section', {}, btn('Leave the demo', () => app.leaveDemo())) : h('section', {}, btn('Delete everything', wipe, 'danger')),
    h('p', { class: 'hint' }, `Version ${VERSION}. Pounds sterling and UK dates.`));
}
