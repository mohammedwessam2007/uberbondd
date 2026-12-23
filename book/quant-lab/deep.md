# Quant research lab, read from the source

Read on 2026-12-23.

Read in part: the protocol, backtest, ledger, data loader and lab script (the middle of the backtest and script was cut by the output limit), and the saved results. The strategy file and tests were not read.
Tested: nothing run. I did not download data or repeat the backtests.

## The short truth

**Yes, this lab holds real tested results, and they say no.** On 22 October it ran 17 experiments on public Binance price files, 2021 to September 2026. 16 were rejected, 1 was inconclusive, none was promoted.

The inconclusive one (following the trend on Ether) earned about 3.5% a year out of sample. Safe US treasury bills paid about 4.0% in the same time. The strongest-looking case, simply holding XRP, earned much more in the past and then lost about 48% a year in the sealed last year.

A later review says the saved file was checked, but the price files were not downloaded and replayed again.

## How one experiment works

1. Download monthly files and compare them with the publisher's fingerprint.
2. Each month block, choose settings on the past 12 months and score the next 3 (walk forward).
3. A decision at one price bar earns only the next bar.
4. Every change of position pays fee, spread and slippage.
5. Lower the score for the number of versions tried (deflated Sharpe).
6. Open the last months once.

The best possible label is "worth paper trading", never "makes money".

## Numbers and rules worth knowing

- Needed: Sharpe above 0.5 after the treasury rate, deflated Sharpe probability 0.95 or more, positive sealed months, still positive with doubled costs, and better than treasury bills.
- The paper ledger is a chain of fingerprints. It proves order inside the file, not the real time. It says so: `forwardChronologyProven: false`.

## Watch out

- The script downloads data when run. It needs network access.
- I found no saved paper-trading history, so nothing was tested forward in real time.
- A later idea about prediction markets is only a written protocol with a small snapshot.

## What is worth keeping

Everything about method: write the rules first, count every version tried, compare with doing nothing safe. Use it for any money idea, not only prices.

## If you want to change something

- Pass rules: `VERDICT_RULES` in `src/quant-research-protocol.mjs`.
- Saved results: `artifacts/quant-lab/` and `artifacts/wealth-frontier-omega-20261023/`.
