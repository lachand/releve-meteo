import { Component, Suspense } from 'react';
import type { ReactNode } from 'react';
import { LAZY_FAILURE } from '../lazyFailure';

/*
 * Un panneau charge a la demande peut ne pas arriver : le reseau coupe entre le rendu et le telechargement de
 * son morceau de code. Sans garde, l'erreur remonte, React demonte toute l'application et la page devient
 * blanche (vu en bout en bout avec le feuillet « Rang et extremes », dont le morceau n'est demande qu'une
 * fois la realanalyse lue). Ici seul le panneau est remplace par une phrase ; le reste de la page continue.
 */
interface CatcherState {
  readonly failed: boolean;
}

interface CatcherProps {
  readonly failure: string;
  readonly children: ReactNode;
}

class FailureCatcher extends Component<CatcherProps, CatcherState> {
  override state: CatcherState = { failed: false };

  static getDerivedStateFromError(): CatcherState {
    return { failed: true };
  }

  override render(): ReactNode {
    return this.state.failed ? (
      <p className="note" role="status">
        {this.props.failure}
      </p>
    ) : (
      this.props.children
    );
  }
}

interface LazyBoundaryProps {
  /** Ce que l'on voit pendant le telechargement du morceau de code. */
  readonly fallback: ReactNode;
  /** La phrase qui remplace le panneau quand il n'arrive pas ; par defaut celle d'un feuillet. */
  readonly failure?: string;
  readonly children: ReactNode;
}

/** `Suspense` pour l'attente, et une phrase au lieu d'une page blanche quand le chargement echoue. */
export function LazyBoundary({ fallback, failure = LAZY_FAILURE, children }: LazyBoundaryProps) {
  return (
    <FailureCatcher failure={failure}>
      <Suspense fallback={fallback}>{children}</Suspense>
    </FailureCatcher>
  );
}
