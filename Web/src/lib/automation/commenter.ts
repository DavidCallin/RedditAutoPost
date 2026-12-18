import type { Page } from 'puppeteer-core';

export interface CommentResult {
  ok: boolean;
  error: string;
}

/**
 * Poste un commentaire sous un post Reddit, avec le compte connecté dans le navigateur.
 * Passe par old.reddit.com : même session que www.reddit.com, et un formulaire simple et stable
 * (textarea + bouton), là où le nouveau Reddit cache son éditeur dans le shadow DOM.
 */
export async function posterCommentaire(page: Page, publishedUrl: string, texte: string): Promise<CommentResult> {
  const contenu = texte.trim();
  if (!contenu) return { ok: false, error: 'Commentaire vide' };

  const id = publishedUrl.match(/\/comments\/([a-z0-9]+)/i)?.[1];
  if (!id) return { ok: false, error: `URL du post non reconnue : ${publishedUrl}` };

  try {
    await page.goto(`https://old.reddit.com/comments/${id}/`, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await new Promise(r => setTimeout(r, 2000));

    // Page « are you over eighteen? » des subs NSFW
    const interstitiel = await page.$('form.pretty-form button[value="yes"], .interstitial button[value="yes"]');
    if (interstitiel) {
      await Promise.all([
        page.waitForNavigation({ waitUntil: 'domcontentloaded', timeout: 20000 }).catch(() => {}),
        interstitiel.click(),
      ]);
      await new Promise(r => setTimeout(r, 1500));
    }

    const selChamp = '.commentarea > form.usertext textarea[name="text"]';
    const champ = await page.waitForSelector(selChamp, { visible: true, timeout: 20000 }).catch(() => null);
    if (!champ) {
      const verrouille = await page.evaluate(() => (document.body?.innerText || '').toLowerCase().includes('locked'));
      return { ok: false, error: verrouille ? 'Commentaires verrouillés sur ce post' : 'Zone de commentaire introuvable (compte non connecté ?)' };
    }

    await champ.click();
    await champ.type(contenu, { delay: 12 });
    const saisi = await champ.evaluate(el => (el as HTMLTextAreaElement).value);
    if (saisi.trim() !== contenu) {
      await champ.evaluate((el, val) => {
        const ta = el as HTMLTextAreaElement;
        ta.value = val;
        ta.dispatchEvent(new Event('input', { bubbles: true }));
      }, contenu);
    }
    await new Promise(r => setTimeout(r, 800));

    const bouton = await page.$('.commentarea > form.usertext .usertext-buttons button[type="submit"]');
    if (!bouton) return { ok: false, error: 'Bouton d\'envoi du commentaire introuvable' };
    await bouton.click();

    // Succès : le texte apparaît dans la liste des commentaires. Échec : message d'erreur du formulaire.
    const extrait = contenu.split('\n')[0].slice(0, 40);
    const debut = Date.now();
    while (Date.now() - debut < 20000) {
      await new Promise(r => setTimeout(r, 1000));
      const etat = await page.evaluate((ext) => {
        const commentaires = Array.from(document.querySelectorAll('.commentarea .sitetable .comment .usertext-body'));
        if (commentaires.some(c => (c.textContent || '').includes(ext))) return { ok: true, error: '' };
        const erreurs = Array.from(document.querySelectorAll('.commentarea > form.usertext .error'))
          .filter(e => (e as HTMLElement).offsetParent !== null && (e.textContent || '').trim());
        return erreurs.length ? { ok: false, error: (erreurs[0].textContent || '').trim() } : null;
      }, extrait.replace(/[*_`~]/g, ''));
      if (etat) {
        if (!etat.ok && /doing that too much|trop souvent|ratelimit/i.test(etat.error)) {
          return { ok: false, error: `Limite Reddit : ${etat.error}` };
        }
        return etat;
      }
    }
    return { ok: false, error: 'Commentaire non confirmé après 20 s (vérifiez le post)' };
  } catch (err) {
    return { ok: false, error: String(err) };
  }
}
