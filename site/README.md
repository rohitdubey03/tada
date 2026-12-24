# Public visa pages

`node site/build.mjs` reads the career boards in `extension/src/core/seed_boards.js` and the UK and Netherlands sponsor registers, then writes static pages to `site/dist`. No user data is involved.

To publish for free: put this folder in a **public** GitHub repository, set Settings > Pages > Source to **GitHub Actions**, and run the "visa pages" workflow once. It then rebuilds a few times a day. If a register or most boards can't be read, the build stops and the last good pages stay up.

Pay limits live in `extension/src/core/visa.js`. Update them, and the `CHECKED` date, every January and April.
