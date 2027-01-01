import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { DESIGN_DIRECTIONS } from '../../domain/designDirections';
import { DIRECTION_TEXTS } from '../designDirections';
import { DirectionPicker } from './DirectionPicker';

describe('DirectionPicker', () => {
  it('propose chaque direction dans un groupe nomme « Style », celle en cours cochee', () => {
    render(<DirectionPicker value="gazette" onChange={vi.fn()} />);
    const group = screen.getByRole('group', { name: 'Style' });
    const radios = within(group).getAllByRole('radio');
    expect(radios).toHaveLength(DESIGN_DIRECTIONS.length);
    for (const direction of DESIGN_DIRECTIONS) {
      const radio = within(group).getByRole('radio', { name: DIRECTION_TEXTS[direction].name });
      expect((radio as HTMLInputElement).checked).toBe(direction === 'gazette');
      expect(radio).toHaveAttribute('value', direction);
    }
  });

  it('dit ce que chaque direction change, comme description du bouton radio', () => {
    render(<DirectionPicker value="carnet" onChange={vi.fn()} />);
    for (const direction of DESIGN_DIRECTIONS) {
      const radio = screen.getByRole('radio', { name: DIRECTION_TEXTS[direction].name });
      expect(radio).toHaveAccessibleDescription(DIRECTION_TEXTS[direction].description);
    }
  });

  it('appelle onChange avec la direction choisie, jamais avec celle qui l est deja', async () => {
    const onChange = vi.fn();
    const user = userEvent.setup();
    render(<DirectionPicker value="carnet" onChange={onChange} />);
    await user.click(screen.getByRole('radio', { name: 'Console' }));
    expect(onChange).toHaveBeenCalledExactlyOnceWith('console');
    await user.click(screen.getByRole('radio', { name: 'Carnet' }));
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it('se choisit aussi en cliquant sur la carte, et au clavier', async () => {
    const onChange = vi.fn();
    const user = userEvent.setup();
    render(<DirectionPicker value="carnet" onChange={onChange} />);
    await user.click(screen.getByText(DIRECTION_TEXTS.ciel.description));
    expect(onChange).toHaveBeenLastCalledWith('ciel');
    screen.getByRole('radio', { name: 'Carnet' }).focus();
    await user.keyboard('{ArrowDown}');
    expect(onChange).toHaveBeenLastCalledWith('console');
  });

  it('montre un apercu par direction, decoratif : il ne double pas le nom et ne se lit pas', () => {
    const { container } = render(<DirectionPicker value="carnet" onChange={vi.fn()} />);
    const previews = container.querySelectorAll('[data-preview-direction]');
    expect([...previews].map((preview) => preview.getAttribute('data-preview-direction'))).toEqual([
      ...DESIGN_DIRECTIONS,
    ]);
    for (const preview of previews) {
      expect(preview).toHaveAttribute('aria-hidden', 'true');
    }
  });

  it('dit que le style ne touche ni aux donnees ni a leur provenance', () => {
    render(<DirectionPicker value="carnet" onChange={vi.fn()} />);
    expect(
      screen.getByText(/Le style ne change ni les données ni leur provenance/),
    ).toBeInTheDocument();
  });
});
