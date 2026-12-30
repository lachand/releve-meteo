import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

/**
 * Ouvre « Voir les valeurs » d'un graphique : son tableau n'est rendu qu'ouvert. Sans nom, il
 * y a un seul graphique dans le rendu ; avec plusieurs, donner un bout du nom du graphique.
 */
export async function openValues(chart?: RegExp | string): Promise<void> {
  const name =
    chart === undefined
      ? /Voir les valeurs/
      : typeof chart === 'string'
        ? new RegExp(`Voir les valeurs du graphique « .*${chart}`)
        : chart;
  await userEvent.click(screen.getByRole('button', { name }));
}
