// Small enhancements for the server-rendered search page. Everything works
// without this script; it only saves a click or two.

const sort = document.querySelector('form.sort');
if (sort) {
  sort.querySelector('.sort-apply')?.setAttribute('hidden', '');
  sort.elements.sort.addEventListener('change', () => sort.requestSubmit());
}

// Collapse the filter drawer on narrow screens so results come first.
const drawer = document.querySelector('.facet-drawer');
if (drawer && window.matchMedia('(max-width: 60rem)').matches) drawer.open = false;
