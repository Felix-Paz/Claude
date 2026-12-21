# How Quorum is put together

## The question

Will it rain here, when, and how much. Everything else comes second: temperature, feels like, wind, UV, the week, the season, the snow.

No single forecast answers that well everywhere. The German model is best at hourly temperature around Buenos Aires, a machine-learned one is best at tomorrow's high, and none of them stays best for long. So the app keeps a record of who was right, place by place, and combines them by that record.

## The parts

```
 public model archives ─┐
 open and keyed services ├─> collector (GitHub Actions, hourly) ─> small data files ─> app (GitHub Pages)
 airport reports ───────┘         │        ▲                                             ▲
                                  ▼        │                                             │
                            memory: skill, quotas, past forecasts          Open-Meteo, asked by the phone
```

- `src/engine` holds the maths. It is plain TypeScript with no dependencies, and the collector and the phone run the same code.
- `collector` asks, checks and learns. Its memory lives on the branch `quorum-data` as one commit that is replaced every hour, so the repository does not grow.
- `src/app` and `src/scene` are the app. If the collector stops, the phone still gets fresh models from Open-Meteo and applies the last weights it has.

## Sources

| Source | How it is read | Limit |
| --- | --- | --- |
| ECMWF 0.25° and 9 km, AIFS, GFS, AIGFS, HGEFS, ICON, AICON, GEM, UKMO, ARPEGE, GSM, GRAPES | Open-Meteo's public archive on S3 (collector) and its API (phone) | S3: none. API: 10,000 a day, 5,000 an hour, non-commercial |
| ECMWF, GEFS, GEPS, ICON and WeatherNext 2 ensembles | Open-Meteo ensemble API, every six hours | same |
| SMN WRF, 4 km, Argentina | the weather service's public S3 bucket, twice a day, 73 files a run | none |
| Yr | MET Norway | fair use, must name the program |
| Pirate Weather, Visual Crossing, WeatherAPI, Tomorrow.io, OpenWeather, Weatherbit | their APIs, only if a key is set | see README |
| Airport reports | aviationweather.gov | one request an hour |
| Six weeks and seven months ahead | ECMWF EC46 and SEAS5, from the same archive | none |
| Climate since 1981, and how much rain fell | ERA5, from the same archive, about five days late | none |

Left out: AccuWeather has no free plan. The SMN website's own API sits behind a login wall, and the public bucket is the front door. 7Timer repackages GFS and would only be a second vote for it.

Services report in different units, steps and clocks. `collector/feeds.ts` lays each one on the same hourly clock: °C, km/h, and mm that fell in the hour before the stamp. Six-hour totals are shared out. Six-hour chances are converted knowing that wet hours come in groups.

Model grids are matched to the ground the way Open-Meteo does it. The nearest land square is used if its height is within 100 m of the real one. Otherwise the best match among its neighbours is taken, and temperature is moved 0.65° per 100 m.

## The vote

**Remember.** For each source, variable and lead time, the skill book keeps decayed error sums at three depths: everywhere, this place, this place at this time of day. Results halve in weight every 45 days. A thin sample borrows from the level above:

    bias(place) = (sum of errors at place + 40 × bias(everywhere)) / (samples at place + 40)

There is a further correction by weather type (wet, stormy, windy, hot, cold).

**Correct.** The known bias is taken off each source first. What is left is its real error.

**Weigh.** Votes are the minimum-variance combination (Bates and Granger, 1969): `w ∝ C⁻¹·1`, where C holds each source's error variance and how errors move together. Two services that repackage the same model make the same mistakes, so between them they get about one vote. Correlations are shrunk toward 0.55, negative votes are not allowed, and 35% of the result is plain inverse-variance weighting, because fully optimal weights chase noise.

**Settle.** Values far outside a source's usual error are softened. The spread shown combines historic error and today's disagreement.

**Rain** has its own path.

1. Each source casts three ballots: any rain, at least a millimetre, and how much. For ensembles the share of members that rain is the ballot.
2. The weighted ballots go through a logistic model whose four coefficients are updated after every hour and day by a Kalman step, with a small offset per place. This is what makes 70% mean 70%.
3. Hours and days are tied together so the hourly chances add up to the daily one.
4. The chance of a millimetre or more, and of ten or more, comes from the same votes. In the backtest the ten-millimetre figure ran a little low: days given 25% reached it 36% of the time.
5. Amounts are combined as logarithms and shown as a range. If a few sources stand far above the rest, the app says so in a sentence and keeps the range useful.

**Nowcast.** The nearest airport's latest report pulls the next hours toward what is happening, fading over about half a day.

## Learning

Once a day the collector files what every source said for the next ten days at six airports: San Fernando, Aeroparque, Bariloche, Río Grande, Punta del Este and Santa Rosa. Each hour it marks the hours that have passed against the airport's report: temperature, wind, and whether it rained. How much it rained comes from ERA5 days later, and only for hours when the observer saw rain. Nothing is marked twice.

Tested by replaying 10 October to 16 December 2026 day by day, always scoring before learning:

| One day ahead | Quorum | Plain average | Best single source |
| --- | --- | --- | --- |
| Hourly temperature, mean error | 1.08° | 1.27° | 1.31° (ICON) |
| Tomorrow's high | 1.12° | 1.40° | 1.35° (AICON) |
| Wind | 4.2 km/h | 5.0 km/h | 5.4 km/h (ICON) |
| Chance of rain, hourly (Brier) | 0.064 | 0.083 | 0.097 (AICON) |
| Chance of rain, daily (Brier) | 0.160 | 0.168 | 0.23 (HGEFS) |

Where it is not better: whether a day is wet or dry, as a plain yes or no, comes out level with the average of all sources (75% against 77%). The gain on rain is in how sure to be, hour by hour. Past a week nobody knows much and Quorum matches the average. Ten weeks of spring at six airports is a short test, and a few settings were chosen with three of the six in view. The live scoreboard in the app replaces these numbers as it goes.

## Quotas

Each hour, every possible question (this service, at this place) gets a worth:

    worth = vote here × staleness × doubt about the forecast × place order

The best are asked first, inside a budget that makes each allowance last its day or month, with a 6% reserve that is never touched. In the last two days of a month, or last five hours of a day, calls that would expire unused go to twelve practice airports. Those answers are never shown. They are marked the next day like the rest, so spare calls become evidence about who to trust. A service that refuses is left alone for an hour, then four, then a day.

## Months ahead

The Ahead tab is about the selected place only, for the next three or six months. It draws temperature, days with rain and gusts on one shared line of time, and lights up the best 15 days in a row to be there. The window can be dragged to compare other dates.

**The best 15 days.** Every run of 15 days gets a score: 42% dry days, 33% afternoons near 23 to 29°, 13% little wind, 12% clear sky. The highest wins, and the app says what set it apart from the rest.

Nobody can name the weather on a day three months off. Each week shows what is normal there (ERA5, the last thirty years), moved by three things in proportion to what they have earned: the 10-day forecast where it reaches, ECMWF's six-week and seven-month models, and what past El Niño or La Niña years did at that place. The tilt fades with distance and the app says how strong it is.

## Snow at Catedral

This tab exists only while Villa Catedral is the selected place.

Three heights: 1030, 1600 and 2100 m. Temperature follows the reported freezing level. Wet-bulb temperature decides rain or snow, and colder snow is counted fluffier. A small snowpack model carries depth, thaw, refreezing and wind from hour to hour and names the surface: powder, heavy, wind-packed, groomed, wet, spring or icy. Wind at the ridge comes from the 850 and 700 hPa levels and drives the chance that the upper lifts close.

The season outlook starts from 45 reconstructed winters, leans on winters that followed a similar Pacific, and adds the seasonal model month by month as winter comes into range. The link with the Pacific is weak at Catedral, so the app calls it a lean and not a promise.

These are calculations. Nobody measures the snow for the app.

## Design

**Idea.** A travel poster that is alive. Each place has its own printed landscape in 3D, and the sky over it is the real one for that hour.

**Constant.** The giant numeral standing behind the land, the grainy ink, dark ground under the picture, one warm accent.

**Changes.** The sky, ink and light follow the hour and the weather. The land follows the place: stilt house, church, Obelisk and jacarandas, spires and chairlift, lighthouse, the Hand, windmill and caldén.

**Type.** Truculenta for numbers and headlines, Archivo for reading. Both come from Omnibus-Type in Buenos Aires.

**Colour.** Flat inks in three steps per surface, mixed in Lab so they stay clean, checked for contrast against every sky. Rain is always blue and gets paler as it gets heavier. Temperature keeps the same scale everywhere, so 30° looks the same in Río Grande and La Pampa.

**Motion.** Rain, cloud, flags, water and chairlift move because the weather does. Pulling the hours moves the sun. Reduced motion stops all of it.

**Language and units.** `src/engine/words.ts` is the one place that turns numbers and dates into text. Every sentence is written in English and Spanish side by side, so neither can fall behind. Celsius or Fahrenheit, millimetres or inches, four wind units and a 24 or 12 hour clock are chosen in Settings. The data files always stay metric.

**One answer.** The screens never say how many sources agree, what each one forecasts or how much it counts. That work stays in the engine, and the source names appear only in the credits, where the licences ask for them. A weather app already shows a lot, so anything that takes thought to read is a reason to cut it.

**Words.** Short and plain. A number and a time where possible, no exclamation marks, and it says when it does not know.
