import { androidApp } from './androidApp';

/*
 * Remettre un fichier a l'utilisateur depuis l'application Android. Une WebView ne telecharge pas
 * un lien `download` (blob compris) et n'a pas de partage de fichier : rien ne se passe, sans la
 * moindre erreur. L'application expose donc `ReleveAndroid.shareFile`, qui range le fichier et ouvre
 * la feuille de partage d'Android (enregistrer dans Drive ou les fichiers, envoyer a une messagerie).
 * Hors de l'application, ou dans une version qui ne sait pas, ce module ne fait rien : l'appelant
 * garde son propre chemin (partage du navigateur, telechargement).
 */

/** L'application Android sait-elle remettre un fichier ? */
export function appCanShareFiles(): boolean {
  return typeof androidApp()?.shareFile === 'function';
}

/** Le contenu du fichier en base 64, sans l'en-tete `data:` : le pont ne porte que du texte. */
function toBase64(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const url = typeof reader.result === 'string' ? reader.result : '';
      resolve(url.slice(url.indexOf(',') + 1));
    };
    reader.onerror = () => reject(reader.error ?? new Error('Lecture du fichier impossible'));
    reader.readAsDataURL(file);
  });
}

/**
 * Remet le fichier a l'application, qui ouvre la feuille de partage d'Android. Vrai quand la feuille
 * s'ouvre (ce que l'utilisateur en fait, la page ne le sait pas), faux quand l'application ne sait
 * pas ou n'a pas pu preparer le fichier : jamais d'erreur, l'appelant passe a son chemin.
 */
export async function shareFileWithApp(file: File, title: string): Promise<boolean> {
  const bridge = androidApp();
  if (bridge === null || typeof bridge.shareFile !== 'function') {
    return false;
  }
  try {
    const content = await toBase64(file);
    // Appel en methode : une methode de pont Android sortie de son objet n'est plus appelable.
    return bridge.shareFile(file.name, file.type, content, title) === true;
  } catch {
    return false;
  }
}
