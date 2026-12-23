# offline-save-proof

A one-page vanilla JavaScript reader for a fictional field note. Save the story and its illustration, open the same URL offline, and use the slider to resize the text. All content is synthetic. The demo has no backend, keys, or build step.

[**Live demo**](https://andrewyu.co/09-offline-save-proof/) · [Page](public/index.html) · [Reader](public/reader.js) · [Service worker](public/sw.js) · [Tests](test/worker.test.js)

## Run locally

From the repository root, use Node.js 18.7+ for the tests and Python 3.7+ to serve the static files.

```sh
node --test
python3 -m http.server 8000 --bind 127.0.0.1 --directory public
```

1. In a fresh browser profile, open [the reader](http://127.0.0.1:8000/). Choose **Save offline** and wait for **Saved**.
2. Close the tab and stop the server with Ctrl+C. In a new tab, open DevTools, disable the HTTP cache and set the Network panel to **Offline**.
3. Navigate to the same URL in that tab. Check that the lake illustration appears and that moving the slider changes the story’s text size.

## Force a missing image

Serve a copy without the JPEG on a separate port to avoid reusing the first save.

```sh
fixture=$(mktemp -d)
cp public/index.html public/style.css public/reader.js public/sw.js "$fixture/"
python3 -m http.server 8001 --bind 127.0.0.1 --directory "$fixture"
```

In a fresh profile with networking enabled, open [the incomplete copy](http://127.0.0.1:8001/) and choose **Save offline**. The server should log a 404 for `alder-lake.jpg`. The button should change to **Try again** and never show **Saved**, even after reopening.

## What “Saved” means

The service worker fetches the HTML, CSS, reader script, and JPEG in one `Cache.addAll()` batch, bypassing the HTTP cache. It reads all four entries back from versioned Cache Storage and checks for a direct 200 response, the expected content type, and a nonempty body. The page shows **Saved** only after the worker confirms every check. It repeats the check when the page opens.

The worker serves those files from its own cache first. Both the directory URL and `index.html` use the same document. Relative paths and a cache name scoped to the project keep other Pages projects separate. Bump the cache version in `public/sw.js` when changing the files. Activation removes older versions for this scope.

**Limitation** · The browser can evict saved data under storage pressure. A successful check only describes the cache at that moment.

## Verification

`node --test` checks the files on disk and runs the worker against simulated Cache Storage. Separate checks ran locally and on GitHub Pages in headless Chrome 159.0.8154.113 on macOS, with a fresh profile for each case.

- **Offline reopen passed.** After saving, we closed the tab and opened the same URL in a new offline tab with the HTTP cache disabled. Chrome served all four files from Cache Storage. The image rendered and the right arrow changed the text size from 20 to 21 px. We stopped the server for the local check. On the live demo, an uncached control request failed as expected.
- **Missing image passed.** The local server returned 404 for the JPEG during save, after the image had already displayed. On the live demo, Chrome simulated that 404 only for the service worker’s image request. Both times the cache stayed empty and the button went from **Saving…** to **Try again**. A DOM observer saw no **Saved** state during the attempt or on reopen.

These checks covered new tabs in the same browser session. They did not cover browser restarts, other browsers, or physical mobile devices.

## GitHub Pages

The [workflow](.github/workflows/pages.yml) runs `node --test` on pushes to `main` or manual dispatch, then deploys only `public/` if the tests pass. To deploy a fork, select **Settings → Pages → Build and deployment → Source → GitHub Actions**.
