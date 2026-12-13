import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { ChartValues } from './ChartValues';

function renderValues() {
  return render(
    <ChartValues label="Pression sur 72 heures">
      <table>
        <caption>Pression horaire</caption>
        <thead>
          <tr>
            <th scope="col">Heure</th>
            <th scope="col">Pression</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>lundi 14h</td>
            <td>1 010 hPa</td>
          </tr>
        </tbody>
      </table>
    </ChartValues>,
  );
}

describe('ChartValues', () => {
  it('garde les valeurs fermées, sans même rendre le tableau', () => {
    renderValues();
    const button = screen.getByRole('button', { name: /Voir les valeurs/ });
    expect(button).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    // Le panneau existe (aria-controls pointe quelque part) mais ne se voit ni ne se lit fermé.
    expect(document.getElementById(button.getAttribute('aria-controls') ?? '')).toBeInTheDocument();
    expect(screen.queryByRole('region')).not.toBeInTheDocument();
  });

  it('dit de quel graphique il s’agit, sans perdre le texte visible du bouton', () => {
    renderValues();
    // Le nom accessible contient le texte visible (étiquette dans le nom, WCAG 2.5.3).
    expect(
      screen.getByRole('button', {
        name: 'Voir les valeurs du graphique « Pression sur 72 heures »',
      }),
    ).toBeInTheDocument();
    expect(screen.getByText('Voir les valeurs', { exact: false })).toBeVisible();
  });

  it('ouvre le tableau dans une région nommée, puis le referme', async () => {
    const user = userEvent.setup();
    renderValues();
    await user.click(screen.getByRole('button', { name: /Voir les valeurs/ }));
    const region = screen.getByRole('region', {
      name: 'Valeurs du graphique « Pression sur 72 heures »',
    });
    expect(within(region).getByRole('table', { name: 'Pression horaire' })).toBeInTheDocument();
    expect(within(region).getByText('1 010 hPa')).toBeInTheDocument();
    // Atteignable au clavier : un panneau qui défile doit pouvoir recevoir le focus.
    expect(region).toHaveAttribute('tabindex', '0');
    const toggle = screen.getByRole('button', { name: /Masquer les valeurs/ });
    expect(toggle).toHaveAttribute('aria-expanded', 'true');

    await user.click(toggle);
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Voir les valeurs/ })).toHaveAttribute(
      'aria-expanded',
      'false',
    );
  });

  it('s’ouvre au clavier', async () => {
    const user = userEvent.setup();
    renderValues();
    await user.tab();
    expect(screen.getByRole('button', { name: /Voir les valeurs/ })).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(screen.getByRole('table')).toBeInTheDocument();
  });
});
