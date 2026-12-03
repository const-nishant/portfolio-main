// Strings for the FILES editor that depend on the content layout.

// The path bar and status messages show the real file of a project.
export const projectFilePath = (slug) => `content/projects/${slug}.json`;

// The api pane shows the real request for a project's JSON.
export const apiRequest = (model, slug) => `curl -H 'Accept: application/json' ${model.profile.domain}/projects/${slug}`;
