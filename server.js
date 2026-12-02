const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const PORT = process.env.PORT || 3000;
const PASSWORD = process.env.RESULTATS_PASSWORD || 'changemoi';
const DATA_DIR = path.join(__dirname, 'data');
const DATA_FILE = path.join(DATA_DIR, 'reponses.json');
const PUBLIC_DIR = path.join(__dirname, 'public');

const Q1_OPTIONS = ['Soins infirmiers', 'Obstétrique (sage-femme / maïeuticien)', 'Autre filière de santé'];
const Q2_OPTIONS = ['Oui, presque à chaque fois', 'Oui, souvent', 'Rarement', 'Jamais'];
const Q3_OPTIONS = ['A', 'B', 'C', 'Aucune'];
const Q4_OPTIONS = ['Oui, c\'est sûr', 'Oui, si le prix est bon', 'Je ne sais pas encore', 'Non'];
const Q5_OPTIONS = ['Moins de 2.000F', 'Entre 2.000F et 3.000F', 'Entre 3.000F et 5.000F', 'Entre 5.000F et 10.000F', 'Plus de 10.000F', 'Je ne paierais pas pour ce livre'];

const tentatives = new Map();

function lireReponses() {
  try {
    const brut = fs.readFileSync(DATA_FILE, 'utf8');
    const liste = JSON.parse(brut);
    return Array.isArray(liste) ? liste : [];
  } catch {
    return [];
  }
}

function ecrireReponses(liste) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(DATA_FILE, JSON.stringify(liste, null, 2));
}

function limiteAtteinte(ip) {
  const maintenant = Date.now();
  const entree = tentatives.get(ip);
  if (!entree || maintenant > entree.reset) {
    tentatives.set(ip, { count: 1, reset: maintenant + 15 * 60 * 1000 });
    return false;
  }
  entree.count += 1;
  return entree.count > 20;
}

function envoyerJSON(res, code, objet) {
  const corps = JSON.stringify(objet);
  res.writeHead(code, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store'
  });
  res.end(corps);
}

function lireCorps(req) {
  return new Promise((resolve, reject) => {
    let donnees = '';
    req.on('data', (morceau) => {
      donnees += morceau;
      if (donnees.length > 10000) {
        reject(new Error('Corps trop grand'));
        req.destroy();
      }
    });
    req.on('end', () => {
      try {
        resolve(donnees ? JSON.parse(donnees) : {});
      } catch {
        reject(new Error('JSON invalide'));
      }
    });
    req.on('error', reject);
  });
}

function echapperCSV(valeur) {
  const texte = String(valeur ?? '');
  if (/[",;\n]/.test(texte)) {
    return '"' + texte.replace(/"/g, '""') + '"';
  }
  return texte;
}

function construireCSV(liste) {
  const entetes = ['Date', 'Q1', 'Q2', 'Q3', 'Q4', 'Q5', 'Q6'];
  const lignes = liste.map((r) => [
    r.date,
    r.q1,
    (r.q3 || []).join(' + '),
    r.q2,
    r.q4,
    r.q5,
    r.q6
  ]);
  const rangées = [entetes, ...lignes].map((l) => l.map(echapperCSV).join(';'));
  return '\ufeff' + rangées.join('\n');
}

function agréger(liste) {
  const compter = (cle) => {
    const comptes = {};
    for (const r of liste) {
      const valeur = r[cle];
      if (cle === 'q3') {
        for (const idee of valeur || []) {
          comptes[idee] = (comptes[idee] || 0) + 1;
        }
      } else if (valeur) {
        comptes[valeur] = (comptes[valeur] || 0) + 1;
      }
    }
    return comptes;
  };

  const total = liste.length;
  const ouiQ4 = (liste.filter((r) => r.q4 === 'Oui, c\'est sûr').length
    + liste.filter((r) => r.q4 === 'Oui, si le prix est bon').length);

  const comptesQ5 = compter('q5');
  let prixChoisi = null;
  let maxPrix = 0;
  for (const [prix, n] of Object.entries(comptesQ5)) {
    if (n > maxPrix) {
      maxPrix = n;
      prixChoisi = prix;
    }
  }

  const comptesQ3 = compter('q3');
  const classementQ3 = ['A', 'B', 'C']
    .map((idee) => ({ idee, nombre: comptesQ3[idee] || 0 }))
    .sort((a, b) => b.nombre - a.nombre);

  return {
    total,
    dateGeneration: new Date().toISOString(),
    q1: compter('q1'),
    q2: compter('q2'),
    q3: comptesQ3,
    classementQ3,
    q4: compter('q4'),
    q5: comptesQ5,
    q6: liste
      .filter((r) => r.q6)
      .map((r) => ({ date: r.date, texte: r.q6 })),
    indicateur: {
      pourcentageOuiQ4: total ? Math.round((ouiQ4 / total) * 100) : 0,
      ouiSur: liste.filter((r) => r.q4 === 'Oui, c\'est sûr').length,
      ouiSiPrixBon: liste.filter((r) => r.q4 === 'Oui, si le prix est bon').length,
      prixLePlusChoisi: prixChoisi,
      nombrePrixChoisi: maxPrix
    }
  };
}

function servirFichier(res, fichier, type) {
  fs.readFile(path.join(PUBLIC_DIR, fichier), (err, contenu) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Page introuvable');
      return;
    }
    res.writeHead(200, {
      'Content-Type': type + '; charset=utf-8',
      'Cache-Control': 'no-cache'
    });
    res.end(contenu);
  });
}

const serveur = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const ip = req.socket.remoteAddress || '?';

  try {
    if (req.method === 'GET' && (url.pathname === '/' || url.pathname === '/index.html')) {
      servirFichier(res, 'index.html', 'text/html');
      return;
    }

    if (req.method === 'GET' && url.pathname === '/resultats') {
      servirFichier(res, 'resultats.html', 'text/html');
      return;
    }

    if (req.method === 'POST' && url.pathname === '/api/reponse') {
      const corps = await lireCorps(req);
      const erreurs = [];
      if (!Q1_OPTIONS.includes(corps.q1)) erreurs.push('q1');
      if (!Q2_OPTIONS.includes(corps.q2)) erreurs.push('q2');
      const q3 = Array.isArray(corps.q3) ? corps.q3.filter((v) => Q3_OPTIONS.includes(v)) : [];
      if (q3.length === 0) erreurs.push('q3');
      if (q3.includes('Aucune') && q3.length > 1) erreurs.push('q3');
      if (!Q4_OPTIONS.includes(corps.q4)) erreurs.push('q4');
      if (!Q5_OPTIONS.includes(corps.q5)) erreurs.push('q5');
      const q6 = String(corps.q6 || '').trim().slice(0, 200);
      if (!q6) erreurs.push('q6');
      if (erreurs.length > 0) {
        envoyerJSON(res, 400, { erreur: 'Réponses invalides', champs: erreurs });
        return;
      }

      const liste = lireReponses();
      const id = typeof corps.id === 'string' && corps.id.length <= 64 ? corps.id : crypto.randomUUID();
      if (liste.some((r) => r.id === id)) {
        envoyerJSON(res, 409, { erreur: 'deja' });
        return;
      }

      liste.push({
        id,
        date: new Date().toISOString(),
        q1: corps.q1,
        q2: corps.q2,
        q3,
        q4: corps.q4,
        q5: corps.q5,
        q6
      });
      ecrireReponses(liste);
      envoyerJSON(res, 200, { ok: true });
      return;
    }

    if (req.method === 'POST' && url.pathname === '/api/resultats') {
      if (limiteAtteinte(ip)) {
        envoyerJSON(res, 429, { erreur: 'Trop de tentatives. Réessaie plus tard.' });
        return;
      }
      const corps = await lireCorps(req);
      if (corps.motdepasse !== PASSWORD) {
        envoyerJSON(res, 401, { erreur: 'Mot de passe incorrect.' });
        return;
      }
      envoyerJSON(res, 200, agréger(lireReponses()));
      return;
    }

    if (req.method === 'POST' && url.pathname === '/api/export') {
      if (limiteAtteinte(ip)) {
        envoyerJSON(res, 429, { erreur: 'Trop de tentatives. Réessaie plus tard.' });
        return;
      }
      const corps = await lireCorps(req);
      if (corps.motdepasse !== PASSWORD) {
        envoyerJSON(res, 401, { erreur: 'Mot de passe incorrect.' });
        return;
      }
      const csv = construireCSV(lireReponses());
      res.writeHead(200, {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': 'attachment; filename="reponses-sondage.csv"'
      });
      res.end(csv);
      return;
    }

    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Page introuvable');
  } catch {
    envoyerJSON(res, 400, { erreur: 'Requête invalide.' });
  }
});

serveur.listen(PORT, () => {
  console.log('Sondage démarré sur http://localhost:' + PORT);
  if (!process.env.RESULTATS_PASSWORD) {
    console.log('ATTENTION : variable RESULTATS_PASSWORD non définie, mot de passe par défaut "changemoi".');
  }
});
