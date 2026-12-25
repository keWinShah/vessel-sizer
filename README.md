# Vessel sizing datasheet
Static site, no build step. Open `index.html` in a browser, or host the folder anywhere.

- `engine.js` sizing, nozzles, vortex check, thickness, insulation, notes (pure functions)
- `fluids.js` liquid property fits; `scene.js` vessel sketch; `pdf.js` A4 datasheet; `app.js` page
- Tests: `node --test tests/*.test.js`

Preliminary basic-engineering tool. Confirm allowable stress, relief sizing, external pressure and final thickness by detailed design.
