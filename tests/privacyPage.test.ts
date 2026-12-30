// @vitest-environment node
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/*
 * La page de confidentialite (public/confidentialite.html) dit a qui l'application envoie quoi. Elle est
 * demandee par Google Play et par le droit, et elle ne vaut que si elle suit le code : un service ajoute
 * sans qu'elle le nomme la rend fausse. Cet essai relit donc le code (tout le texte de src/ hors essais),
 * releve chaque hote https que l'application peut contacter, et exige que la page le nomme, ou que l'hote
 * soit dans la liste des simples liens (ouverts par l'utilisateur dans son navigateur, jamais lus par
 * l'application).
 */

const root = process.cwd();
const page = readFileSync(join(root, 'public', 'confidentialite.html'), 'utf8');
const body = /<body>([\s\S]*)<\/body>/.exec(page)?.[1] ?? '';
const text = body
  .replace(/<[^>]+>/g, ' ')
  .replace(/\s+/g, ' ')
  .trim();

function sourceFiles(directory: string): string[] {
  const files: string[] = [];
  for (const name of readdirSync(directory)) {
    const path = join(directory, name);
    if (statSync(path).isDirectory()) {
      files.push(...sourceFiles(path));
    } else if (/\.(ts|tsx)$/.test(name) && !/\.(test|spec)\.tsx?$/.test(name)) {
      files.push(path);
    }
  }
  return files;
}

/** Les hotes que le code ecrit en `https://hote`, sans les adresses d'exemple des essais ou du texte. */
function hostsInCode(): string[] {
  const hosts = new Set<string>();
  for (const file of sourceFiles(join(root, 'src'))) {
    for (const match of readFileSync(file, 'utf8').matchAll(/https:\/\/([a-z0-9.-]+)/gi)) {
      const host = match[1];
      if (host !== undefined && !/(^|\.)(example|invalid|test)(\.|$)/.test(host)) {
        hosts.add(host.toLowerCase());
      }
    }
  }
  return [...hosts].sort();
}

/**
 * Des liens que l'utilisateur ouvre lui-meme (mentions des cartes, bouton de la carte officielle de
 * vigilance, bulletin officiel d'avalanche et portail ou se cree la cle de l'API, telechargement de
 * l'APK) : l'application ne les lit pas, rien ne part avant le clic. S'y ajoutent les adresses que
 * l'application ECRIT dans un fichier qu'elle fabrique (l'attribution en tete d'un export en tableau) :
 * elles se lisent dans le fichier, l'application ne les contacte jamais.
 */
const LINKS_ONLY = new Set([
  'www.rainviewer.com',
  'www.openstreetmap.org',
  'www.eumetsat.int',
  'vigilance.meteofrance.fr',
  'meteofrance.com',
  'portail-api.meteofrance.fr',
  'www.vigicrues.gouv.fr',
  'github.com',
  'creativecommons.org',
]);

describe('public/confidentialite.html', () => {
  it('nomme chaque hote que l’application contacte', () => {
    const missing = hostsInCode().filter((host) => !LINKS_ONLY.has(host) && !page.includes(host));
    expect(missing).toEqual([]);
  });

  it('ne garde dans la liste des simples liens que des hotes que le code ecrit encore', () => {
    const present = new Set(hostsInCode());
    const stale = [...LINKS_ONLY].filter((host) => !present.has(host));
    expect(stale).toEqual([]);
  });

  it('dit que le bulletin d’avalanche n’est demandé qu’avec une clé, sans position, et que la clé ne quitte pas l’appareil', () => {
    expect(text).toContain('Seulement si vous avez saisi');
    expect(text).toContain('numéro du massif');
    expect(text).toContain('jamais ses coordonnées');
    expect(text).toContain('dans l’en-tête de la requête, jamais dans l’adresse');
    expect(text).toContain('Sans clé, Relevé n’envoie rien à ce service');
    expect(text).toContain('n’entrent ni dans la sauvegarde en fichier');
  });

  it('dit que « Tester la clé » fait une seule demande avec la clé saisie, même avant son enregistrement, et laquelle', () => {
    // Le bouton envoie la cle tapee (pas encore enregistree) a Meteo-France : la page le dit, pour chaque cle.
    expect(text).toContain('« Tester la clé » fait une seule demande avec la clé saisie');
    expect(text).toContain('même avant son enregistrement');
    expect(text).toContain('le bulletin du Mont-Blanc (le numéro du massif)');
    expect(text).toContain('seulement la liste des stations');
  });

  it('dit qu’il y a une clé par API de Météo-France, et que celle du bulletin sert à défaut pour les stations', () => {
    expect(text).toContain('une clé pour chaque API');
    expect(text).toContain('celle du bulletin d’avalanche est alors envoyée à la place');
  });

  it('dit que la station de Météo-France n’est lue qu’avec une clé et feuillet ouvert, sans position, et que son numéro dit la zone', () => {
    // Sol et neige mesures (K3b) : meme hote, cle de l'API « Donnees d'observation » (celle des stations, ou a
    // defaut celle du bulletin) ; la liste des stations ne porte rien de la personne, puis le numero de une a
    // trois stations proches (choisies sur l'appareil). Le numero dit pourtant, a quelques dizaines de
    // kilometres pres, la zone regardee : la page ne le tait pas.
    expect(text).toContain('sol et neige mesurés à une station (facultatif, avec votre clé)');
    expect(text).toContain('« Sol, neige et eau » est ouvert');
    expect(text).toContain(
      'Replié, le feuillet ne lit pas la station, et l’impression ne la lit pas non plus',
    );
    expect(text).toContain('la même pour tout le monde (ni position ni nom de lieu');
    expect(text).toContain('le numéro d’une à trois stations proches du lieu');
    expect(text).toContain('les stations proches sont choisies sur l’appareil');
    expect(text).toContain('Un numéro de station dit pourtant');
    expect(text).toContain(
      'une pour le bulletin d’avalanche, une autre pour les mesures des stations',
    );
    expect(text).toContain('Sans clé, Relevé n’envoie rien à ces demandes');
  });

  it('dit que Hub’Eau n’est interrogé que feuillet ouvert, avec une position arrondie, sans clé', () => {
    // Cours d'eau (K1) : la lecture ne part que d'un feuillet ouvert (l'appareil retient ce choix : laisse
    // ouvert, il lit a chaque affichage), jamais replie ni a l'impression, et ne porte ni la position exacte
    // (arrondie au dixieme de degre) ni aucune cle.
    expect(text).toContain('« Cours d’eau » est ouvert');
    expect(text).toContain('si vous l’avez laissé ouvert (l’appareil retient ce choix)');
    expect(text).toContain(
      'Replié, le feuillet ne lit rien, et l’impression ne le lit pas non plus',
    );
    expect(text).toContain('arrondi au dixième de degré');
    expect(text).toContain('la position exacte ne part pas');
    expect(text).toContain('codes des stations');
    expect(text).toContain('Aucune clé, aucun compte : rien de vous');
  });

  it('dit ce qui reste sur l’appareil, et comment l’effacer avec le bouton qui existe', () => {
    expect(text).toContain('Purger les données locales');
    const settings = readFileSync(join(root, 'src', 'ui', 'components', 'Settings.tsx'), 'utf8');
    expect(settings).toContain('Purger les données locales');
    expect(text).toContain('Ma position');
  });

  it('dit que les explications fermées du premier lancement restent sur l’appareil', () => {
    // La cle `meteo-fr:welcome-closed` (K10) : la page dit tout ce que l'application garde, meme un detail.
    expect(text).toContain('les explications du premier lancement que vous avez fermées');
  });

  it('dit que le tableau CSV est fabriqué sur l’appareil, porte le lieu, et ne part que par un geste', () => {
    // L'export en tableau (K11) : rien n'est envoye, mais le fichier dit le lieu et ses coordonnees.
    expect(text).toContain('l’enregistrement d’un tableau CSV');
    expect(text).toContain('fabriqué sur l’appareil');
    expect(text).toContain('ses coordonnées');
    expect(text).toContain('à vous de choisir à qui le remettre');
  });

  it('dit que la purge emporte aussi les cartes téléchargées', () => {
    // Les tuiles gardees disent quelles zones on a regardees : la purge les efface (clearTileCache).
    expect(text).toMatch(/« Purger les données locales » efface[^.]*cartes téléchargées/);
  });

  it('dit que les vignettes de carte regardées sont gardées sur l’appareil, combien de temps, et que la purge les emporte', () => {
    // Cartes en ligne persistantes (29 decembre) : le fond de carte regarde se garde sept jours (pwa/tileCache.ts), dans
    // l'application Android comme dans le navigateur ; il dit quelles zones on a regardees, donc la purge l'emporte.
    expect(text).toMatch(/vignettes[^.]*gardées sur l’appareil/);
    expect(text).toContain('sept jours');
    expect(text).toMatch(/« Purger les données locales » efface[^.]*vignettes de carte/);
  });

  it('dit qu’il n’y a ni compte, ni publicité, ni mesure d’audience', () => {
    expect(text).toMatch(/aucun compte/i);
    expect(text).toMatch(/publicité/i);
    expect(text).toMatch(/mesure d’audience/i);
  });

  it('donne un contact public, sans adresse de courriel', () => {
    expect(page).toContain('https://github.com/lachand/releve-meteo/issues');
    expect(page).not.toMatch(/mailto:|[a-z0-9._-]+@[a-z0-9.-]+\.[a-z]{2,}/i);
  });

  it('est en francais accentue, avec l’apostrophe typographique', () => {
    expect(page).toContain('<html lang="fr">');
    expect(text).toContain('Confidentialité');
    expect(text).not.toContain("'");
  });
});
