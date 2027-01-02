# Unsaved changes

Leaving a page with text typed into a form and not saved asks first. It covers a link or tab inside the app, the back button, reloading and closing the tab.

- **In the app** (a link, a node tab or section, back): the app's own dialog, "Leave without saving?", with *Stay and keep editing* (the default, also Escape) and *Leave without saving*.
- **Reload or close**: the browser's own notice. A page may not draw over it.

## How it decides
One guard (`src/guard/`) covers every form, and a form needs nothing of its own.

- `UnsavedScope` wraps part of a page. The node page wraps each section.
- A field counts as edited when the person typed in it, it still holds what they typed, and that differs from what it held before. A form that empties itself after Apply, a field the page refills from the controller, and a field typed back to where it started all count as saved.
- The API client tells the guard after every write the controller accepted (`noteSaved`), and the fields in scope count as saved then.
- Filters and searches are not edits. Mark them `data-unguarded` (on the field or a wrapper) so leaving never asks about them. The services, processes, modules and logs filters are marked.

## Adding a new form
Put it inside a node section and it is covered. Anywhere else, wrap it in `<UnsavedScope>`. If a field is a filter, add `data-unguarded`.

## Router
The app uses a data router (`createBrowserRouter` with one splat route) because holding navigation back needs `useBlocker`. The routes themselves are unchanged.
