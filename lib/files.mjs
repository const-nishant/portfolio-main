// Strings for the FILES editor that depend on the content layout.

// The api pane shows the real request for a project's JSON.
export const apiRequest = (model, slug) => `curl -H 'Accept: application/json' ${model.profile.domain}/projects/${slug}`;
