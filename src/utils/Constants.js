// Navigation items for the single-page layout: [{ label, id }]. Ids match the section ids.
export const NAV_ITEMS = [
  { label: 'About', id: 'about' },
  { label: 'Skills', id: 'skills' },
  { label: 'Work', id: 'work' },
  { label: 'Projects', id: 'projects' },
  { label: 'Contact', id: 'contact' },
];

// Every section id on the page, in order (the brand link targets "top").
export const SECTION_IDS = ['top', ...NAV_ITEMS.map((item) => item.id)];

// Legacy routes -> section ids
export const LEGACY_ROUTES = {
  '/home': 'top',
  '/about': 'about',
  '/languages': 'skills',
  '/workExperience': 'work',
  '/projects': 'projects',
  '/contact': 'contact',
};

// Old hash ids -> current section ids
export const HASH_ALIASES = { hero: 'top', experience: 'work' };
