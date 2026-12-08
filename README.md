# BoogieBots Sketch Studio

A local, single-page portrait-to-vector workbench. One uploaded photo produces a regular portrait and six funny variants. The server sends one image-edit request per variant, all seven in parallel, so each SVG appears in the picker as soon as it finishes and one failure never discards the others. Failed variants get a **Retry** button. Each result is validated, sanitized, and turned into a standalone unfilled-stroke SVG so every option can be previewed, selected, and exported independently.

Why parallel: a single request for one portrait takes roughly 2–3 minutes, because the AI has to write the whole SVG. One request containing all seven portraits would take about seven times longer and exceeds the request timeout.

The prompt asks the model to identify the important subjects of each image from its composition (for example both people in a couple, or the few most prominent people in a group) and to leave out only incidental ones such as distant or blurred bystanders and passers-by. Every variant asks for a faithful vectorization of each included face (shape, proportions, eyes, brows, nose, mouth, ears); the six funny variants add their hats, glasses, moustache, mask, and similar details on top of that face and may shift the expression only subtly through the mouth and eyebrows, applied to every included person. Click a generated preview to open its full-size SVG viewer and save that variant.

## Run locally

1. Install Node.js 22.18 or newer.
2. In this folder, run `npm install`.
3. Open the included `.env` file and paste your key after `OPENAI_API_KEY=`. Restart `npm run dev` after saving it. The file is ignored by Git; never put the key in frontend code or commit `.env`.
4. Run `npm run dev`.
5. Open the local URL printed by Vite.

The browser only talks to the local API server. The server keeps the API key private and sends the uploaded image to OpenAI for generation. The original upload is held in memory for the request; generated jobs are held in memory for up to one hour.

While generating, the page shows how many of the seven versions are ready, the elapsed time, and a spinner on each card still being drawn. Until the first version finishes the bar is animated rather than showing an invented percentage. Each request times out after six minutes and is not automatically retried; use the card's Retry button instead. The one exception is an invalid SVG (for example solid shapes instead of pen strokes): the server retries that variant once automatically, since no usable drawing came back. For diagnostics, open the browser developer console for per-variant status updates; the terminal running `npm run dev` logs each request's start, completion time, request ID, errors, and a 30-second heartbeat listing the variants still being drawn. Logs include job IDs and request metadata, but not the uploaded image, generated SVG contents, or API key.

## Choose the AI models

The models are set in `.env` (see `.env.example` for all options). Each generation uses an image model that draws a reference picture, then an SVG author model that writes the vector paths. The SVG author is most of the cost, so switching it is the main cost/quality lever. Comment out the active `OPENAI_SVG_MODEL=` line, uncomment another, and restart `npm run dev`.

| `OPENAI_SVG_MODEL` | Approx. cost per set of 7 | Notes |
| --- | --- | --- |
| `gpt-6.2-sol` (default) | $0.54 | Good balance |
| `gpt-6.2-astra` | $1.40 | Best face fidelity, slowest |
| `gpt-6.1-terra` | $0.34 | Bolder lines, face less faithful |
| `gpt-6-luna` | $0.25 | Heavy lines, face often distorted |

`OPENAI_IMAGE_QUALITY` and `OPENAI_IMAGE_COMPLEXITY` (`low`, `medium`, `high`) only affect the reference picture and barely change the SVG. Costs are estimates from one test photo and OpenAI's published prices; the API terminal logs an `estimatedCostUsd` per variant, and invalid values stop the server at startup with a clear message.

## Change the AI prompts

Edit `server/prompts.ts`. It contains the shared subject-selection and output rules plus the per-variant style text. `shared/variants.ts` contains the IDs, names, and picker labels shared by the UI and server. The model may not reproduce the Classic face pixel-for-pixel; review the full-size previews before exporting.

## Development checks

- `npm test` checks that a generated portrait becomes a standalone, unfilled-stroke SVG and that raster images, empty drawings, and unsafe attributes are rejected.
- `npm run build` type-checks the full TypeScript app and creates the Vite production bundle.

## Current robot handoff

The page can export the selected standalone SVG. The live DexArm serial/G-code transport is not enabled yet; it needs the robot connection, safe workspace mapping, and pen calibration before it can send motion commands.
