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
                            memory: skill, quotas, past forecasts    Open-Meteo, airports and lightning, asked by the phone
```

- `src/engine` holds the maths. It is plain TypeScript with no dependencies, and the collector and the phone run the same code.
- `collector` asks, checks and learns. Its memory lives on the branch `quorum-data` as one commit that is replaced on every update, so the repository does not grow. GitHub drops many scheduled runs (one of the first ten arrived), so a run is offered every ten minutes and a small first job lets through about one an hour. Each update also fetches the airport reports it missed.
- `src/app` and `src/scene` are the app. If the collector stops, the phone still gets fresh models from Open-Meteo and applies the last weights it has.

## Sources

| Source | How it is read | Limit |
| --- | --- | --- |
| ECMWF 0.25° and 9 km, AIFS, GFS, AIGFS, HGEFS, ICON, AICON, GEM, UKMO, ARPEGE, GSM, GRAPES | Open-Meteo's public archive on S3 (collector) and its API (phone) | S3: none. API: 10,000 a day, 5,000 an hour, non-commercial |
| Eight ensembles: ECMWF, AIFS, GEFS, AIGEFS, GEPS, ICON, Met Office and WeatherNext 2 | Open-Meteo ensemble API, every six hours | same |
| SMN WRF, 4 km, Argentina | the weather service's public S3 bucket, twice a day, 73 files a run | none |
| Yr | MET Norway | fair use, must name the program |
| Pirate Weather, Visual Crossing, WeatherAPI, Tomorrow.io, OpenWeather, Weatherbit | their APIs, only if a key is set | see README |
| Airport reports | aviationweather.gov (collector), MET Norway's copy (phone) | one request an hour; at most one per ten minutes while the app is open |
| Lightning | GOES-19 GLM, NOAA's public S3 bucket, read by the phone | none |
| Six weeks and seven months ahead | ECMWF EC46 and SEAS5, from the same archive | none |
| Climate since 1981, and how much rain fell | ERA5, from the same archive, about five days late | none |

Left out: Google's finished forecast. Section 22.2 of the [Maps service terms](https://cloud.google.com/maps-platform/terms/maps-service-terms) forbids using its Weather API "in a weather app or weather model whose primary purpose is to provide weather information". Google's own weather model, WeatherNext 2, is in, through Open-Meteo. AccuWeather has no free plan. The SMN website's own API sits behind a login wall, and the public bucket is the front door. 7Timer repackages GFS and would only be a second vote for it. Korea's GDPS, Australia's ACCESS and NOAA's GraphCast are free too, but their feeds in the archive had stopped updating when they were checked in December 2026.

Sources sometimes send nonsense. In spring 2024 the Chinese model said −60° around Buenos Aires for eighteen days, and a few report rain slightly below zero. `src/engine/sane.ts` drops a temperature more than 18° from the middle of the others and reads negative rain as none, before anything is combined or marked.

Services report in different units, steps and clocks. `collector/feeds.ts` lays each one on the same hourly clock: °C, km/h, and mm that fell in the hour before the stamp. Six-hour totals are shared out. Six-hour chances are converted knowing that wet hours come in groups.

Model grids are matched to the ground the way Open-Meteo does it. The nearest land square is used if its height is within 100 m of the real one. Otherwise the best match among its neighbours is taken, and temperature is moved 0.65° per 100 m.

## The vote

**Remember.** For each source, variable and lead time, the skill book keeps decayed error sums at three depths: everywhere, this place, this place at this time of day. Results halve in weight every 25 days for temperature and wind, and every 90 for rain. A thin sample borrows from the level above:

    bias(place) = (sum of errors at place + k × bias(everywhere)) / (samples at place + k)

k is 12 for temperature and wind, 80 for rain. A wet day is rare, so one place needs a long record before it says anything about who is good at rain there.

There is a further correction by weather type (wet, stormy, windy, hot, cold).

**Correct.** The known bias is taken off each source first. What is left is its real error.

**Weigh.** Votes are the minimum-variance combination (Bates and Granger, 1969): `w ∝ C⁻¹·1`, where C holds each source's error variance and how errors move together. Two services that repackage the same model make the same mistakes, so between them they get about one vote. Correlations are shrunk toward 0.55, negative votes are not allowed, and part of the result is plain inverse-variance weighting, because fully optimal weights chase noise: 20% for temperature and wind, 55% for rain.

**Settle.** Values far outside a source's usual error are softened. The spread shown combines historic error and today's disagreement.

**Rain** has its own path.

1. Each source casts three ballots: any rain, at least a millimetre, and how much. For ensembles the share of members that rain is the ballot.
2. The weighted ballots go through a logistic model whose four coefficients are updated after every hour and day by a Kalman step, with a small offset per place. This is what makes 70% mean 70%.
3. Hours and days are tied together so the hourly chances add up to the daily one.
4. The chance of a millimetre or more, and of ten or more, comes from the same votes. Those votes are timid at both ends, so a fixed curve sharpens them for the first days and fades out by day six (ten millimetres) or eight (one millimetre).
5. Amounts are combined as logarithms and shown as a range. If a few sources stand far above the rest, the app says so in a sentence and keeps the range useful.

**Nowcast.** The nearest airport's latest report pulls the next hours toward what is happening. The pull fades over about half a day, and with distance: half of it is left 9 km from the airport for temperature and wind, and El Chajá, 68 km away, gets an eighth. Both curves were fitted on 88 days of reports (19 September to 16 December 2026). Before, the pull was the same at any distance and let go of temperature too soon:

| Mean error, 1 to 8 hours ahead | No report used | Before | Now |
| --- | --- | --- | --- |
| Temperature, at the airport (six airports) | 1.11° | 0.99° | 0.97° |
| Temperature, 6 to 23 km away (six pairs around Buenos Aires) | 0.97° | 0.95° | 0.91° |
| Wind, at the airport | 4.86 km/h | 4.37 | 4.31 |
| Wind, 6 to 23 km away | 4.90 km/h | 4.58 | 4.56 |
| Rain, 0 to 3 hours, 6 to 23 km away (Brier) | 0.063 | 0.057 | 0.056 |

The curves have one or two numbers each and were fitted on those same days, so expect a little less. With each block of eight days held out in turn, a freely fitted curve still cut the error an hour ahead at the airport from 0.71° to 0.67°, and was better in all eleven blocks. Adding the reports of the neighbouring airports was tried and did not help.

**Thunder.** A forecast hour storms with probability `p × share`, where p is its chance of rain and `share = 0.02 + 0.45 × (1 − exp(−CAPE / 150))`. CAPE is the energy the models see for storms, in J/kg. The rule before it asked for 500 J/kg at least. At these airports nearly half of the rainy hours already thunder at 150 to 300, and the old rule would have announced storms on 1 of 61 stormy days. A day's chance is `1 − √Π(1 − hour)`, because neighbouring hours repeat each other. Rain goes by the name of storms when thunder is at least 45% as likely as rain: over 88 days that happened 55 times, 60% of them thundered, and 89% of the thundery days that were called wet were caught.

**Lightning.** The GOES-19 satellite photographs lightning day and night and files it every 20 seconds. The phone reads eight of the last sixty files, 43 KB in all, every ten minutes while the app is open (`src/data/lightning.ts`). Flashes are moved along with 0.75 times the mean wind at 700 and 500 hPa, and blurred more the further ahead they are carried. Their count corrects thunder for four hours and rain for two (`src/engine/storms.ts`). Next to an airport the rain part stands back, since the airport knows better.

| Error (Brier), six airports | Before | New thunder rule | With lightning |
| --- | --- | --- | --- |
| Thunder, this hour | 0.0161 | 0.0141 | 0.0101 |
| Thunder, next hour | 0.0161 | 0.0141 | 0.0111 |
| Thunder, in two hours | 0.0161 | 0.0142 | 0.0128 |
| Rain, this hour, no airport near | 0.0717 | same | 0.0697 |
| Rain, next hour, no airport near | 0.0718 | same | 0.0706 |

Fitted on 19 September to 16 December 2026 and then tried on January and February 2026, which it had not seen: thunder this hour went from 0.0179 to 0.0120, the next hour from 0.0174 to 0.0136, and rain this hour from 0.0293 to 0.0259.

**This minute.** The phone also reads the nearest airport's report by itself, from MET Norway's copy, whenever the shared data has none from the last 35 minutes. And when it is cloudy or rain is about, the last box on the front page asks "Look outside: is it raining?", with a yes/no switch. It does not ask when the phone knows it is in another saved place, because nobody can look out of that window. Yes means it is raining at the moment of the tap. Nothing is assumed about when it started. The answer counts like an airport at zero distance for four hours, beats any airport that has not reported for an hour since, and never leaves the phone. It corrects the forecast, but it does not teach the skill book: people answer when something looks off, and learning from only those moments would bend the record.

Tried and left out:

- Infrared cloud pictures from the same satellite, 88 days of them. Cloud tops add almost nothing about rain once the airport and the lightning are known, and tracking storms from the pictures was hardly better than using the forecast wind (0.0158 against 0.0162).
- A track record for the Argentine model, from 88 past runs in its archive. One day ahead, temperature improved by 0.6% and wind by 1.3%, but the chance of ten millimetres or more got 2.2% worse, and rain itself did not move. It goes on earning its weight live.

## Learning

Once a day the collector files what every source said for the next ten days at six airports: San Fernando, Aeroparque, Bariloche, Río Grande, Punta del Este and Santa Rosa. Each hour it marks the hours that have passed against the airport's report: temperature, wind, and whether it rained. How much it rained comes from ERA5 days later, and only for hours when the observer saw rain. Nothing is marked twice.

### Years of practice before the first day

The app does not start from zero. Open-Meteo keeps what twelve of the models said one to seven days ahead since early 2024. `collector/fetch-previous.ts` downloads it for the six airports, and `collector/replay.ts` lives through it day by day, February 2024 to September 2026, as if the app had been running: forecast first, look at what happened, then learn. `collector/backtest.ts` carries on from there with the full model runs up to 16 December. The result is `public/data/skill.json`.

Three rules keep this honest:

- A forecast is scored before anything is learned from it.
- Every setting and curve was chosen on weather up to 17 September 2026. The final exam is the weeks after.
- Old and new versions sat the same exam on the same data, and the new one was kept because it was better or level on everything.

Against the version before it, in the first three days of the exam (range that holds 90% of resampled weeks):

| | Change in error |
| --- | --- |
| Hourly temperature | −1.2% (−1.8 to −0.6) |
| High | −2.7% (−4.4 to −0.8) |
| Low | −4.2% (−6.3 to −2.3) |
| Wind | −0.7% (−1.2 to −0.2) |
| Chance of rain, daily | −1.3% (−4.9 to +2.1) |
| Chance of rain, hourly | +1.8% (+0.5 to +3.0) |

The hourly rain line needs a note. The old version's starting coefficients had been fitted on some of those same weeks. Given starting coefficients from earlier weather, as the new one has, the difference is +0.8% (−1.0 to +2.4), which is level.

How much does practice matter? Started from nothing on six different dates and compared with a copy that had years behind it, the fresh one was 4 to 38% worse in the first week, 2 to 11% worse in the two weeks after, and level after about six. So the replay buys the first six weeks. After that the record only has to keep up with seasons, model upgrades and new sources, and big gains should not be expected.

### How good it is

10 October to 16 December 2026, never used for tuning:

| One day ahead | Quorum | Plain average | Best single source |
| --- | --- | --- | --- |
| Hourly temperature, mean error | 1.07° | 1.27° | 1.31° (ICON) |
| Tomorrow's high | 1.09° | 1.40° | 1.35° (AICON) |
| Tomorrow's low | 0.97° | 1.40° | 1.22° (GEM) |
| Wind | 4.2 km/h | 5.0 km/h | 5.4 km/h (ICON) |
| Chance of rain, hourly (Brier) | 0.066 | 0.083 | 0.097 (AICON) |
| Chance of rain, daily (Brier) | 0.155 | 0.168 | 0.23 (HGEFS) |

Over the long replay, June 2024 to September 2026 and 5,022 days one day ahead, a plain wet or dry call was right 86.0% of the time, against 85.8% for the average of all and 83.7% for the best single source. The gain on rain is not in the yes or no. It is in how sure to be:

| It said, any rain that day | It rained |
| --- | --- |
| under 10% | 4% |
| 10 to 20% | 19% |
| 40 to 50% | 49% |
| 70 to 80% | 72% |
| over 90% | 94% |

In the exam weeks, a wet spring, the bottom and middle ran low: 14% turned out 19%, 24% turned out 36%. Over 90% came true 90% of the time.

Where it is not better: past a week nobody knows much and Quorum matches the average on wet or dry. The ensembles, the 4 km Argentine model and Yr have no such archive, so their votes start small and are earned live.

## Quotas

Each hour, every possible question (this service, at this place) gets a worth:

    worth = vote here × staleness × doubt about the forecast × place order

The best are asked first, inside a budget that makes each allowance last its day or month, with a 6% reserve that is never touched. In the last two days of a month, or last five hours of a day, calls that would expire unused go to twelve practice airports. Those answers are never shown. They are marked the next day like the rest, so spare calls become evidence about who to trust. A service that refuses is left alone for an hour, then four, then a day.

## Months ahead

The Ahead tab is about the selected place only, for the next three or six months: a sentence on where the weather is heading, then the months, then the weeks, with temperature, days with rain and gusts on one shared line of time.

**Plan a trip.** The last box on Ahead. The person says how many days they want to go for (2 to 30) and between which dates they are free. The dates come from one calendar (`src/app/dates.tsx`): touch the first day, then the last, and everything between lights up. Every run of that many days inside those dates gets a score: 42% dry days, 33% afternoons near 23 to 29°, 13% little wind, 12% clear sky. The highest wins, any other day can be touched to compare, and `src/engine/pitch.ts` writes the paragraph that argues for it: what those days are like, what they are good for at that place, and what sets them apart from the other dates. Every number in it comes from the outlook.

**Opening where you are.** If the phone is within 25 km of a saved place, the app opens there. If not, it opens on the main place or the last one seen, as chosen in Settings. The position is compared on the phone and then dropped: it is never stored or sent, only which place matched and when. Refusing the permission turns the setting off, and the app does not ask again.

Nobody can name the weather on a day three months off. Each week shows what is normal there (ERA5, the last thirty years), moved by three things in proportion to what they have earned: the 10-day forecast where it reaches, ECMWF's six-week and seven-month models, and what past El Niño or La Niña years did at that place. The tilt fades with distance.

## Snow at Catedral

This tab exists only while Villa Catedral is the selected place, and only from 1 March to 14 October. The long-range model reaches about seven months, so 1 March is the first day it covers the whole season, June to September.

Three heights: 1030, 1600 and 2100 m. Temperature follows the reported freezing level. Wet-bulb temperature decides rain or snow, and colder snow is counted fluffier. A small snowpack model carries depth, thaw, refreezing and wind from hour to hour and names the surface: powder, heavy, wind-packed, groomed, wet, spring or icy. Wind at the ridge comes from the 850 and 700 hPa levels and drives the chance that the upper lifts close.

The season outlook starts from 46 reconstructed winters and is moved a little by the seasonal model. Once winter is under way it counts the snow that has already fallen since 1 June and adds what each of those winters still brought from that day on. Leaving out one winter at a time, the error of the season's total at mid-mountain goes from 87 cm before the start to 66 at the end of June, 44 at the end of July and 30 at the end of August.

Earlier versions also leaned on winters that followed a similar Pacific. Tested the same way, that was no better than the plain normal at any lead, and its three-way odds were slightly worse than saying a third each. So it is out, and the app says that El Niño has made no real difference to the snow here.

These are calculations. Nobody measures the snow for the app.

## Design

**Idea.** A travel poster that is alive. Each place has its own printed landscape in 3D, and the sky over it is the real one for that hour.

**Constant.** The giant numeral standing behind the land, the grainy ink, dark ground under the picture, one warm accent.

**Changes.** The sky, ink and light follow the hour and the weather. The land follows the place: a house among trees, church, Obelisk and jacarandas, spires and chairlift, lighthouse, the Hand, windmill and caldén, and a country house with eucalyptus, horses and a chajá. The sun or the moon stands where the degree sign would be, so there is only ever one circle beside the number.

**Type.** Truculenta for numbers and headlines, Archivo for reading. Both come from Omnibus-Type in Buenos Aires.

**Colour.** Flat inks in three steps per surface, mixed in Lab so they stay clean, checked for contrast against every sky. Rain is always blue and gets paler as it gets heavier. Temperature keeps the same scale everywhere, so 30° looks the same in Río Grande and La Pampa.

**Grain.** Dots mark where the light turns: round a tree or a cloud, along the edge of a shadow, and where the picture meets the page. A wall, a roof or anything wholly in shadow has one brightness and takes one flat ink. Under cloud the shade is paler, because the light comes from everywhere. The front of a house always catches some light. The dots are spaced evenly, since plain noise clumps and looks like dirt.

**Behind the clock.** iOS blurs the top of an app on the home screen and tints it with the page's background colour, and an app cannot turn that off. So the page is the colour of the sky while the landscape is on screen and the dark ground after that, and the place's name starts below the blur.

**Motion.** Rain, cloud, flags, water and chairlift move because the weather does. Pulling the hours moves the sun. Tabs deal their boxes in from the side you moved to, the old number sinks behind the land, Places comes down like a blind, and the rain answer fills with water to the height of the chance. Reduced motion stops all of it.

**Order.** One box, one question. Now asks them in the order they matter: will it rain, the rest of today, what it feels like outside, daylight. Days and Rain promise one week and no more. A day in Days only offers more on its rain when there is a real chance of it (32% or more).

**Graphs of the hours.** The temperature is drawn as ground: a hill that runs from one edge of the box to the other, lit along the ridge with the same printed dots as the landscape, with the rain standing on its base. Past the hours shown it carries on with the real ones, so the line never starts or stops in mid-air. Hours on a graph read "18 hs" on a 24-hour clock, because a bare 18 looks like a date.

**The bar.** The bar at the bottom floats, gets out of the way going down the page and comes back going up.

**Language and units.** `src/engine/words.ts` is the one place that turns numbers and dates into text. Every sentence is written in English and Spanish side by side, so neither can fall behind. Celsius or Fahrenheit, millimetres or inches, four wind units and a 24 or 12 hour clock are chosen in Settings. The data files always stay metric.

**One answer.** The screens never say how many sources agree, what each one forecasts or how much it counts. That work stays in the engine, and the source names appear only in the credits, where the licences ask for them. A weather app already shows a lot, so anything that takes thought to read is a reason to cut it.

**Words.** Short and plain. A number and a time where possible, no exclamation marks, and it says when it does not know.
