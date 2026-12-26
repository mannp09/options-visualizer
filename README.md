# 3D Options Visualizer

**An options trade as a landscape you can walk.** Stock price runs across, days run back, and height is profit. Drag a strike and the hill moves.

### [Open The 3D Options Visualizer](https://mannp09.github.io/3d-options-visualizer/)

![An iron condor as a lit block of terrain: a green ridge between two red valleys, crossed by two hundred white price paths, with a histogram of where they ended](preview.png)

The usual payoff chart shows one day: expiration. Most of a trade happens before that. Here every day is on the table at once, so time decay is a slope you can see, and a volatility jump is the ground moving under you.

Everything uses a made-up $100 stock and contracts of 100 shares. **This is education, not advice.**

## What You Can Do

- **Start from ten trades.** Long call and put, covered call, call and put spreads, straddle, strangle, iron condor, butterfly, and a calendar whose second option is still alive when the first one expires. One button flips every buy and sell.
- **Pull the strikes.** Each strike has a grip on the front edge. Every leg can also be edited: side, type, strike, quantity and expiration.
- **Walk the hill.** Drag the marker anywhere to read price, day, profit and the Greeks on that spot. Color the hill by profit, delta, gamma, theta or vega.
- **Play it out.** A random walk crosses the hill day by day, and its profit is split into what time earned and what price moves cost. Or run 200 at once and watch the endings pile up against the odds the model computed.
- **Cut it two ways.** Two flat charts, one across price and one through time, share the marker with the hill.
- **Solve four challenges.** Win if nothing happens, survive a volatility jump, cap a loss at $300, find the day theta pays the most. The model checks each answer.
- **Share a trade.** The address holds the legs, the market and the color.

## How It Works

Each leg is priced with [Black-Scholes-Merton](https://en.wikipedia.org/wiki/Black%E2%80%93Scholes_model), with a constant rate `r`, dividend yield `q` and volatility `σ`:

```
call = S·e^(-qT)·N(d1) - K·e^(-rT)·N(d2)
d1   = [ln(S/K) + (r - q + σ²/2)·T] / (σ√T),   d2 = d1 - σ√T
```

Profit is the value of all legs on that day minus what they cost to open. The rest follows from that one function:

- **The hill is priced on the graphics card.** The shader runs the formula for every vertex and again for every pixel. Contour lines, the breakeven line and the lighting come from exact values and exact slopes (delta is the slope across, theta the slope along), so they stay sharp at any zoom, and a drag only sends a few numbers.
- **Trades melt into each other** because profit is a sum. Old legs fade out while new ones fade in.
- **Breakevens** come from a scan over prices and every strike, then bisection. **Max profit and loss** come from the same scan plus the slope far above, which says when there is no limit.
- **Chance of profit** adds up the lognormal probability of every profitable price range on the day the first option expires.
- **Random walks** use exact lognormal steps from a seeded generator, with the same volatility and rate that price the options. So the simulation has to agree with the formula, and the tests check that it does.
- **Implied volatility** uses Newton's method, with bisection when a step would leave the bracket.

## What It Leaves Out

Volatility is one constant number for every strike and date. Options are European, so there is no early exercise. There are no fees, bid-ask spreads, margin or taxes. Prices never gap. Dividends collected on shares and interest on cash are not counted as profit. Real markets break all of these.

## The Tests

```sh
npm test
```

Prices and Greeks are checked against worked examples in John Hull's *Options, Futures, and Other Derivatives* (the $42 stock with a $40 strike: call $4.76, put $0.81; the index option with a dividend yield: $51.83; the Greeks of the $49 call). Also covered: put-call parity, every Greek against finite differences, behavior at expiration, the limits of an iron condor, calendar spreads, and 20,000 simulated paths per strategy against the computed odds. Every challenge must fail at the start and pass when you follow its hint.

## Run It

```sh
git clone https://github.com/mannp09/3d-options-visualizer.git
cd 3d-options-visualizer
npx serve .
```

Any static server works. Opening the file directly does not, because browsers block modules from `file://`. Plain JavaScript modules, no build step.

| Path | Job |
|---|---|
| [`src/core/blackscholes.js`](src/core/blackscholes.js) | Prices, Greeks, implied volatility |
| [`src/core/trade.js`](src/core/trade.js) | Legs added up into one position |
| [`src/core/outcome.js`](src/core/outcome.js) | Breakevens, limits, chance of profit, expected move |
| [`src/core/paths.js`](src/core/paths.js) | Seeded walks and what moved the profit |
| [`src/core/morph.js`](src/core/morph.js) | Eases the drawn hill toward the real one |
| [`src/view/world.js`](src/view/world.js), [`terrain.js`](src/view/terrain.js) | The formula in GLSL and the lit surface |
| [`src/view/stage.js`](src/view/stage.js) | Renderer, light and the draw loop |
| [`src/content/`](src/content) | Strategies and challenges as data |

## License

[MIT](LICENSE) © Mann Patel. [three.js](https://threejs.org) is under the [MIT License](vendor/three/LICENSE). The Manrope typeface is under the [SIL Open Font License](fonts/OFL.txt).
