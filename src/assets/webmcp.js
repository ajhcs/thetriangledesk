// Browser tools over the same read-only JSON endpoints used by the directory.
const modelContext = document.modelContext || navigator.modelContext;

if (typeof modelContext?.registerTool === 'function') {
  const string = (description, maxLength = 120) => ({ type: 'string', description, minLength: 1, maxLength });
  const choice = (...values) => ({ type: 'string', enum: values });
  const pagination = (maximum) => ({
    page: { type: 'integer', minimum: 1, maximum },
    limit: { type: 'integer', minimum: 1, maximum: 50, default: 10 },
  });
  const county = choice('37063', '37135', '37183');
  const dataset = string('Dataset ID returned by triangle_commons_datasets.');
  const browse = pagination(5000);
  const directory = '/api/directory';
  const commons = '/api/data/v1';

  async function get(path, input, signal) {
    const query = new URLSearchParams();
    for (const [key, value] of Object.entries(input)) {
      for (const entry of [value].flat()) {
        if (typeof entry === 'string' || typeof entry === 'number') query.append(key, entry);
      }
    }
    const url = query.size ? path + '?' + query : path;
    const response = await fetch(url, {
      headers: { accept: 'application/json' }, credentials: 'omit', redirect: 'error', signal,
    });
    const json = response.headers.get('content-type')?.includes('application/json');
    if (json) return response.json();
    return { error: `The Triangle Desk returned HTTP ${response.status}.` };
  }

  const tools = [
    {
      name: 'triangle_search_works',
      title: 'Search Triangle research',
      description: 'Search published works, software, registered studies, labs, and datasets connected to the Research Triangle.',
      properties: {
        q: string('Search words or a quoted phrase.', 200),
        group: choice('publication', 'project', 'lab', 'study', 'dataset', 'regional-data'),
        institution: { type: 'array', maxItems: 4, items: string('Triangle Desk institution ID.') },
        county: { type: 'array', maxItems: 3, items: choice('durham', 'orange', 'wake') },
        year: string('Publication year or earlier.'),
        ...pagination(400),
      },
      path: directory + '/works',
    },
    {
      name: 'triangle_get_work',
      title: 'Read a Triangle research record',
      description: 'Read the full public record, including source links, for a work returned by Triangle search.',
      properties: { id: string('Exact catalog ID from a search result, for example a DOI ID beginning with doi:.', 400) },
      required: ['id'],
      async execute({ id }, { signal } = {}) {
        if (typeof id !== 'string' || !id.trim() || id === '.' || id === '..') {
          return { error: 'Provide an exact catalog ID from the search results.' };
        }
        return get(directory + '/works/' + encodeURIComponent(id), {}, signal);
      },
    },
    {
      name: 'triangle_list_institutions',
      title: 'List Triangle research institutions',
      description: 'Find institution IDs and links to their profiles in The Triangle Desk.',
      properties: {},
      path: directory + '/institutions',
    },
    {
      name: 'triangle_commons_datasets',
      title: 'Find Triangle Data Commons sources',
      description: 'List regional datasets, their IDs, source publishers and geographic coverage.',
      properties: { q: string('Words to match in the source catalog.'), ...browse },
      path: commons + '/datasets',
    },
    {
      name: 'triangle_commons_measures',
      title: 'List a dataset’s measures',
      description: 'Get the measure IDs, definitions, and units for a Triangle Data Commons dataset.',
      properties: { dataset, ...browse },
      required: ['dataset'],
      path: commons + '/measures',
    },
    {
      name: 'triangle_commons_observations',
      title: 'Read a regional health measure',
      description: 'Retrieve values for one dataset and one measure, with optional county and period filters.',
      properties: { dataset, measure: string('Measure ID returned by triangle_commons_measures.'), county,
        period: string('Reporting period from the source dataset.'), ...browse },
      required: ['dataset', 'measure'],
      path: commons + '/observations',
    },
    {
      name: 'triangle_commons_filings',
      title: 'Search Triangle hospital filings',
      description: 'Find source-linked hospital filings such as license renewals and public quality reports.',
      properties: { dataset, county, q: string('Facility name or other search words.'), ...browse },
      path: commons + '/filings',
    },
  ];

  for (const { name, title, description, properties, required = [], path, execute } of tools) {
    const registration = modelContext.registerTool({
      name, title, description,
      inputSchema: { type: 'object', properties, required, additionalProperties: false },
      annotations: { readOnlyHint: true, untrustedContentHint: true },
      execute: execute ?? ((input, { signal } = {}) => {
        const params = Object.fromEntries(Object.keys(properties).map(key => [key, input?.[key]]));
        if ('limit' in properties) params.limit ??= 10;
        return get(path, params, signal);
      }),
    });
    Promise.resolve(registration).catch(error => console.warn(`WebMCP could not register ${name}`, error));
  }
}
