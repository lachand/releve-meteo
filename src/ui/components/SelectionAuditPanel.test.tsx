import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { SELECTION_AUDIT, auditSelection } from '../../domain/selectionAudit';
import type { SelectionAudit } from '../../domain/selectionAudit';
import type { CalibrationRecord } from '../../domain/calibration';
import type { JournalEntry } from '../../domain/journal';
import { SelectionAuditPanel } from './SelectionAuditPanel';

function journal(date: string, arome: number, icon: number): JournalEntry {
  return {
    date,
    stationName: 'Lyon / Bron',
    hours: 24,
    observedMin: 10,
    observedMax: 20,
    models: [
      { model: 'arome', mae: arome, bias: 0 },
      { model: 'icon_d2', mae: icon, bias: 0 },
    ].sort((a, b) => a.mae - b.mae) as JournalEntry['models'],
  };
}

function record(date: string, model: CalibrationRecord['model']): CalibrationRecord {
  return { date, level: 'high', error: 1, model, issuedAt: 1 };
}

function auditOf(count: number, retained: CalibrationRecord['model'] = 'arome'): SelectionAudit {
  const dates = Array.from(
    { length: count },
    (_, i) => `2026-09-${String(10 + i).padStart(2, '0')}`,
  );
  const result = auditSelection(
    dates.map((date) => journal(date, 0.9, 1.4)),
    dates.map((date) => record(date, retained)),
  );
  if (result === null) {
    throw new Error('audit attendu');
  }
  return result;
}

describe('SelectionAuditPanel', () => {
  it('annonce la lecture, puis dit ce qui manque quand aucun jour n’est commun', () => {
    const { rerender } = render(<SelectionAuditPanel audit={null} loading />);
    expect(screen.getByText('Lecture de l’audit…')).toBeInTheDocument();
    rerender(<SelectionAuditPanel audit={null} loading={false} />);
    expect(
      screen.getByText(/L’audit commence quand un jour est à la fois au journal/),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/n’affirme pas la justesse de son choix avant de l’avoir vérifiée/),
    ).toBeInTheDocument();
  });

  it('ne juge pas le choix avant assez de jours, mais dit déjà ce qui est compté', () => {
    render(<SelectionAuditPanel audit={auditOf(3)} loading={false} />);
    expect(
      screen.getByText(/Sur 3 jours comparés, le modèle retenu a été le plus proche/),
    ).toBeInTheDocument();
    expect(screen.getByText(/Pas encore assez de jours pour juger le choix/)).toBeInTheDocument();
    expect(screen.queryByRole('list', { name: /suivi seul/ })).not.toBeInTheDocument();
  });

  it('donne, une fois assez de jours, ce qu’aurait donné chaque modèle suivi seul', () => {
    render(<SelectionAuditPanel audit={auditOf(SELECTION_AUDIT.minDays)} loading={false} />);
    const list = screen.getByRole('list', { name: 'Ce qu’aurait donné chaque modèle suivi seul' });
    const lines = within(list)
      .getAllByRole('listitem')
      .map((item) => item.textContent?.replace(/\u00a0/g, ' '));
    expect(lines).toEqual([
      'AROME seul : 0,9 °C, le choix automatique a fait aussi bien (écart sous 0,1 °C).',
      'ICON-D2 seul : 1,4 °C, le choix automatique a fait mieux de 0,5 °C.',
    ]);
  });

  it('liste les jours, qui était retenu, qui était le plus proche, et l’écart', () => {
    const audit = auditSelection(
      [journal('2026-09-28', 0.9, 1.4), journal('2026-09-27', 1.8, 0.7)],
      [record('2026-09-28', 'arome'), record('2026-09-27', 'arome')],
    );
    render(<SelectionAuditPanel audit={audit} loading={false} />);
    const table = screen.getByRole('table');
    const rows = within(table).getAllByRole('row');
    expect(
      within(rows[1] as HTMLElement)
        .getAllByRole('cell')
        .map((cell) => cell.textContent),
    ).toEqual(['AROME', 'AROME', 'le plus proche']);
    expect(
      within(rows[2] as HTMLElement)
        .getAllByRole('cell')
        .map((cell) => cell.textContent?.replace(/\u00a0/g, ' ')),
    ).toEqual(['AROME', 'ICON-D2', '1,1 °C']);
    expect(within(rows[1] as HTMLElement).getByRole('rowheader')).toHaveTextContent(
      'lundi 28 septembre 2026',
    );
  });

  it('dit « non noté » et compte à part un jour où le modèle retenu n’avait pas de mesure', () => {
    const audit = auditSelection(
      [journal('2026-09-28', 0.9, 1.4), journal('2026-09-27', 1.8, 0.7)],
      [record('2026-09-28', 'arome'), record('2026-09-27', 'ecmwf')],
    );
    render(<SelectionAuditPanel audit={audit} loading={false} />);
    expect(screen.getByText('non noté ce jour-là')).toBeInTheDocument();
    expect(
      screen.getByText(/1 jour n’est pas comparé : le modèle retenu n’était pas noté/),
    ).toBeInTheDocument();
    expect(screen.getByText(/Température seulement, comme le journal/)).toBeInTheDocument();
  });

  it('décrit la nature de ce qui est comparé : prévu la veille, mesuré par la station', () => {
    render(<SelectionAuditPanel audit={auditOf(2)} loading={false} />);
    expect(screen.getByText(/annoncées la veille \(prévu\)/)).toBeInTheDocument();
    expect(screen.getByText(/mesure de la station \(mesuré\)/)).toBeInTheDocument();
  });
});
