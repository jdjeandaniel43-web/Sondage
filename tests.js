const http = require('http');

function requete(methode, chemin, corps) {
  return new Promise((resolve, reject) => {
    const options = {
      host: '127.0.0.1',
      port: process.env.PORT || 3000,
      path: chemin,
      method: methode,
      headers: corps ? { 'Content-Type': 'application/json' } : {}
    };
    const req = http.request(options, (res) => {
      let donnees = '';
      res.on('data', (m) => { donnees += m; });
      res.on('end', () => resolve({ code: res.statusCode, corps: donnees }));
    });
    req.on('error', reject);
    if (corps) req.write(JSON.stringify(corps));
    req.end();
  });
}

function check(nom, condition, detail) {
  console.log((condition ? 'OK   ' : 'FAIL ') + nom + (condition ? '' : '  => ' + detail));
  if (!condition) process.exitCode = 1;
}

(async () => {
  const accueil = await requete('GET', '/');
  check('GET / = 200', accueil.code === 200, accueil.code);
  check('Page d\'accueil contient le titre', accueil.corps.includes('Ton avis sur un livre pour gagner'), 'titre absent');

  const resultats = await requete('GET', '/resultats');
  check('GET /resultats = 200', resultats.code === 200, resultats.code);
  check('Page résultats protégée', resultats.corps.includes('Page protégée'), 'écran mot de passe absent');

  const inconnu = await requete('GET', '/inconnu');
  check('GET /inconnu = 404', inconnu.code === 404, inconnu.code);

  const valide = await requete('POST', '/api/reponse', {
    id: 'test-id-1',
    q1: 'Soins infirmiers',
    q2: 'Oui, souvent',
    q3: ['A', 'B'],
    q4: 'Oui, c\'est sûr',
    q5: 'Entre 2.000F et 3.000F',
    q6: 'On naît pauvre, débrouille-toi.'
  });
  check('POST réponse valide = 200', valide.code === 200, valide.code + ' ' + valide.corps);

  const doublon = await requete('POST', '/api/reponse', {
    id: 'test-id-1',
    q1: 'Soins infirmiers',
    q2: 'Oui, souvent',
    q3: ['A'],
    q4: 'Non',
    q5: 'Moins de 2.000F',
    q6: 'test'
  });
  check('POST doublon = 409', doublon.code === 409, doublon.code);

  const seconde = await requete('POST', '/api/reponse', {
    id: 'test-id-2',
    q1: 'Obstétrique (sage-femme / maïeuticien)',
    q2: 'Oui, presque à chaque fois',
    q3: ['B'],
    q4: 'Oui, si le prix est bon',
    q5: 'Entre 3.000F et 5.000F',
    q6: 'Tu es une fille, trouve un mari.'
  });
  check('POST 2e réponse = 200', seconde.code === 200, seconde.code + ' ' + seconde.corps);

  const invalide = await requete('POST', '/api/reponse', { q1: 'Triche' });
  check('POST invalide = 400', invalide.code === 400, invalide.code);

  const aucuneMelangee = await requete('POST', '/api/reponse', {
    id: 'test-id-3',
    q1: 'Autre filière de santé',
    q2: 'Rarement',
    q3: ['A', 'Aucune'],
    q4: 'Je ne sais pas encore',
    q5: 'Je ne paierais pas pour ce livre',
    q6: 'Rien'
  });
  check('POST avec Aucune + une idée = 400', aucuneMelangee.code === 400, aucuneMelangee.code);

  const mauvaisMdp = await requete('POST', '/api/resultats', { motdepasse: 'faux' });
  check('Résultats avec mauvais mot de passe = 401', mauvaisMdp.code === 401, mauvaisMdp.code);

  const stats = await requete('POST', '/api/resultats', { motdepasse: 'test1234' });
  check('Résultats avec bon mot de passe = 200', stats.code === 200, stats.code);
  const donnees = JSON.parse(stats.corps);
  check('Total = 2', donnees.total === 2, donnees.total);
  check('Indicateur Q4 = 100 %', donnees.indicateur.pourcentageOuiQ4 === 100, donnees.indicateur.pourcentageOuiQ4);
  check('Prix le plus choisi présent', typeof donnees.indicateur.prixLePlusChoisi === 'string', donnees.indicateur.prixLePlusChoisi);
  check('Classement Q3 : B devant A', donnees.classementQ3[0].idee === 'B', JSON.stringify(donnees.classementQ3));
  check('2 témoignages Q6', donnees.q6.length === 2, donnees.q6.length);

  const exportCsv = await requete('POST', '/api/export', { motdepasse: 'test1234' });
  check('Export CSV = 200', exportCsv.code === 200, exportCsv.code);
  check('CSV contient les en-têtes', exportCsv.corps.includes('Date;Q1;Q2;Q3;Q4;Q5;Q6'), exportCsv.corps.slice(0, 80));
  check('CSV contient un témoignage', exportCsv.corps.includes('débrouille-toi'), 'témoignage absent');
})().catch((e) => { console.error('ERREUR TESTS :', e.message); process.exitCode = 1; });
