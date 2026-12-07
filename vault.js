/* Scribe — coffre local chiffré (NIP).
 * Sur le PC, l'historique, le brouillon, les règles apprises et l'appariement sont chiffrés
 * (AES-GCM 256, clé dérivée du NIP par PBKDF2-SHA-256, 600 000 itérations) avant d'être écrits
 * dans le navigateur. Rien n'est lisible sans le NIP, même par quelqu'un qui ouvre la même session Windows.
 * Le NIP et la clé ne quittent jamais la mémoire de la page.
 * Sur le téléphone (déjà protégé par son propre verrouillage), le coffre est optionnel.
 *
 * L'application (app.js) ne démarre qu'après le déverrouillage : elle lit son état au chargement.
 */
(function (root) {
  'use strict';

  var PREFIX = 'scribe.';
  var VAULT_KEY = 'scribe.vault';
  var SENSITIVE = ['history', 'draft', 'rules', 'pc', 'pair'];
  var ITER = 600000;
  var IDLE_MS = 15 * 60 * 1000;
  var MIN_PIN = 6;

  var cache = null;        // { 'scribe.history': '…json…', … } en clair, en mémoire seulement
  var key = null;          // CryptoKey non exportable
  var salt = null;
  var writing = Promise.resolve();
  var dirty = false;

  function isSensitive(k) {
    return k.indexOf(PREFIX) === 0 && SENSITIVE.indexOf(k.slice(PREFIX.length)) >= 0;
  }

  // ───────── Interface de stockage utilisée par app.js à la place de localStorage ─────────
  var api = {
    getItem: function (k) {
      if (cache && isSensitive(k)) return Object.prototype.hasOwnProperty.call(cache, k) ? cache[k] : null;
      return localStorage.getItem(k);
    },
    setItem: function (k, v) {
      if (cache && isSensitive(k)) { cache[k] = String(v); persist(); return; }
      localStorage.setItem(k, v);
    },
    removeItem: function (k) {
      if (cache && isSensitive(k)) { delete cache[k]; persist(); return; }
      localStorage.removeItem(k);
    },
    enabled: function () { return !!cache; },
    lock: lock,
    MIN_PIN: MIN_PIN
  };

  // ───────── Cryptographie ─────────
  var enc = new TextEncoder(), dec = new TextDecoder();
  function b64(u8) { var s = ''; for (var i = 0; i < u8.length; i++) s += String.fromCharCode(u8[i]); return btoa(s); }
  function unb64(s) { var b = atob(s), u = new Uint8Array(b.length); for (var i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; }

  function derive(pin, saltU8, iter) {
    return crypto.subtle.importKey('raw', enc.encode(pin), 'PBKDF2', false, ['deriveKey']).then(function (base) {
      return crypto.subtle.deriveKey({ name: 'PBKDF2', salt: saltU8, iterations: iter, hash: 'SHA-256' },
        base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
    });
  }

  function seal(obj) {
    var iv = crypto.getRandomValues(new Uint8Array(12));
    return crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv }, key, enc.encode(JSON.stringify(obj))).then(function (ct) {
      return JSON.stringify({ v: 1, iter: ITER, salt: b64(salt), iv: b64(iv), ct: b64(new Uint8Array(ct)) });
    });
  }

  function open(blob, pin) {
    var b = JSON.parse(blob);
    var s = unb64(b.salt);
    return derive(pin, s, b.iter || ITER).then(function (k) {
      return crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(b.iv) }, k, unb64(b.ct)).then(function (pt) {
        return { key: k, salt: s, data: JSON.parse(dec.decode(pt)) };
      });
    });
  }

  // Écritures en série ; la plus récente gagne.
  function persist() {
    dirty = true;
    writing = writing.then(function () {
      if (!dirty || !key) return;
      dirty = false;
      return seal(cache).then(function (blob) { localStorage.setItem(VAULT_KEY, blob); });
    }).catch(function () {});
    return writing;
  }

  function lock() {
    return persist().then(function () { cache = null; key = null; location.reload(); });
  }

  // ───────── Choix : le coffre s'impose sur le PC, il est optionnel sur le téléphone ─────────
  function isPhone() {
    if (location.hash === '#telephone') return true;
    var m = null; try { m = JSON.parse(localStorage.getItem('scribe.mode')); } catch (e) {}
    if (m === 'phone') return true;
    if (m === 'pc') return false;
    return /iPhone|iPad|iPod|Android/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  }

  // ───────── Écran du NIP ─────────
  function screen(opts) {
    var wrap = document.createElement('div');
    wrap.id = 'vault';
    wrap.innerHTML =
      '<form class="vault-card" autocomplete="off">' +
      '<div class="vault-title"></div><p class="vault-body"></p>' +
      '<input class="vault-pin" type="password" inputmode="numeric" autocomplete="off" required>' +
      '<input class="vault-pin2" type="password" inputmode="numeric" autocomplete="off">' +
      '<p class="vault-err" role="alert"></p>' +
      '<button class="btn primary" type="submit"></button>' +
      '<button class="vault-forget" type="button">NIP oublié : effacer les notes chiffrées</button>' +
      '</form>';
    document.body.appendChild(wrap);
    var q = function (c) { return wrap.querySelector('.' + c); };
    q('vault-title').textContent = opts.title;
    q('vault-body').textContent = opts.body;
    q('vault-pin').placeholder = opts.create ? 'Nouveau NIP (' + MIN_PIN + ' chiffres ou plus)' : 'NIP';
    q('vault-pin2').placeholder = 'Confirmer le NIP';
    q('vault-pin2').hidden = !opts.create;
    q('vault-forget').hidden = !!opts.create;
    wrap.querySelector('button[type=submit]').textContent = opts.create ? 'Créer le NIP' : 'Déverrouiller';
    setTimeout(function () { q('vault-pin').focus(); }, 50);
    return {
      wrap: wrap,
      pin: function () { return q('vault-pin').value; },
      pin2: function () { return q('vault-pin2').value; },
      err: function (t) { q('vault-err').textContent = t || ''; },
      busy: function (b) { wrap.querySelector('button[type=submit]').disabled = b; },
      onSubmit: function (fn) { wrap.querySelector('form').addEventListener('submit', function (e) { e.preventDefault(); fn(); }); },
      onForget: function (fn) { q('vault-forget').addEventListener('click', fn); },
      close: function () { wrap.remove(); }
    };
  }

  function createVault(done) {
    var ui = screen({ create: true, title: 'Protéger les notes sur ce poste',
      body: 'Sur ce PC, l’historique de 24 h et les ordonnances seront chiffrés. Choisissez un NIP ; il sera demandé à chaque ouverture et après 15 minutes d’inactivité. Il n’est conservé nulle part : s’il est oublié, les notes chiffrées sont perdues.' });
    ui.onSubmit(function () {
      var p = ui.pin();
      if (p.length < MIN_PIN) return ui.err('Au moins ' + MIN_PIN + ' caractères.');
      if (p !== ui.pin2()) return ui.err('Les deux NIP ne concordent pas.');
      ui.busy(true); ui.err('Création du coffre…');
      salt = crypto.getRandomValues(new Uint8Array(16));
      derive(p, salt, ITER).then(function (k) {
        key = k; cache = {};
        // Migration : les données en clair passent dans le coffre puis sont effacées.
        SENSITIVE.forEach(function (n) {
          var v = localStorage.getItem(PREFIX + n);
          if (v !== null) cache[PREFIX + n] = v;
        });
        return persist().then(function () {
          SENSITIVE.forEach(function (n) { localStorage.removeItem(PREFIX + n); });
          ui.close(); done();
        });
      }).catch(function (e) { ui.busy(false); ui.err('Erreur : ' + e.message); });
    });
  }

  function unlockVault(done) {
    var ui = screen({ title: 'Scribe est verrouillé', body: 'Entrez votre NIP pour afficher les notes des dernières 24 h.' });
    var fails = 0;
    ui.onSubmit(function () {
      ui.busy(true); ui.err('Vérification…');
      open(localStorage.getItem(VAULT_KEY), ui.pin()).then(function (r) {
        key = r.key; salt = r.salt; cache = r.data || {};
        ui.close(); done();
      }).catch(function () {
        fails++;
        var wait = fails >= 5 ? Math.min(60, (fails - 4) * 10) : 0;
        ui.err('NIP incorrect.' + (wait ? ' Réessayez dans ' + wait + ' s.' : ''));
        setTimeout(function () { ui.busy(false); }, wait * 1000);
      });
    });
    ui.onForget(function () {
      if (!confirm('Effacer définitivement l’historique chiffré et l’appariement de ce poste ?')) return;
      localStorage.removeItem(VAULT_KEY);
      SENSITIVE.forEach(function (n) { localStorage.removeItem(PREFIX + n); });
      location.reload();
    });
  }

  // ───────── Verrouillage automatique et bouton ─────────
  function guard() {
    var t = null;
    var arm = function () { clearTimeout(t); t = setTimeout(lock, IDLE_MS); };
    ['pointerdown', 'keydown', 'wheel', 'touchstart'].forEach(function (ev) { addEventListener(ev, arm, { passive: true }); });
    arm();
    var b = document.createElement('button');
    b.id = 'vaultLock'; b.type = 'button'; b.className = 'btn small ghost'; b.textContent = 'Verrouiller';
    b.title = 'Verrouiller Scribe sur ce poste (Ctrl+Maj+L)';
    b.addEventListener('click', lock);
    addEventListener('keydown', function (e) { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'l' && e.shiftKey) { e.preventDefault(); lock(); } });
    document.body.appendChild(b);
    addEventListener('pagehide', function () { persist(); });
  }

  function startApp() {
    if (cache) guard();
    var s = document.createElement('script');
    s.src = 'app.js';
    document.body.appendChild(s);
  }

  function boot() {
    var hasVault = localStorage.getItem(VAULT_KEY) !== null;
    if (!root.crypto || !crypto.subtle) { startApp(); return; }   // contexte non sécurisé : impossible de chiffrer
    if (hasVault) unlockVault(startApp);
    else if (!isPhone()) createVault(startApp);
    else startApp();
  }

  root.ScribeVault = api;
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})(this);
