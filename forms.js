/* Scribe — formulaires d'ordonnances REG0600 (pharmacologiques) et REG0455 (non pharmacologiques).
 * Module autonome : analyse du bloc d'ordonnances produit par Claude, rendu des feuilles
 * (fond + champs éditables positionnés), sous-liste dans la colonne de gauche.
 * Coordonnées en points PDF (612 × 792), origine en haut à gauche ; 1 pt = 4/3 px CSS.
 */
(function (root) {
  'use strict';

  var S = 816 / 612;               // px par point
  var PRO = { nom: 'Dr Diran Arslanian', permis: '17626', sig: 'Dr Diran Arslanian M.D. 17626' };
  var FONT = 'Arial, Helvetica, sans-serif';
  var FPX = 12;                    // taille du texte sur les formulaires (9 pt)

  // ───────────────────────── Séparation note / ordonnances ─────────────────────────
  // Titre de bloc, tolérant : markdown, numérotation, tirets Unicode, suffixe (« et investigations
  // initiales à l'urgence », « (REG0455) »…), et éléments éventuels sur la même ligne après « : ».
  var HEAD = /^ordonnances?\s+(non\s*-?\s*)?pharmaco(?:logiques?)?\b([^:]{0,90})(?::(.*))?$/;
  // Suffixes de titre admis ; toute autre suite (« … remises au patient ») = phrase de la note.
  var HEAD_SUFFIX = /^\s*(\(.*\)|-?\s*reg\s*\d+|(et|\/|-)\s*(investigations?|examens?)\b.*)?\s*$/;

  function headInfo(line) {
    var raw = String(line).normalize('NFC');
    var l = raw.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
      .replace(/[‐-―−]/g, '-').replace(/[*_]/g, '')
      .replace(/^[\s#>\-•–—\d.)]*/, '').replace(/\s+/g, ' ').trim();
    var m = HEAD.exec(l);
    if (!m || !HEAD_SUFFIX.test(m[2])) return null;
    var c = raw.indexOf(':');
    var rest = m[3] != null && c >= 0 ? raw.slice(c + 1).replace(/[*_]/g, '').trim() : '';
    return { k: m[1] ? 'nph' : 'rx', rest: rest };
  }
  function headKind(line) { var h = headInfo(line); return h ? h.k : null; }

  /** Coupe le texte collé : tout ce qui suit le premier titre d'ordonnances sort de la note. */
  function splitPasted(text) {
    var lines = String(text || '').replace(/\r\n?/g, '\n').split('\n');
    for (var i = 0; i < lines.length; i++) {
      if (headKind(lines[i])) {
        return {
          note: lines.slice(0, i).join('\n').replace(/\s+$/, ''),
          orders: lines.slice(i).join('\n').trim()
        };
      }
    }
    return { note: String(text || ''), orders: '' };
  }

  function blocks(orders) {
    var out = { rx: [], nph: [] }, cur = null, seen = { rx: {}, nph: {} };
    var add = function (raw) {
      var t = raw.replace(/\*\*|__/g, '').replace(/^\s*[-*•–—]\s*/, '').replace(/\s+/g, ' ')
        .replace(/[\s.;]+$/, '').trim();
      if (!t || !cur || /^aucune?$/i.test(t)) return;
      // Une ordonnance identique (à la ponctuation et aux accents près) n'est inscrite qu'une fois.
      var key = norm(t).replace(/[.,]+$/, '').replace(/\s+/g, '');
      if (seen[cur][key]) return;
      seen[cur][key] = true;
      out[cur].push(t);
    };
    String(orders || '').split('\n').forEach(function (raw) {
      var h = headInfo(raw);
      if (h) {
        cur = h.k;
        // Éléments écrits sur la ligne du titre : « ORDONNANCES NON PHARMACOLOGIQUES : FSC, ECG »
        if (h.rest) (cur === 'nph' ? h.rest.split(/\s*;\s*/) : [h.rest]).forEach(add);
        return;
      }
      add(raw);
    });
    return out;
  }

  // ───────────────────────── Normalisation et dates ─────────────────────────
  function norm(s) {
    return String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
      .replace(/[’']/g, ' ').replace(/[^a-z0-9%,.+]+/g, ' ').replace(/\s+/g, ' ').trim();
  }
  function pad(n) { return String(n).padStart(2, '0'); }
  function fdate(ms) { var d = new Date(ms || Date.now()); return d.getFullYear() + '/' + pad(d.getMonth() + 1) + '/' + pad(d.getDate()); }
  function ftime(ms) { var d = new Date(ms || Date.now()); return pad(d.getHours()) + ':' + pad(d.getMinutes()); }

  // ───────────────────────── REG0455 : catalogue ─────────────────────────
  // b = coin supérieur gauche de la case (pt) ; s = côté ; f = champs [x0, x1, ligne de base]
  function F(x0, x1, under) { return [x0, x1, under - 1.6]; }
  function inBox(x0, x1, top) { return [x0, x1, top + 8]; }

  var C1 = 57.7, C2 = 183.3, C3 = 309.5, C4 = 441.6;
  var ITEMS = [
    { k: 'obs', l: 'Observation civière', a: ['observation sur civiere', 'civiere'], b: [195, 206.3], s: 10 },
    { k: 'sda', l: "Salle d'attente", b: [351.1, 206.3], s: 10 },
    // 1. Laboratoires — hématologie
    { k: 'fsc', l: 'FSC', b: [C1, 249.9] },
    { k: 'ddim', l: 'D-Dimères', a: ['d dimere', 'ddimeres', 'd dimeres'], b: [C1, 261.8] },
    { k: 'ptt', l: 'PTT', a: ['tca', 'aptt'], b: [C1, 273.6] },
    { k: 'inr', l: 'INR', a: ['rni', 'temps de prothrombine'], b: [C1, 285.4] },
    { k: 'gs', l: 'Groupe sanguin', a: ['groupe et rh', 'groupe sanguin et rh', 'groupe rh'], b: [C1, 297.3], f: [F(136.1, 163, 305.8)] },
    { k: 'c50', l: 'Code 50', a: ['culots en reserve', 'code 50 culots'], b: [C1, 309.2], f: [F(108.1, 135.7, 317.7)], strip: /\s*culots?(\s+en\s+r[ée]serve)?\s*$/i },
    // 1. Laboratoires — biochimie
    { k: 'alt', l: 'ALT', b: [C2, 249.9] },
    { k: 'bili', l: 'Bilirubine totale', a: ['bilirubine'], b: [C2, 261.8] },
    { k: 'ck', l: 'Créatine kinase', a: ['ck', 'cpk'], b: [C2, 273.6] },
    { k: 'creat', l: 'Créatinine', b: [C2, 285.4] },
    { k: 'gazc', l: 'Gaz sanguin capillaire', a: ['gaz capillaire'], b: [C2, 297.3] },
    { k: 'gazv', l: 'Gaz sanguin veineux', a: ['gaz veineux'], b: [C2, 309.2] },
    { k: 'gluc', l: 'Glucose au hasard', a: ['glucose', 'glycemie au hasard'], b: [C2, 321.1] },
    { k: 'hcgs', l: 'HCG quantitatif sérique', a: ['bhcg quantitatif', 'b hcg quantitatif', 'hcg quantitatif', 'beta hcg quantitatif', 'bhcg serique', 'hcg serique'], b: [C2, 332.8] },
    { k: 'lact', l: 'Lactate', a: ['lactates', 'acide lactique'], b: [C2, 344.7] },
    { k: 'lip', l: 'Lipase', b: [C2, 356.6] },
    { k: 'osmo', l: 'Osmolalité sérique', a: ['osmolalite serique/plasmatique', 'osmolalite serique plasmatique', 'osmolalite', 'osmolarite'], b: [C2, 368.4] },
    { k: 'phos', l: 'Phosphatase alcaline', a: ['phosphatases alcalines', 'palc'], b: [C3, 249.9] },
    { k: 'k', l: 'Potassium', a: ['k', 'k+'], b: [C3, 261.8] },
    { k: 'crp', l: 'Protéine C réactive', a: ['crp', 'proteine c reactive'], b: [C3, 273.6] },
    { k: 'na', l: 'Sodium', a: ['na', 'na+'], b: [C3, 285.4] },
    { k: 'trop', l: 'Troponine', a: ['troponines', 'troponine hs', 'troponines seriees', 'troponine x 2', 'troponines x 2', 'troponines x2', 'troponine x2'], b: [C3, 297.3] },
    { k: 'tsh', l: 'TSH', b: [C3, 309.2] },
    { k: 'bioaut', l: 'Autre biochimie', a: ['autres biochimie'], b: [C3, 320.8], f: [inBox(353.5, 434, 320.8)] },
    { k: 'drog', l: 'Drogues de rue', a: ['depistage urinaire', 'drogues urinaires'], b: [C3, 344.7] },
    { k: 'hcgu', l: 'HCG qualitatif', a: ['hcg urinaire', 'bhcg urinaire', 'hcg qualitatif urinaire', 'test de grossesse urinaire'], b: [C3, 356.6] },
    { k: 'som', l: 'Sommaire urinaire', a: ['sommaire', 'analyse d urine', 'su'], b: [C3, 368.4] },
    // 1. Laboratoires — microbiologie
    { k: 'cu', l: 'Culture urine', a: ['culture d urine', 'uroculture', 'culture urinaire'], b: [C4, 249.7] },
    { k: 'hemoc', l: 'Hémoculture', a: ['hemocultures', 'hemoc'], b: [C4, 261.5], f: [F(491.6, 546.8, 270)], strip: /^\s*x\s*/i },
    { k: 'cg', l: 'Culture de gorge', b: [C4, 273.4] },
    { k: 'cdiff', l: 'C. difficile', a: ['c difficile', 'clostridium difficile', 'c diff'], b: [C4, 285.3] },
    { k: 'cs', l: 'Culture de selles', a: ['culture selles', 'coproculture'], b: [C4, 297.2], f: [F(512.7, 546.8, 305.7)], strip: /^\s*x\s*/i },
    { k: 'cexp', l: "Culture d'expectorations", a: ['culture expectorations'], b: [C4, 308.9] },
    { k: 'mono', l: 'Monotest', b: [C4, 320.8] },
    { k: 'flu', l: 'Influenza', a: ['grippe'], b: [C4, 332.7] },
    { k: 'covid', l: 'COVID', a: ['covid 19', 'test covid'], b: [C4, 344.6] },
    { k: 'vrs', l: 'VRS', b: [C4, 356.3] },
    { k: 'micaut', l: 'Autre microbiologie', b: [C4, 368.2], f: [inBox(455, 582, 368.2)] },
    // 2. Investigations groupées
    { k: 'bbase', l: 'Bilan de base', b: [C1, 394.9] },
    { k: 'bcard', l: 'Bilan cardiaque', a: ['bilan cardiaque + ecg', 'bilan cardiaque et ecg'], b: [C1, 406.2] },
    { k: 'babdo', l: 'Bilan abdominal', b: [C1, 417.3] },
    { k: 'bintox', l: 'Bilan intoxication', a: ['bilan d intoxication', 'bilan toxicologique'], b: [C1, 441.6] },
    { k: 'bhem', l: 'Bilan hémorragique', b: [C1, 452.9] },
    { k: 'bsept', l: 'Bilan septique', b: [C1, 464.4] },
    // 3. Solutés
    { k: 'lock', l: 'NaCl lock', a: ['lock', 'saline lock', 'heparin lock'], b: [C3, 394.9] },
    { k: 'bolns', l: 'Bolus NaCl 0,9 %', a: ['bolus de nacl 0,9 %', 'bolus nacl', 'bolus de nacl', 'bolus de salin', 'bolus salin', 'bolus nacl 0,9'], b: [C3, 406.2], f: [F(455.7, 523.2, 414.8), [549.4, 576.2, 414.3]], two: 'en' },
    { k: 'ns', l: 'NaCl 0,9 %', a: ['nacl 0,9', 'salin 0,9 %', 'nacl 0,9 % iv'], b: [C3, 418.2], f: [F(370.9, 414.8, 426.8)], rate: true },
    { k: 'bollr', l: 'Bolus Lactate Ringer', a: ['bolus de lactate ringer', 'bolus lr', 'bolus de lr', 'bolus ringer lactate', 'bolus de ringer lactate'], b: [C3, 430.2], f: [[468.2, 522, 438.3], [548.3, 575.1, 438.3]], two: 'en' },
    { k: 'lr', l: 'Lactate Ringer', a: ['lr', 'ringer lactate'], b: [C3, 441.6], f: [F(382.5, 450.3, 450.1)], rate: true },
    { k: 'd5ns', l: 'D5 NaCl 0,9 %', a: ['d5 nacl 0,9', 'd5ns', 'd5 ns'], b: [C3, 452.9], f: [F(383, 414.8, 461.5)], rate: true },
    { k: 'd5ns45', l: 'D5 NaCl 0,45 %', a: ['d5 nacl 0,45', 'd5 1/2 ns', 'd5 demi salin'], b: [C3, 464.4], f: [F(387.6, 414.8, 472.9)], rate: true },
    { k: 'solaut', l: 'Autre soluté', a: ['autre solute'], b: [C3, 475.6], f: [F(323.6, 450.3, 484.1), F(458.7, 521.1, 484.1)], two: 'a' },
    // 4. Imagerie
    { k: 'radio', l: 'Radio', a: ['radiographie', 'rx'], b: [C1, 503.6], f: [[94.6, 170.6, 511.6]] },
    { k: 'rxp', l: 'Radio pulmonaire', a: ['radiographie pulmonaire', 'rx pulmonaire', 'rx poumons', 'radio des poumons', 'rx thorax', 'radio thorax'], b: [172.6, 503.6] },
    { k: 'echo', l: 'Échographie', a: ['echo', 'echographie'], b: [271.9, 503.6], detail: true },
    { k: 'tdm', l: 'Tomodensitométrie', a: ['tdm', 'scan', 'ct scan', 'ct', 'tacodensitometrie'], b: [342.8, 503.6], detail: true },
    { k: 'imgaut', l: 'Autre imagerie', a: ['irm'], b: [442, 503.6], f: [F(481.1, 582.7, 512.1)] },
    // 5. Divers
    { k: 'ecg', l: 'ECG', a: ['electrocardiogramme'], b: [C1, 531.4] },
    { k: 'filt', l: 'Filtrer urine', a: ['filtrer les urines'], b: [C1, 542.8] },
    { k: 'blad', l: 'Bladder scan', a: ['bladder'], b: [C1, 554.1] },
    { k: 'sonde', l: 'Sonde urinaire', a: ['sonde foley', 'foley'], b: [C1, 565.5] },
    { k: 'tng', l: 'TNG', a: ['tube nasogastrique', 'sonde nasogastrique'], b: [C1, 576.8] },
    { k: 'profil', l: 'Profil pharmacie à obtenir', a: ['profil pharmacie', 'profil pharmaceutique'], b: [C1, 588.2] },
    { k: 'divaut', l: 'Autre divers', b: [C1, 599.6], f: [F(71.8, 167.9, 608.1)] },
    // 6. Diète
    { k: 'dnorm', l: 'Diète normale', a: ['diete normale'], b: [179.7, 531.4] },
    { k: 'ddiab', l: 'Diète diabétique', a: ['diete diabetique'], b: [179.7, 542.8] },
    { k: 'npo', l: 'NPO', a: ['a jeun', 'jeun'], b: [179.7, 554.1] },
    { k: 'restr', l: 'Restriction liquidienne', b: [179.7, 565.5], f: [F(193.6, 237.5, 585.3)], strip: /\s*l\s*\/\s*(jour|j|24\s*h)\s*$/i },
    { k: 'dietaut', l: 'Autre diète', b: [179.7, 588.2], f: [F(193.7, 297.3, 596.7)] },
    // 7. Activités
    { k: 'repos', l: 'Repos au lit', b: [C3, 531.4] },
    { k: 'isol', l: 'Isolement', b: [C3, 542.8], f: [F(362.1, 423, 551.4)] },
    { k: 'garde', l: 'Garde préventive', b: [C3, 554.1] },
    { k: 'surv', l: 'Surveillance', a: ['surveillance constante'], b: [C3, 565.5], f: [F(369.7, 423, 574)] },
    { k: 'bloc', l: 'Mobiliser en bloc', b: [C3, 576.8] },
    { k: 'coll', l: 'Collier cervical', a: ['collet cervical'], b: [C3, 588.2] },
    { k: 'actaut', l: 'Autre activité', b: [C3, 599.6], f: [F(323.6, 423, 608.1)] },
    // 8. Surveillance clinique
    { k: 'sv', l: 'SV q 4 h', a: ['signes vitaux q 4 h', 'signes vitaux', 'sv', 'sv q4h'], b: [431.4, 531.4], f: [F(488.4, 575.6, 540)] },
    { k: 'trect', l: 'T° rectale', a: ['to rectale', 't rectale', 'temperature rectale'], b: [431.4, 542.8] },
    { k: 'neuro', l: 'Signes neuro', a: ['signes neurologiques', 'signes neuro q'], b: [431.4, 554.1], f: [[501, 523.5, 562]], strip: /^\s*q\s*|\s*h\s*$/gi },
    { k: 'glyc', l: 'Glycémie QID', a: ['glycemie capillaire', 'glycemies capillaires', 'glucometre', 'glycemie'], b: [431.4, 565.5], f: [[508.6, 580.2, 573.6]] },
    { k: 'moni', l: 'Moniteur cardiaque', a: ['monitoring cardiaque', 'moniteur'], b: [431.4, 576.8] },
    { k: 'tele', l: 'Télémétrie', b: [523.1, 576.8] },
    { k: 'sat', l: 'Saturométrie en permanence', a: ['saturometrie', 'saturometre', 'spo2 en continu', 'saturation en continu'], b: [431.4, 588.2] },
    { k: 'ie', l: 'Bilan ingesta / excreta', a: ['ingesta excreta', 'bilan ingesta excreta', 'i/e'], b: [431.4, 599.6] },
    { k: 'tacd', l: 'TA et FC couché-debout', a: ['signes vitaux couche debout', 'ta couche debout', 'tension arterielle couche debout', 'ta fc couche debout', 'tension arterielle frequence cardiaque couche et debout'], b: [431.4, 611.4] }
  ];
  var DOSAGE = { k: 'dosage', l: 'Dosage sérique', a: ['dosage', 'niveau serique', 'dosage medicament'] };
  var DOS_SLOTS = [344.7, 356.6, 368.4].map(function (y) { return { b: [C1, y], f: inBox(70.5, 176, y) }; });
  var FREE1 = [649.5, 664.8, 680.0].map(function (y) { return [53, 578, y - 2]; });
  var P2 = { top: 131.9, step: 16.7, n: 23 };

  var BYKEY = {};
  var NAMES = [];
  ITEMS.concat([DOSAGE]).forEach(function (it) {
    BYKEY[it.k] = it;
    [it.l].concat(it.a || []).forEach(function (n) { NAMES.push({ n: norm(n), it: it }); });
  });
  NAMES.sort(function (a, b) { return b.n.length - a.n.length; });

  function cleanVal(it, v) {
    v = String(v || '').trim();
    if (it.strip) v = v.replace(it.strip, '');
    if (it.rate) v = v.replace(/\s*m?l\s*\/\s*h\s*$/i, '').replace(/^\s*(a|à)\s+/i, '');
    return v.trim();
  }

  function matchLine(line) {
    var m = /^([^:]{1,60}?)\s*:\s*(.*)$/.exec(line);
    if (m) {
      var left = norm(m[1]);
      for (var i = 0; i < NAMES.length; i++) if (NAMES[i].n === left) return { it: NAMES[i].it, v: m[2].trim() };
    }
    var whole = norm(line);
    for (var j = 0; j < NAMES.length; j++) if (NAMES[j].n === whole) return { it: NAMES[j].it, v: '' };
    var toks = line.split(/\s+/);
    for (var t = toks.length - 1; t >= 1; t--) {
      var head = norm(toks.slice(0, t).join(' '));
      for (var q = 0; q < NAMES.length; q++) {
        if (NAMES[q].n === head) return { it: NAMES[q].it, v: toks.slice(t).join(' ').replace(/^[:\-–]\s*/, '') };
      }
    }
    return null;
  }

  function emptyNph(note) {
    var ms = (note && note.date) || Date.now();
    var rows = [];
    for (var i = 0; i < P2.n; i++) rows.push({ d: '', h: '', t: '' });
    return { checks: {}, fields: {}, dos: ['', '', ''], free: ['', '', ''], rows: rows,
      medecin: PRO.nom, permis: PRO.permis, date: fdate(ms), heure: ftime(ms), unmatched: 0 };
  }

  function addFree(st, text, ms) {
    for (var i = 0; i < st.free.length; i++) if (!st.free[i]) { st.free[i] = text; return; }
    for (var r = 0; r < st.rows.length; r++) if (!st.rows[r].t) { st.rows[r] = { d: fdate(ms), h: ftime(ms), t: text }; return; }
    st.rows.push({ d: fdate(ms), h: ftime(ms), t: text });
  }

  /** « FSC, créatinine et troponine » → 3 éléments, seulement si chaque morceau est un libellé connu. */
  function splitList(line) {
    var parts = line.split(/\s*;\s*|,\s+(?!\d)|\s+\+\s+|\s+et\s+/i).map(function (p) { return p.trim(); }).filter(Boolean);
    if (parts.length < 2) return null;
    for (var i = 0; i < parts.length; i++) if (!matchLine(parts[i])) return null;
    return parts;
  }

  function parseNph(lines, note) {
    var st = emptyNph(note), ms = (note && note.date) || Date.now();
    var flat = [];
    lines.forEach(function (line) {
      var parts = splitList(line);
      if (parts) flat.push.apply(flat, parts); else flat.push(line);
    });
    flat.forEach(function (line) {
      var m = matchLine(line);
      if (!m) { st.unmatched++; addFree(st, line, ms); return; }
      var it = m.it, v = m.v;
      if (it.k === 'dosage') {
        var slot = st.dos.indexOf('');
        if (slot >= 0 && v) st.dos[slot] = v; else addFree(st, line, ms);
        return;
      }
      st.checks[it.k] = true;
      if (!v) return;
      if (it.detail) { addFree(st, it.l + ' : ' + v, ms); return; }
      if (!it.f) { addFree(st, it.l + ' : ' + v, ms); return; }
      if (it.f.length === 2) {
        var parts = it.two === 'en'
          ? (/^(.*?)\s*(?:m\s*l)?\s+en\s+(.+)$/i.exec(v) || [null, v, ''])
          : (/^(.*?)\s+(?:a|à)\s+(.+)$/i.exec(v) || [null, v, '']);
        st.fields[it.k + '.0'] = parts[1].replace(/\s*m\s*l\s*$/i, '').trim();
        st.fields[it.k + '.1'] = (it.two === 'a' ? parts[2].replace(/\s*m?l\s*\/\s*h\s*$/i, '') : parts[2]).trim();
      } else {
        st.fields[it.k + '.0'] = cleanVal(it, v);
      }
    });
    return st;
  }

  // ───────────────────────── REG0600 ─────────────────────────
  var RX = { top: 284, step: 19.5, n: 24, narrowFrom: 21 };

  function emptyRx() {
    var rows = [];
    for (var i = 0; i < RX.n; i++) rows.push({ d: '', h: '', t: '' });
    return { allergies: '', intol: '', poids: '', taille: '', rows: rows };
  }

  function parseRx(lines, note) {
    var st = emptyRx(), ms = (note && note.date) || Date.now(), n = 0;
    lines.forEach(function (line) {
      var m = /^([^:]{1,30}?)\s*:\s*(.*)$/.exec(line), key = m ? norm(m[1]) : '';
      if (/^allergies?( s)?$|^allergie s$/.test(key)) { st.allergies = m[2]; return; }
      if (/^intolerances?$/.test(key)) { st.intol = m[2]; return; }
      if (key === 'poids') { st.poids = m[2].replace(/\s*kg\s*$/i, ''); return; }
      if (key === 'taille') { st.taille = m[2].replace(/\s*cm\s*$/i, ''); return; }
      if (n >= st.rows.length) st.rows.push({ d: '', h: '', t: '' });
      st.rows[n++] = { d: fdate(ms), h: ftime(ms), t: line };
    });
    while (st.rows.length % RX.n) st.rows.push({ d: '', h: '', t: '' });
    return st;
  }

  /** Construit (une seule fois) l'état des deux formulaires à partir du bloc dicté. */
  function ensure(note) {
    if (note.forms && note.forms.v === 1) return note.forms;
    var b = blocks(note.orders);
    note.forms = { v: 1, rx: parseRx(b.rx, note), nph: parseNph(b.nph, note) };
    return note.forms;
  }

  function counts(note) {
    var f = note.forms && note.forms.v === 1 ? note.forms : null;
    if (!f) { var bb = blocks(note.orders); f = { rx: parseRx(bb.rx, note), nph: parseNph(bb.nph, note) }; }
    var rx = f.rx.rows.filter(function (r) { return r.t.trim(); }).length;
    var nph = Object.keys(f.nph.checks).filter(function (k) { return f.nph.checks[k]; }).length +
      f.nph.dos.filter(Boolean).length + f.nph.free.filter(Boolean).length +
      f.nph.rows.filter(function (r) { return r.t.trim(); }).length;
    return { rx: rx, nph: nph };
  }

  // ───────────────────────── Rendu DOM ─────────────────────────
  var measureCtx = null;
  function textW(s, px) {
    if (typeof document === 'undefined') return s.length * px * 0.5;
    measureCtx = measureCtx || document.createElement('canvas').getContext('2d');
    measureCtx.font = '400 ' + px + 'px ' + FONT;
    return measureCtx.measureText(s).width;
  }
  function el(tag, cls, css) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (css) Object.assign(e.style, css);
    return e;
  }
  function fit(inp, maxPx) {
    var w = parseFloat(inp.style.width), px = maxPx || FPX, v = inp.value || '';
    while (px > 7 && textW(v, px) > w - 2) px -= 0.5;
    inp.style.fontSize = px + 'px';
  }

  function sheet(img) {
    var wrap = el('div', 'sheetWrap fsheet');
    var sh = el('div', 'sheet');
    var im = el('img'); im.src = img; im.alt = '';
    sh.appendChild(im);
    wrap.appendChild(sh);
    return { wrap: wrap, sh: sh };
  }

  /** Champ texte éditable posé sur une ligne : [x0, x1, ligne de base] en pt. */
  function field(sh, spec, get, set, opt) {
    opt = opt || {};
    var px = opt.px || FPX;
    var x0 = spec[0] * S + 1, x1 = spec[1] * S - 1, base = spec[2] * S;
    var h = Math.round(px * 1.35);
    var inp = el('input', 'ff' + (opt.center ? ' ffc' : '') + (opt.right ? ' ffr' : ''), {
      left: x0 + 'px', width: (x1 - x0) + 'px', top: (base - px * 0.93 - (h - px) / 2 - 0.5) + 'px', height: h + 'px', fontSize: px + 'px'
    });
    inp.type = 'text';
    inp.spellcheck = false;
    inp.autocomplete = 'off';
    inp.value = get() || '';
    fit(inp, px);
    inp.addEventListener('input', function () { set(inp.value); fit(inp, px); });
    if (opt.onBlur) inp.addEventListener('blur', opt.onBlur);
    sh.appendChild(inp);
    return inp;
  }

  function checkbox(sh, it, b, st, changed) {
    var sz = (it.s || 8.8) * S;
    var c = el('button', 'fcb', { left: (b[0] * S - 2) + 'px', top: (b[1] * S - 2) + 'px', width: (sz + 4) + 'px', height: (sz + 4) + 'px', fontSize: Math.round(sz * 1.05) + 'px' });
    c.type = 'button';
    c.title = it.l;
    var paint = function () { c.textContent = st.checks[it.k] ? '✕' : ''; c.classList.toggle('on', !!st.checks[it.k]); };
    paint();
    c.addEventListener('click', function () { st.checks[it.k] = !st.checks[it.k]; if (!st.checks[it.k]) delete st.checks[it.k]; paint(); changed(); });
    sh.appendChild(c);
  }

  function renderNph(note, host, save) {
    var st = ensure(note).nph;
    var p1 = sheet('reg0455-1.png'), p2 = sheet('reg0455-2.png');
    var changed = function () { save(); page2(); };
    function page2() {
      var used = st.rows.some(function (r) { return r.t.trim(); });
      p2.wrap.classList.toggle('skipprint', !used);
      p1.wrap.classList.toggle('lastp', !used);
    }
    ITEMS.forEach(function (it) {
      checkbox(p1.sh, it, it.b, st, changed);
      (it.f || []).forEach(function (spec, i) {
        var key = it.k + '.' + i;
        field(p1.sh, spec, function () { return st.fields[key]; }, function (v) {
          st.fields[key] = v;
          if (v.trim() && !st.checks[it.k]) { st.checks[it.k] = true; }
          changed();
          var cb = p1.sh.querySelector('.fcb[title="' + it.l.replace(/"/g, '\\"') + '"]');
          if (cb && st.checks[it.k]) { cb.textContent = '✕'; cb.classList.add('on'); }
        });
      });
    });
    DOS_SLOTS.forEach(function (slot, i) {
      var pseudo = { k: 'dos' + i, l: 'Dosage ' + (i + 1), b: slot.b };
      var box = el('button', 'fcb', { left: (slot.b[0] * S - 2) + 'px', top: (slot.b[1] * S - 2) + 'px', width: (8.8 * S + 4) + 'px', height: (8.8 * S + 4) + 'px', fontSize: '12px' });
      box.type = 'button'; box.title = pseudo.l; box.tabIndex = -1;
      var paint = function () { box.textContent = st.dos[i].trim() ? '✕' : ''; };
      paint();
      p1.sh.appendChild(box);
      var inp = field(p1.sh, slot.f, function () { return st.dos[i]; }, function (v) { st.dos[i] = v; paint(); changed(); });
      box.addEventListener('click', function () { inp.focus(); });
    });
    FREE1.forEach(function (spec, i) {
      field(p1.sh, spec, function () { return st.free[i]; }, function (v) { st.free[i] = v; changed(); });
    });
    // Signature bloc médecin (la signature manuscrite reste à faire à la main)
    [[p1.sh, [86.1, 228.9, 697.4], [408.1, 445.1, 697.4], [465.5, 510.9, 697.4], [540.2, 579.6, 697.4]],
     [p2.sh, [63.4, 206.2, 557.3], [385.4, 422.5, 557.3], [442.8, 488.3, 557.3], [517.5, 556.9, 557.3]]].forEach(function (g) {
      field(g[0], g[1], function () { return st.medecin; }, function (v) { st.medecin = v; save(); });
      field(g[0], g[2], function () { return st.permis; }, function (v) { st.permis = v; save(); }, { center: true });
      field(g[0], g[3], function () { return st.date; }, function (v) { st.date = v; save(); }, { center: true, px: 11 });
      field(g[0], g[4], function () { return st.heure; }, function (v) { st.heure = v; save(); }, { center: true, px: 11 });
    });
    // Verso : autres examens
    st.rows.slice(0, P2.n).forEach(function (row, i) {
      var base = P2.top + P2.step * i + 12;
      var d = field(p2.sh, [29, 70.5, base], function () { return row.d; }, function (v) { row.d = v; save(); }, { center: true, px: 10 });
      var h = field(p2.sh, [71.5, 113, base], function () { return row.h; }, function (v) { row.h = v; save(); }, { center: true, px: 10 });
      field(p2.sh, [115.5, 558, base], function () { return row.t; }, function (v) {
        row.t = v;
        if (v.trim() && !row.d) { row.d = fdate(note.date); row.h = ftime(note.date); d.value = row.d; h.value = row.h; }
        changed();
      });
    });
    host.replaceChildren(p1.wrap, p2.wrap);
    page2();
    return { pages: 2 };
  }

  function rxPages(st) {
    var last = -1;
    st.rows.forEach(function (r, i) { if (r.t.trim()) last = i; });
    return Math.max(1, Math.ceil((last + 2) / RX.n));
  }

  function renderRx(note, host, save, rerender) {
    var st = ensure(note).rx;
    var np = rxPages(st);
    while (st.rows.length < np * RX.n) st.rows.push({ d: '', h: '', t: '' });
    var pages = [], sigs = [];
    function placeSig() {
      var last = -1;
      st.rows.forEach(function (r, i) { if (r.t.trim()) last = i; });
      sigs.forEach(function (s) { s.hidden = true; });
      if (last < 0) return;
      var idx = last + 1, p = Math.floor(idx / RX.n), r = idx % RX.n;
      if (p >= sigs.length) return;
      var right = (r >= RX.narrowFrom ? 540.1 : 586.8) * S - 6;
      Object.assign(sigs[p].style, { right: (816 - right) + 'px', top: ((RX.top + RX.step * r + 13.6) * S - FPX * 0.93) + 'px' });
      sigs[p].hidden = false;
    }
    for (var p = 0; p < np; p++) {
      var pg = sheet('reg0600.png');
      if (p === 0) {
        field(pg.sh, [99.5, 299, 225.6], function () { return st.allergies; }, function (v) { st.allergies = v; save(); });
        field(pg.sh, [365.5, 579.5, 225.6], function () { return st.intol; }, function (v) { st.intol = v; save(); });
        field(pg.sh, [80.5, 188, 249.8], function () { return st.poids; }, function (v) { st.poids = v; save(); }, { center: true });
        field(pg.sh, [285.5, 383.5, 249.8], function () { return st.taille; }, function (v) { st.taille = v; save(); }, { center: true });
      }
      for (var r = 0; r < RX.n; r++) {
        (function (row, r) {
          var base = RX.top + RX.step * r + 13.6;
          var d = field(pg.sh, [44.5, 107.5, base], function () { return row.d; }, function (v) { row.d = v; save(); }, { center: true, px: 11 });
          var h = field(pg.sh, [108.5, 168, base], function () { return row.h; }, function (v) { row.h = v; save(); }, { center: true, px: 11 });
          field(pg.sh, [171, (r >= RX.narrowFrom ? 540.1 : 586.8) - 3, base], function () { return row.t; }, function (v) {
            row.t = v;
            if (v.trim() && !row.d) { row.d = fdate(note.date); row.h = ftime(note.date); d.value = row.d; h.value = row.h; }
            save(); placeSig();
          }, { onBlur: function () { if (rxPages(st) !== np) rerender(); } });
        })(st.rows[p * RX.n + r], r);
      }
      var sig = el('div', 'fsig');
      sig.textContent = PRO.sig;
      pg.sh.appendChild(sig);
      sigs.push(sig);
      var pn = el('div', 'fpn', { left: (540.6 * S) + 'px', width: (46.2 * S) + 'px', top: (726 * S - FPX * 0.93) + 'px' });
      pn.textContent = np > 1 ? (p + 1) + ' / ' + np : '1';
      pg.sh.appendChild(pn);
      pages.push(pg.wrap);
    }
    host.replaceChildren.apply(host, pages);
    placeSig();
    return { pages: np };
  }

  /** Affiche un formulaire dans le conteneur #pages. kind = 'rx' | 'nph'. */
  function render(kind, note, host, hooks) {
    hooks = hooks || {};
    var save = hooks.save || function () {};
    var again = function () { render(kind, note, host, hooks); if (hooks.fit) hooks.fit(); };
    return kind === 'rx' ? renderRx(note, host, save, again) : renderNph(note, host, save);
  }

  /** Sous-liste sous chaque patient dans la colonne de gauche. */
  function subList(note, active, pick) {
    var c = counts(note);
    var ul = el('ul', 'hist-sub');
    [['rx', 'Ordonnance pharmaco', c.rx, 'REG0600'], ['nph', 'Ordonnance non pharmaco', c.nph, 'REG0455']].forEach(function (d) {
      var li = el('li');
      var b = el('button', 'hist-subitem' + (d[2] ? '' : ' empty'));
      b.type = 'button';
      if (active === d[0]) b.setAttribute('aria-current', 'true');
      b.title = d[3];
      var t = el('span'); t.textContent = d[1];
      var n = el('span', 'hist-subn'); n.textContent = d[2] ? String(d[2]) : '—';
      b.append(t, n);
      b.addEventListener('click', function (e) { e.stopPropagation(); pick(d[0]); });
      li.appendChild(b);
      ul.appendChild(li);
    });
    return ul;
  }

  /** Résumé pour le téléphone après un collage. */
  function summary(orders) {
    if (!orders) return '';
    var c = counts({ orders: orders }), parts = [];
    if (c.rx) parts.push(c.rx + ' médicament' + (c.rx > 1 ? 's' : ''));
    if (c.nph) parts.push(c.nph + ' ordonnance' + (c.nph > 1 ? 's' : '') + ' non pharmaco');
    return parts.length ? 'Jointes : ' + parts.join(', ') : '';
  }

  var api = {
    PRO: PRO, ITEMS: ITEMS, splitPasted: splitPasted, blocks: blocks, matchLine: matchLine,
    parseRx: parseRx, parseNph: parseNph, ensure: ensure, counts: counts, render: render,
    subList: subList, summary: summary, norm: norm
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.ScribeForms = api;
})(this);
