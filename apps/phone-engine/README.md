# Phone engine

One file for an Android phone. It looks for people who have a reason to pay you today, and prepares the proof and the message. **It sends no message by itself.** You press send.

| Part | What it does |
|---|---|
| Contracts | Finds open public contracts in Europe, companies that won the same kind before, and contracts that end soon |
| Websites | Finds broken contact forms, call buttons, booking links and WhatsApp links, films the problem and makes a proof page |
| Messages | Remembers who you wrote to, stops at 10 a day, and never lets you write to someone who said no |
| Clients | Looks at the websites of your clients every day and writes a report |
| Requests | Collects people who want an offer and agreed to be contacted |
| Plugins | Finds Chrome extensions, Firefox add-ons and WordPress plugins with many users and nobody who looks after them |
| Shop | Sells your software with Paddle (card) and Contra, and opens the buyer's key by itself |
| Land | Finds large building plans and zoning decisions in five cities, once a day |
| Agents | Is a tool that other AI agents can use, free or with a paid key |
| Markets | Measures if prediction markets have free gaps. It cannot trade |

## Install (about 15 minutes)

1. Install **Termux** and **Termux:API** from [F-Droid](https://f-droid.org/packages/com.termux/). Do not use the Play Store version.
2. Open Termux and paste these lines, one at a time:

```
pkg install -y nodejs termux-api
curl -fLo engine.mjs https://raw.githubusercontent.com/mohammedwessam2007/uberbondd/ccr-f573ab66-v7c374/apps/phone-engine/engine.mjs
node engine.mjs start
```

3. Open `http://127.0.0.1:8787/` in the browser of the phone.
4. Android settings, Apps, Termux, Battery: choose **Unrestricted**.
5. `node engine.mjs health` says what is still missing. For a start after every restart of the phone: install **Termux:Boot**, then `node engine.mjs boot`.

For films, also run this once (about 500 MB):

```
pkg install -y x11-repo && pkg install -y chromium ffmpeg
```

To get a newer version, stop with Ctrl+C, run the `curl` line again and start again. Your data stays.

## Every day (10 minutes)

1. **Websites:** open each problem yourself, then tap Real or Not real. After Real, the film and the proof page are made.
2. **Contracts:** open the checklist of one contract that looks easy. Copy the task for Claude.
3. Copy a message or open it in your email app. Read it, send it, tap **I sent it**.
4. **Messages:** tap what they answered.

## Commands

| Command | Use |
|---|---|
| `node engine.mjs start` | Work and show the page |
| `node engine.mjs share` | The same, and give proof pages a public address. Needs `pkg install cloudflared` |
| `node engine.mjs check WEBSITE` | Look at one website now |
| `node engine.mjs export` | Write the contract data as files for a data buyer |
| `node engine.mjs key NAME CALLS` | Make a key for someone who paid for tool calls |
| `node engine.mjs status` | The numbers |
| `node engine.mjs mcp` | Be a tool for an AI agent on this phone |
| `node engine.mjs health` | What this phone still needs, and how the last run ended |
| `node engine.mjs boot` | Start again after a restart of the phone or a crash |
| `node engine.mjs shop` | Set up the shop, and see what is wrong with it |
| `node engine.mjs paid ORDER` | Open a key after you saw the money on Contra |
| `node engine.mjs lookup EMAIL` | Find the lost key of a buyer, by email or payment number |
| `node engine.mjs reset KEY` | Forget the devices of a key, when the buyer has new ones |

## Four small programs

The same parts, each alone in one small file in the folder [`parts`](parts): `orphan-sniper.mjs` (plugins), `leak-auditor.mjs` (websites), `outreach.mjs` (messages), `payments.mjs` (shop). The top of each file says how to use it.

`leak-auditor.mjs` needs two runs, at least 10 minutes apart. Only a problem seen both times gets on the list.

## Shop

1. Make a **sandbox** account at Paddle, a product with a price, a client-side token and a notification address `YOUR ADDRESS/paddle/webhook` for `transaction.completed`, `subscription.*`, `adjustment.*`, `customer.created` and `customer.updated` (the last two bring the buyer's email, so you can find a lost key).
2. `node engine.mjs shop` writes `shop.json`. Put the token, the webhook secret and the price in it. Never send them in a chat. Every product needs `priceUsd`, the price as a number.
3. `node engine.mjs share`, open `/buy/your-product` and pay with a Paddle test card. Then change `environment` to `live` with the live values.

Paddle needs a fixed address for real sales. It does **not** allow services, so repairs of websites go through a Contra link: put it in `payLink` of that service. Contra takes $15 from a payment under $500 without its Pro plan, so the shop refuses Contra for anything under $50. PayPal links also work, but PayPal closed Mohamed's account for good.

### How your plugin asks if it is paid

1. The buyer types the key once. Your plugin sends `POST /license/activate` with `{"key": "...", "product": "your-product", "deviceId": "..."}`. Make the `deviceId` once with `crypto.randomUUID()` and keep it. The 4th device gets the answer 403. `maxDevices` changes that number.
2. Once a day it asks `GET /license/KEY?product=your-product&deviceId=...`. `"active": true` means open.
3. A key closes after a cancel, a refund of half or more, or 7 days without a renewal. When the shop does not answer, let the plugin work on for some days: your phone may be off.

A key from Contra does not end by itself. Sell only one-time prices there.

`share` makes proof pages, the report (`/report`), the badge and the request form (`/request`) public. The free address changes at every start, so send the film itself and not the link, until you have a fixed address. Your private page and your data are never public.

## Settings

Everything is in the folder `~/uberbond-engine`. Edit `config.json` and start again.

- `senderName`, `contact` and `payLink` (an https address where someone can pay you).
- `tenders`, `websites`, `films`, `plugins`, `markets`, `land`: `false` switches one off.
- Contracts: `tenderTypes` (8-digit numbers of the EU list), `tenderCountries` (such as `["IRL"]`; empty means all), `tenderLanguage`, `tenderMinDays`, `tendersPerDay`.
- Websites: `areas`, `categories`, `sitesPerDay` (40, never above 200).
- `messagesPerDay`: 10, never above 25.
- `publicAddress`: your own fixed address. `shareTools`: `true` lets other agents use the tool at `/mcp`. `toolCallsPerDay`: free calls for all visitors together.
- `sites.txt`: websites that you want to check, one on each line. With this file the free map is not used. `targets.json`: a list of plugins from the plugin radar. `watch.txt`: websites of your clients.

## What it does not do

- It fills in no form, books nothing and calls nobody. It keeps its visits out of the advertising numbers of the website.
- It reads a website only when its rules for robots allow it.
- It uses no account, no key and no AI model. The answers example on a proof page repeats sentences from the website.
- It cannot see if a form message arrives another way. Only the owner can.
- Before you write to a company, check the rules for its country.
