# layover_planner
A web app for travellers with long layovers who want to know whether leaving the airport is worth it.

## Clickable prototype

`prototype/index.html` is the current clickable prototype of **GateAway**, a layover planner for Amsterdam Schiphol.
It is a single self-contained HTML file (inline CSS and JS, no backend, no API calls): open it in any browser.

- Two flows: Productive Stayer (stay airside, work, eat) and Spontaneous Explorer (go into Amsterdam with a timed plan)
- Time model counts back from boarding (14:50, KL 0691 to Toronto) with a personal safety buffer
- Live mode with countdown, quick actions (staying longer, skip a stop, missed train) and flight alerts
- Feedback form after reaching the gate; responses are stored locally and can be exported as CSV from the demo menu
- Demo menu (gear icon, top right): persona flows, verdict states, flight events, jump to any screen

All data is simulated except the time model.
