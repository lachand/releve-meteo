import AxeBuilderBase from '@axe-core/playwright';
import type { Page } from '@playwright/test';

/*
 * axe, lance une fois les animations de l'ecran finies. Le fondu de 150 ms d'un onglet qui s'affiche
 * (`.panel` dans App.module.css) fait lire a axe des couleurs a mi-fondu : un texte discret passe sous
 * 4,5:1 a 90 % d'opacite. C'etait, sous WebKit en CI, un echec intermittent du controle de contraste du
 * feuillet « Maintenant » (marine.spec.ts) qui ne disait rien du contraste reel. Rien d'autre ne change :
 * memes regles, memes pages, memes couleurs finales. La cause est inferee, pas prouvee (consigne dans
 * BACKLOG.md, Ecarts constates).
 */

/** Delai maximal d'attente, en ms : un fondu dure 150 ms, un blocage ne doit jamais faire attendre plus. */
const SETTLE_TIMEOUT_MS = 2000;

async function settleAnimations(page: Page): Promise<void> {
  await page.evaluate(async (timeoutMs) => {
    // Une animation sans fin (le miroitement d'un squelette de chargement) ne finit jamais : on ne l'attend pas.
    const finite = document
      .getAnimations()
      .filter((animation) => animation.effect?.getComputedTiming().endTime !== Infinity);
    await Promise.race([
      Promise.all(finite.map((animation) => animation.finished.catch(() => undefined))),
      new Promise((resolve) => setTimeout(resolve, timeoutMs)),
    ]);
  }, SETTLE_TIMEOUT_MS);
}

export default class AxeBuilder extends AxeBuilderBase {
  private readonly watchedPage: Page;

  constructor(params: { page: Page; axeSource?: string }) {
    super(params);
    this.watchedPage = params.page;
  }

  override async analyze(): ReturnType<AxeBuilderBase['analyze']> {
    await settleAnimations(this.watchedPage);
    return super.analyze();
  }
}

/**
 * Les infractions axe (WCAG 2.0 et 2.1, A et AA) de la page telle qu'elle est, une ligne chacune : la regle, sa
 * gravite et les premiers elements touches. Une regle enfreinte fait echouer l'essai : elle se corrige, elle ne
 * se desactive pas.
 */
export async function axeViolations(page: Page): Promise<string[]> {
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
