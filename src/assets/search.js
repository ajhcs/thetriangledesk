// Small enhancements for the server-rendered search page. Everything works
// without this script; it only saves a click or two.

const form = document.getElementById('catalog-search');
if (form) {
  // Choosing a filter or sort order runs the search; the Apply button is the fallback.
  for (const select of document.querySelectorAll('select[form="catalog-search"]')) {
    select.addEventListener('change', () => form.requestSubmit());
  }
  document.querySelector('.filter-submit')?.setAttribute('hidden', '');
  // Leave empty filters out of the address.
  form.addEventListener('submit', () => {
    for (const field of form.elements) if (field.name && field.value === '') field.disabled = true;
  });
  window.addEventListener('pageshow', () => {
    for (const field of form.elements) field.disabled = false;
  });
}

// Collapse the filters on narrow screens so results come first.
const filters = document.querySelector('.filter-row');
if (filters && window.matchMedia('(max-width: 42rem)').matches) filters.open = false;
