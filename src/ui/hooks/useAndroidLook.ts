import { useEffect } from 'react';
import type { DesignDirection } from '../../domain/designDirections';
import type { Preferences } from '../../domain/types';
import { androidApp } from '../../pwa/androidApp';

/*
 * Les widgets d'Android sont dessines en Kotlin, hors de la page : ils ne lisent pas le CSS. Pour qu'ils
 * prennent le style choisi dans les reglages (carnet, console, gazette, ciel, lisible) et le theme clair ou
 * sombre, la page les dit a l'application a l'ouverture et a chaque changement. Le theme est dit tel qu'il est
 * regle (« auto » compris) : resolu ici, il resterait celui du moment ou la page s'est ouverte, alors que le
 * telephone passe en mode sombre le soir, page fermee. Dans un navigateur, ou dans une version de
 * l'application qui ne sait pas le recevoir, rien ne se passe.
 */

/** Dit a l'application Android le style visuel et le theme, pour ses widgets. */
export function useAndroidLook(theme: Preferences['theme'], direction: DesignDirection): void {
  useEffect(() => {
    androidApp()?.setLook?.(direction, theme);
  }, [theme, direction]);
}
