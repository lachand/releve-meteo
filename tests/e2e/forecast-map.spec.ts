import { expect } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import { LYON_URL, stubApis } from './apiStub';
import type { StubOptions } from './apiStub';
import AxeBuilder from './axe';
import { test } from './fixtures';

/*
 * Carte de prevision : six couches (pluie, neige, temperature, vent, rafales, orage) et les mesures des
 * aerodromes du relais, posees a l'heure en cours. L'horloge est figee au 28 septembre 2026, 13h27 UTC
 * (apiStub.ts) ; la grille est la capture reelle de Lyon (81 points, 48 heures a partir de 17h), a
 * laquelle `grid: { extras: true }` ajoute les rafales et la neige CONSTRUITES A LA MAIN
 * (tests/fixtures/gridExtras.ts, pas une capture : la capture date d'avant ces deux variables). Ce qui
 * s'y lit de la neige et des rafales vient donc de cette construction, pas d'un modele. Leur FORME est
 * celle du service le 29 decembre 2026 : AROME HD, le modele retenu, donne les rafales mais sa neige est
 * toute a null ; la carte la lit alors chez AROME France, a la demande, et le dit.
 */

const SECTION_TITLE = /^Pluie, neige, température, vent et orage selon /;

/** Le feuillet de la carte de prevision, pour ne pas confondre ses commandes avec celles du desaccord. */
function forecast(page: Page): Locator {
  return page.locator('section', {
    has: page.getByRole('heading', { level: 2, name: SECTION_TITLE }),
  });
}

async function openForecast(page: Page, options: StubOptions = {}): Promise<Locator> {
  await stubApis(page, { grid: { extras: true }, ...options });
  await page.goto(`${LYON_URL}&vue=carte`);
  const section = forecast(page);
  await expect(section.getByRole('slider', { name: 'Échéance de la carte' })).toBeVisible({
    timeout: 20000,
  });
  return section;
}

async function choose(section: Locator, layer: string): Promise<void> {
  const button = section
    .getByRole('group', { name: 'Grandeur affichée' })
    .getByRole('button', { name: layer, exact: true });
  await button.click();
  await expect(button).toHaveAttribute('aria-pressed', 'true');
}

/** Les mesures d'aerodromes posees sur la carte : une etiquette a bord plein, marquee « observe ». */
function tags(section: Locator): Locator {
  return section.locator('.leaflet-marker-icon[data-provenance="observed"]');
}

function aerodromeList(section: Locator): Locator {
  return section.getByRole('region', { name: 'Mesures d’aérodromes de la carte' });
}

async function violations(page: Page): Promise<string[]> {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  return results.violations.map(
    (v) =>
      `${v.id} (${v.impact ?? 'n/a'}) : ${v.nodes
        .slice(0, 4)
        .map((n) => n.target.join(' '))
        .join(' ; ')}`,
  );
}

test('propose six couches, la neige juste après la pluie, et le dit au lecteur d’écran', async ({
  page,
}) => {
  const section = await openForecast(page);
  const group = section.getByRole('group', { name: 'Grandeur affichée' });
  await expect(group.getByRole('button')).toHaveText([
    'Pluie',
    'Neige',
    'Température',
    'Vent',
    'Rafales',
    'Orage',
  ]);
  // La grille a de la pluie dans les 48 heures : c'est la couche de depart.
  await expect(group.getByRole('button', { name: 'Pluie', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  // La pluie dit que la neige y est comptee en equivalent eau, et ou la voir seule.
  await expect(section.getByText(/neige comprise en équivalent eau/)).toBeVisible();
});

test('le vent : résumé en mots, légende, cases les plus ventées, flèches et limite de la maille', async ({
  page,
}) => {
  const section = await openForecast(page);
  await choose(section, 'Vent');

  await expect(
    section.getByText('Vent de 20 km/h ou plus sur 11 cases sur 81, jusqu’à 24 km/h.'),
  ).toBeVisible();
  await expect(section.getByRole('list', { name: 'Légende du vent moyen, km/h' })).toBeVisible();
  const cells = section.getByRole('region', { name: 'Cases les plus marquées de la carte' });
  await expect(
    cells.getByRole('heading', { name: 'Cases les plus ventées (prévu)' }),
  ).toBeVisible();
  await expect(cells.getByRole('listitem').first()).toContainText(/km\/h du /);
  // Une fleche par case ecrite (une etiquette sur deux a ce zoom, jamais sous le lieu).
  await expect(section.locator('.leaflet-marker-icon svg').first()).toBeAttached();
  // La limite de la maille est dite a l'ecran : la case n'est pas le fond de vallee.
  await expect(section.getByText(/une case tous les 12,5\skm/)).toBeVisible();
  await expect(section.getByText(/ne résout ni les vallées étroites ni les crêtes/)).toBeVisible();
});

test('les rafales : une case sans rafale est dite sans valeur, jamais lue comme zéro', async ({
  page,
}) => {
  const section = await openForecast(page);
  await choose(section, 'Rafales');

  await expect(
    section.getByText('Rafales de 40 km/h ou plus sur 11 cases sur 81, jusqu’à 46 km/h.'),
  ).toBeVisible();
  await expect(section.getByRole('list', { name: 'Légende des rafales, km/h' })).toBeVisible();
  const cells = section.getByRole('region', { name: 'Cases les plus marquées de la carte' });
  await expect(
    cells.getByRole('heading', { name: 'Cases aux rafales les plus fortes (prévu)' }),
  ).toBeVisible();
  await expect(cells.getByText('1 case sans valeur n’est pas classée.')).toBeVisible();
  await expect(section.getByText(/ce n’est pas une rafale nulle/)).toBeVisible();
  await expect(section.getByText(/le vent moyen ne la remplace pas/)).toBeVisible();
});

test('la neige : cumul sur 24 heures, curseur borné, case sans cumul dite, aucune quantité observée', async ({
  page,
}) => {
  const section = await openForecast(page);
  // Portee de la pluie : le dernier index que la grille couvre (les dernieres heures de la capture sont vides).
  const slider = section.getByRole('slider', { name: 'Échéance de la carte' });
  const rainMax = Number(await slider.getAttribute('max'));
  expect(rainMax).toBeGreaterThan(24);
  await choose(section, 'Neige');

  // 17 h lundi, la premiere heure de la grille : les 24 heures qui suivent tiennent dans les 48.
  await expect(
    section.getByText(
      'Neige prévue sur 26 cases sur 81, de lundi 17h à mardi 17h, jusqu’à 7,2 cm.',
    ),
  ).toBeVisible();
  await expect(section.getByText(/cumul des 24 h suivantes/)).toBeVisible();
  await expect(
    section.getByRole('list', { name: 'Légende de la neige, cm cumulés en 24 heures' }),
  ).toBeVisible();

  // Le curseur s'arrete 24 heures avant la fin du modele : plus loin, le cumul serait incomplet.
  await expect(slider).toHaveAttribute('min', '0');
  await expect(slider).toHaveAttribute('max', String(rainMax - 24));

  const cells = section.getByRole('region', { name: 'Cases les plus marquées de la carte' });
  await expect(
    cells.getByRole('heading', { name: 'Cases où il tombe le plus de neige (prévu)' }),
  ).toBeVisible();
  await expect(cells.getByRole('listitem').first()).toContainText(/^À .* : 7,2\scm en 24\sh$/);
  // Une case a une heure manquante : son cumul n'est pas calculable, elle n'est pas classee, ce n'est pas un zero.
  await expect(
    cells.getByText(
      '1 case sans cumul calculable (il manque au moins une heure) n’est pas classée.',
    ),
  ).toBeVisible();

  // Aucune quantite observee, et le radar dit qu'il ne donne pas de quantite.
  await expect(section.getByText(/Aucune quantité de neige observée n’est affichée/)).toBeVisible();
  await expect(
    page.getByText(/La teinte propre à la neige que le radar ajoute dit le type de précipitation/),
  ).toBeVisible();

  // De retour sur la pluie, le curseur retrouve toute sa portee.
  await choose(section, 'Pluie');
  await expect(slider).toHaveAttribute('max', String(rainMax));
});

/**
 * Les grilles de la carte de prevision demandees au service (9 x 9 points), par modele. Sans mesure locale
 * (`failVerification`), le modele retenu est AROME ; avec elle, la verification peut en retenir un autre,
 * ICON-D2 par exemple, qui donne lui-meme la neige : ce n'est pas le cas que ces essais exercent.
 */
function recordGridRequests(page: Page): string[] {
  const asked: string[] = [];
  page.on('request', (request) => {
    const url = new URL(request.url());
    if (
      url.hostname === 'api.open-meteo.com' &&
      url.searchParams.get('latitude')?.split(',').length === 81
    ) {
      asked.push(url.searchParams.get('models') ?? '');
    }
  });
  return asked;
}

test('la neige d’AROME est lue chez AROME France, demandée au choix de la couche, et dite', async ({
  page,
}) => {
  // Cinq choix de couche et une dizaine de lectures sur une page qui porte quatre cartes : 12 s sous WebKit seul,
  // 29 a 30 s avec trois processus en parallele (la CI en lance deux), pour un delai de 30 s. Le dernier clic
  // arrivait alors apres le delai (CI de a8d4042 et ace3d77, premier essai seulement, reprise verte). Le delai est
  // triple ; aucune assertion n'est retiree.
  test.slow();
  const asked = recordGridRequests(page);
  const section = await openForecast(page, { failVerification: true });
  // A l'ouverture : AROME seul. Le voisin coute 81 appels de plus au quota, il ne vient qu'a la demande.
  expect(asked).toEqual(['meteofrance_arome_france_hd']);
  await choose(section, 'Rafales');
  expect(asked).toHaveLength(1);

  await choose(section, 'Neige');
  await expect(
    section.getByText(
      'Neige prévue sur 26 cases sur 81, de lundi 17h à mardi 17h, jusqu’à 7,2 cm.',
    ),
  ).toBeVisible();
  expect(asked).toEqual(['meteofrance_arome_france_hd', 'meteofrance_arome_france']);
  // Le texte dit que la neige est celle d'AROME France, et pourquoi, avec sa maille : jamais en silence.
  await expect(
    section.getByText(
      /Neige prévue par AROME France, et non par AROME : AROME ne la fournit pas, la carte la lit donc chez son voisin du même producteur \(maille 2,5\skm\)/,
    ),
  ).toBeVisible();
  // La carte reste celle d'AROME, et la neige reste prevue.
  await expect(
    section.getByRole('heading', { level: 2, name: /selon AROME, 48 heures$/ }),
  ).toBeVisible();
  await expect(
    section.getByRole('heading', { name: 'Cases où il tombe le plus de neige (prévu)' }),
  ).toBeVisible();

  // Revenir a la neige ne rappelle pas le service, et les autres couches sont celles d'AROME.
  await choose(section, 'Pluie');
  await choose(section, 'Neige');
  await expect(section.getByText(/^Neige prévue sur 26 cases/)).toBeVisible();
  expect(asked).toHaveLength(2);
  await choose(section, 'Rafales');
  await expect(section.getByText(/et non par AROME/)).toHaveCount(0);
  await expect(
    section.getByText(/^Prévu par AROME|Rafales prévues par AROME /).first(),
  ).toBeVisible();
});

test('si AROME France ne répond pas, la couche Neige reste vide et le dit, le reste de la carte reste lisible', async ({
  page,
}) => {
  const section = await openForecast(page, {
    failVerification: true,
    grid: { extras: true, neighbourStatus: 429 },
  });
  await choose(section, 'Neige');
  const notice =
    'AROME ne fournit pas la neige, et AROME France ne l’a pas donnée pour l’instant : la couche reste vide.';
  await expect(section.getByText(notice)).toBeVisible();
  // Ni neige inventee, ni zero, ni liste de cases : la couche est vide.
  await expect(section.getByText(/^Neige prévue sur /)).toHaveCount(0);
  await expect(
    section.getByRole('region', { name: 'Cases les plus marquées de la carte' }),
  ).toHaveCount(0);
  expect(await violations(page)).toEqual([]);
  // Les autres couches ne dependent pas du voisin.
  await choose(section, 'Température');
  await expect(section.getByText(/^De -?\d+ à -?\d+ °C sur la zone\.$/)).toBeVisible();
  await expect(section.getByText(notice)).toHaveCount(0);
});

test('les mesures des aérodromes se posent à l’heure en cours, datées, à côté de la case prévue', async ({
  page,
}) => {
  const section = await openForecast(page, { relay: { ageMinutes: 20 } });
  await choose(section, 'Température');

  // Deux aerodromes du relais tombent dans la zone : Lyon/St-Exupery et Grenoble/Alpes-Isere.
  await expect(tags(section)).toHaveCount(2);
  await expect(tags(section).first()).toHaveText(/^4\s°CLFLL · 20 min$/);
  await expect(tags(section).nth(1)).toHaveText(/^3\s°CLFLS · /);

  const list = aerodromeList(section);
  await expect(list.getByRole('heading', { name: 'Mesures d’aérodromes (observé)' })).toBeVisible();
  const lyon = list.getByRole('listitem').filter({ hasText: '(LFLL)' });
  await expect(lyon).toContainText('Lyon/St-Exupéry (LFLL)');
  await expect(lyon).toContainText('bulletin d’il y a 20 min');
  // La mesure est observee, la case prevue : deux valeurs, deux provenances, jamais fondues.
  await expect(lyon.locator('[data-provenance="observed"]')).toHaveText(/^4\s°C$/);
  await expect(lyon.locator('[data-provenance="forecast"]')).toHaveText(/°C$/);
  await expect(section.getByText(/pas à l’aérodrome/).first()).toBeVisible();
  await expect(
    section.getByText(/étiquettes à bord plein sont des mesures d’aérodromes/),
  ).toBeVisible();
});

test('le vent mesuré se pose avec sa flèche ; sans rafale au bulletin, aucune étiquette et la liste le dit', async ({
  page,
}) => {
  const section = await openForecast(page, { relay: { ageMinutes: 20 } });
  await choose(section, 'Vent');

  await expect(tags(section)).toHaveCount(2);
  await expect(tags(section).first()).toHaveText(/^9\skm\/hLFLL · 20 min$/);
  await expect(tags(section).first().locator('svg')).toBeAttached();
  await expect(tags(section).nth(1)).toHaveText(/^17\skm\/hLFLS · /);

  await choose(section, 'Rafales');
  await expect(tags(section)).toHaveCount(0);
  const list = aerodromeList(section);
  await expect(list.getByRole('listitem')).toHaveCount(2);
  await expect(
    list.getByText('aucune rafale signalée dans le bulletin (ce n’est pas une rafale nulle)'),
  ).toHaveCount(2);
});

test('rien ne se pose sur la pluie, la neige ni l’orage, que le relais ne mesure pas', async ({
  page,
}) => {
  const section = await openForecast(page, { relay: { ageMinutes: 20 } });
  for (const layer of ['Pluie', 'Neige', 'Orage']) {
    await choose(section, layer);
    await expect(tags(section)).toHaveCount(0);
    await expect(aerodromeList(section)).toHaveCount(0);
  }
});

test('un bulletin de plus d’une heure et demie est posé, mais dit ancien', async ({ page }) => {
  const section = await openForecast(page, { relay: { ageMinutes: 100 } });
  await choose(section, 'Température');

  await expect(tags(section).first()).toHaveText(/^4\s°CLFLL · 1\sh\s40, ancien$/);
  await expect(tags(section).first()).toHaveAttribute('data-old', '');
  await expect(aerodromeList(section).getByRole('listitem').first()).toContainText('(ancien)');
});

test('un bulletin de plus de trois heures n’est pas posé, et la carte le dit', async ({ page }) => {
  const section = await openForecast(page, { relay: { ageMinutes: 4 * 60 } });
  await choose(section, 'Température');

  await expect(tags(section)).toHaveCount(0);
  await expect(
    section.getByText('Aucun bulletin d’aérodrome récent dans la zone de la carte.'),
  ).toBeVisible();
});

test('les mesures ne se posent qu’à l’heure en cours : plus loin, la carte le dit', async ({
  page,
}) => {
  const section = await openForecast(page, { relay: { ageMinutes: 20 } });
  await choose(section, 'Température');
  await expect(tags(section)).toHaveCount(2);

  const slider = section.getByRole('slider', { name: 'Échéance de la carte' });
  await slider.focus();
  await page.keyboard.press('ArrowRight');
  await expect(tags(section)).toHaveCount(0);
  await expect(aerodromeList(section)).toHaveCount(0);
  await expect(
    section.getByText(/Les mesures d’aérodromes ne se posent qu’à l’heure en cours/),
  ).toBeVisible();

  await page.keyboard.press('ArrowLeft');
  await expect(tags(section)).toHaveCount(2);
});

test('le relais pas encore publié ne casse rien et ne laisse aucune trace sur la carte', async ({
  page,
}) => {
  // Sans l'option `relay`, le fichier du relais repond 404 : l'etat avant la premiere publication.
  const section = await openForecast(page);
  await choose(section, 'Température');
  await choose(section, 'Vent');

  await expect(tags(section)).toHaveCount(0);
  await expect(aerodromeList(section)).toHaveCount(0);
  await expect(section.getByText(/ne se posent qu’à l’heure en cours/)).toHaveCount(0);
  await expect(section.getByText(/étiquettes à bord plein/)).toHaveCount(0);
  await expect(section.getByText(/Aucun bulletin d’aérodrome récent/)).toHaveCount(0);
  // Le vent, lui, s'affiche : la carte ne depend pas du relais.
  await expect(section.getByText(/^Vent de 20\skm\/h ou plus sur 11 cases/)).toBeVisible();
});

test('à 380 px, les six boutons passent à la ligne, mesurent 44 px et ne font pas déborder la page', async ({
  page,
}) => {
  test.skip(
    (page.viewportSize()?.width ?? 0) > 500,
    'Mise en page a 380 px : verifiee sur le profil mobile seulement',
  );
  const section = await openForecast(page, { relay: { ageMinutes: 20 } });
  const group = section.getByRole('group', { name: 'Grandeur affichée' });
  await group.scrollIntoViewIfNeeded();

  const boxes = await group.getByRole('button').evaluateAll((buttons) =>
    buttons.map((button) => {
      const box = button.getBoundingClientRect();
      return { name: button.textContent, width: box.width, height: box.height, right: box.right };
    }),
  );
  expect(boxes).toHaveLength(6);
  for (const box of boxes) {
    expect(box.height, `${box.name ?? ''} : hauteur`).toBeGreaterThanOrEqual(43.5);
    expect(box.width, `${box.name ?? ''} : largeur`).toBeGreaterThanOrEqual(43.5);
    expect(box.right, `${box.name ?? ''} : bord droit`).toBeLessThanOrEqual(380);
  }
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);

  // Une etiquette d'aerodrome reste dans la carte : elle ne deborde pas du cadre.
  await choose(section, 'Température');
  const frame = await section.getByLabel(/^Carte de prévision .* autour de /).boundingBox();
  const first = await tags(section).first().boundingBox();
  expect(frame).not.toBeNull();
  expect(first).not.toBeNull();
  if (frame !== null && first !== null) {
    expect(first.x + first.width).toBeLessThanOrEqual(frame.x + frame.width + 1);
  }
});

for (const theme of ['light', 'dark'] as const) {
  test(`axe : la carte de prévision avec vent, neige et mesures d’aérodromes, thème ${theme}`, async ({
    page,
  }) => {
    test.slow();
    await page.emulateMedia({ colorScheme: theme });
    const section = await openForecast(page, { relay: { ageMinutes: 20 } });
    await page.waitForLoadState('networkidle');
    for (const layer of ['Température', 'Vent', 'Rafales', 'Neige']) {
      await choose(section, layer);
      if (layer === 'Neige') {
        // La neige se lit chez AROME France : on attend qu'elle soit la, c'est ce que l'axe doit relire.
        await expect(section.getByText(/^Neige prévue sur /)).toBeVisible();
      }
      expect(await violations(page), `couche ${layer}`).toEqual([]);
    }
  });
}
