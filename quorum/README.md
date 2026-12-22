# Quorum

A weather app for one person. It asks many forecasts the same question, remembers who has been right at each place, and lets the good ones count for more.

Eight places are built in: Benavídez, San Isidro, Buenos Aires, Villa Catedral, Río Grande, Punta del Este, La Pampa and El Chajá. Any other town can be added in the app.

English or Spanish, metric or imperial, and a 24 or 12 hour clock are in Settings, the button at the top right.

## Put it online

It runs on GitHub alone and costs nothing.

1. Merge the pull request.
2. In the repository, open Settings, then Pages, and set Source to **GitHub Actions**.
3. Open Actions, choose **Quorum**, and press **Run workflow**. It takes about four minutes.
4. Open `https://<owner>.github.io/<repository>/` on the phone and choose Add to Home Screen.

From then on it refreshes itself about every hour. GitHub starts free scheduled runs late, or drops them, when it is busy, so the workflow offers one every ten minutes and skips it if the last update is under 50 minutes old. Those skipped runs in the Actions list are normal.

## Add more sources (optional)

It works from day one without any key. Each key below adds one more voice. All six are free without a card. Create the account, copy the key, and add it under Settings, Secrets and variables, Actions, **New repository secret**, with exactly this name:

| Secret name | Where to get it | Free allowance |
| --- | --- | --- |
| `PIRATE_WEATHER_KEY` | pirateweather.net | 10,000 a month |
| `VISUAL_CROSSING_KEY` | visualcrossing.com | 1,000 a day |
| `WEATHERAPI_KEY` | weatherapi.com | 100,000 a month |
| `TOMORROW_KEY` | tomorrow.io | 500 a day, 25 an hour |
| `OPENWEATHER_KEY` | openweathermap.org | 1,000,000 a month |
| `WEATHERBIT_KEY` | weatherbit.io | 50 a day |

A new source starts with a small vote and earns more, usually within two or three weeks.

This repository is public, so the hourly data files are too, including the numbers those services return. That is fine for the open sources. For the six above, read their terms first, or make the repository private. That is no longer free: GitHub Pages then needs a paid plan, and this schedule uses more run minutes than private repositories get for free.

## Work on it

```bash
npm install
```

```bash
npx tsx collector/collect.ts .cache/state public/data
```

```bash
npm run dev
```

The second command fetches real weather for the app to show. `npm test` runs the checks. What the app already knows about each source comes from replaying 2.6 years of past forecasts, see Learning in `docs/PLAN.md`.

To add a built-in place, put it in `src/engine/places.ts`, then add its normals with `npm run climate` and its cell in `collector/icon-cells.json`. `npm test` says if either is missing.

`docs/PLAN.md` explains the maths, the sources, the quotas and the design.

## Credits

Model data by [Open-Meteo.com](https://open-meteo.com/), CC BY 4.0. SMN WRF by Servicio Meteorológico Nacional, CC BY 2.5 AR. Yr by MET Norway, CC BY 4.0. Airport reports from NOAA and MET Norway (CC BY 4.0). Lightning from NOAA's GOES-19. ERA5 from the Copernicus Climate Change Service. Truculenta and Archivo by Omnibus-Type, SIL Open Font License.

For warnings that matter, check the national weather service.
