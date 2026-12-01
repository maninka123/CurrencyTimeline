# CurrencyTimeline

CurrencyTimeline shows what the same amount of money was worth on a past date and what it’s worth at the latest exchange rate.

[Open CurrencyTimeline](https://maninka123.github.io/CurrencyTimeline/)

## Features

- Convert between 161 supported currencies. Search by country, currency name, or code, and identify currencies by their flags.
- Compare a date with the latest available rate. See both converted amounts, the difference in the receiving currency, and the percentage change in the rate.
- Drag the timeline to see the selected date’s rate and the difference update together. The chart marker follows the date as you move.
- Explore 1-week, 1-month, 3-month, and 1-year ranges. Pick a custom date or select a point on the chart with a mouse, touch, or keyboard.
- See the route between the selected currency regions on the globe. The route updates when you change or swap currencies.
- Swap the currency pair and switch between light and dark themes. The layout adapts to desktop and phone screens.

## Screenshots

### Desktop

![CurrencyTimeline on desktop, showing the AUD to LKR globe route, exchange rate chart and draggable timeline](docs/desktop.png)

### Phone

<img src="docs/mobile.png" width="340" alt="CurrencyTimeline on a phone showing the currency route, converter, chart and draggable timeline">

## Run locally

Serve the project folder with Python.

~~~sh
python -m http.server 8000
~~~

Open [http://localhost:8000](http://localhost:8000). The static site uses HTML, CSS, and JavaScript. GitHub Pages serves it from the root of the main branch.

## Data and assets

- Current and historical rates come from Frankfurter. Available dates vary by currency pair. The site labels the rate dates it uses, and rates exclude transaction fees. [Frankfurter API documentation](https://frankfurter.dev/)
- Currency and region mappings use Unicode CLDR data. [Unicode license](assets/UNICODE-LICENSE.txt)
- Country flags come from Flagpedia. [Flagpedia downloads](https://flagpedia.net/download)
- The currency route globe uses public-domain land and region data. [Natural Earth](https://www.naturalearthdata.com/about/terms-of-use/)
