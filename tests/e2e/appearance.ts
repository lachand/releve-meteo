import type { Page } from '@playwright/test';

/** Le theme et le style (la direction visuelle) tels que les reglages les enregistrent. */
export interface Appearance {
  readonly theme: 'auto' | 'light' | 'dark';
  readonly direction: string;
}

/**
 * Enregistre le theme et le style avant le premier chargement de la page, comme le ferait un usage anterieur
 * (memes cle et forme que l'application : src/data/cache/preferences.ts). Le script rejoue a CHAQUE navigation,
 * rechargement compris : a reserver aux essais qui ne changent pas ces reglages depuis l'ecran.
 */
export async function seedAppearance(page: Page, appearance: Appearance): Promise<void> {
  await page.addInitScript((chosen) => {
    localStorage.setItem(
      'meteo-fr:prefs',
      JSON.stringify({
        version: 1,
        favourites: [],
        units: { temperature: 'C', wind: 'kmh' },
        theme: chosen.theme,
        direction: chosen.direction,
        solar: { peakKwp: null },
        apiKeys: { meteofrance: null, meteofranceObservations: null, infoclimat: null },
        alerts: [],
      }),
    );
  }, appearance);
}
