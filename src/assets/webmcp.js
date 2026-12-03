// Browser tools over the same read-only JSON endpoints used by external MCP clients.
import { toolDefinitions, toolPath } from './directory-tools.js';

const modelContext = document.modelContext || navigator.modelContext;
if (typeof modelContext?.registerTool === 'function') {
  for (const tool of toolDefinitions) {
    const registration = modelContext.registerTool({
      ...tool,
      async execute(input, { signal } = {}) {
        let url;
        try {
          url = toolPath(tool.name, input);
        } catch (error) {
          return { error: error.message };
        }
        const response = await fetch(url, {
          headers: { accept: 'application/json' }, credentials: 'omit', redirect: 'error', signal,
        });
        if (response.headers.get('content-type')?.includes('application/json')) return response.json();
        return { error: `The Triangle Desk returned HTTP ${response.status}.` };
      },
    });
    Promise.resolve(registration).catch(error => console.warn(`WebMCP could not register ${tool.name}`, error));
  }
}
