export interface SelectorStrategy {
  name: string;
  type: 'css' | 'pierce' | 'aria' | 'text' | 'xpath';
  selector: string;
  priority: number;
  enabled: boolean;
}

export interface ElementDefinition {
  id: string;
  label: string;
  description: string;
  strategies: SelectorStrategy[];
}

export const ELEMENT_DEFINITIONS: ElementDefinition[] = [
  {
    id: 'title-field',
    label: 'Champ Titre',
    description: 'Zone de saisie du titre de la publication Reddit',
    strategies: [
      { name: 'name-attr', type: 'pierce', selector: 'textarea[name="title"]', priority: 1, enabled: true },
      { name: 'aria-label', type: 'pierce', selector: 'textarea[aria-label*="title" i]', priority: 2, enabled: true },
      { name: 'placeholder-en', type: 'pierce', selector: 'textarea[placeholder*="Title" i]', priority: 3, enabled: true },
      { name: 'placeholder-fr', type: 'pierce', selector: 'textarea[placeholder*="Titre" i]', priority: 4, enabled: true },
      { name: 'role-textbox', type: 'pierce', selector: '[role="textbox"][aria-label*="title" i]', priority: 5, enabled: true },
    ],
  },
  {
    id: 'content-field',
    label: 'Champ Contenu',
    description: 'Éditeur de contenu de la publication (texte)',
    strategies: [
      { name: 'contenteditable', type: 'pierce', selector: 'div[contenteditable="true"]', priority: 1, enabled: true },
      { name: 'role-textbox', type: 'pierce', selector: '[role="textbox"][contenteditable]', priority: 2, enabled: true },
      { name: 'aria-label-body', type: 'pierce', selector: '[aria-label*="body" i][contenteditable]', priority: 3, enabled: true },
      { name: 'aria-label-text', type: 'pierce', selector: '[aria-label*="text" i][contenteditable]', priority: 4, enabled: true },
      { name: 'prosemirror', type: 'pierce', selector: '.ProseMirror[contenteditable]', priority: 5, enabled: true },
    ],
  },
  {
    id: 'url-field',
    label: 'Champ URL',
    description: 'Zone de saisie de l\'URL pour les publications de type lien',
    strategies: [
      { name: 'name-link-textarea', type: 'pierce', selector: 'textarea[name="link"]', priority: 1, enabled: true },
      { name: 'name-link-input', type: 'pierce', selector: 'input[name="link"]', priority: 2, enabled: true },
      { name: 'placeholder-link-en', type: 'pierce', selector: 'textarea[placeholder*="Link" i]', priority: 3, enabled: true },
      { name: 'placeholder-link-input-en', type: 'pierce', selector: 'input[placeholder*="Link" i]', priority: 4, enabled: true },
      { name: 'placeholder-lien-fr', type: 'pierce', selector: 'textarea[placeholder*="Lien" i]', priority: 5, enabled: true },
      { name: 'placeholder-lien-input-fr', type: 'pierce', selector: 'input[placeholder*="Lien" i]', priority: 6, enabled: true },
      { name: 'type-url', type: 'pierce', selector: 'input[type="url"]', priority: 7, enabled: true },
    ],
  },
  {
    id: 'submit-button',
    label: 'Bouton Publier',
    description: 'Bouton de soumission du formulaire de publication',
    strategies: [
      { name: 'text-publier', type: 'text', selector: 'publier', priority: 1, enabled: true },
      { name: 'text-post', type: 'text', selector: 'post', priority: 2, enabled: true },
      { name: 'text-poster', type: 'text', selector: 'poster', priority: 3, enabled: true },
      { name: 'text-submit', type: 'text', selector: 'submit', priority: 4, enabled: true },
      { name: 'type-submit', type: 'pierce', selector: 'button[type="submit"]', priority: 5, enabled: true },
    ],
  },
  {
    id: 'flair-selector',
    label: 'Sélecteur de Flair',
    description: 'Menu ou bouton de sélection du flair',
    strategies: [
      { name: 'aria-flair', type: 'pierce', selector: 'button[aria-label*="flair" i]', priority: 1, enabled: true },
      { name: 'text-flair', type: 'text', selector: 'flair', priority: 2, enabled: true },
      { name: 'text-add-flair', type: 'text', selector: 'add flair', priority: 3, enabled: true },
    ],
  },
];

export function getElement(id: string): ElementDefinition | undefined {
  return ELEMENT_DEFINITIONS.find((e) => e.id === id);
}

export function getActiveStrategies(id: string): SelectorStrategy[] {
  const element = getElement(id);
  if (!element) return [];
  return element.strategies
    .filter((s) => s.enabled)
    .sort((a, b) => a.priority - b.priority);
}
