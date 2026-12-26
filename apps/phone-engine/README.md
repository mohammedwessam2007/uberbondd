# Phone engine

A small program for an Android phone. It does two jobs and sends nothing:

- **Contracts:** it finds open public contracts in Europe and the companies that won the same kind before. It writes a message for each company and a task that Claude can continue.
- **Websites:** it finds businesses, notices broken contact forms and call buttons, and groups them by the company that built the website. You judge each problem with one tap.

`engine.mjs` is one file made from the code in `src/`. Do not edit it. After a change run `npm run phone:build`.

## Put it on the phone

1. Install **Termux** and **Termux:API** from [F-Droid](https://f-droid.org/packages/com.termux/). Take both from the same place, because versions from Google Play and F-Droid do not mix.
2. Open Termux and paste this, one line at a time:

       pkg install -y nodejs termux-api
       curl -fLo engine.mjs https://raw.githubusercontent.com/mohammedwessam2007/uberbondd/ccr-f573ab66-v7c374/apps/phone-engine/engine.mjs
       node engine.mjs start

3. Open `http://127.0.0.1:8787/` in the phone's browser and add it to the home screen.
4. In the phone settings, set the battery use of Termux to **Unrestricted**. If Android still closes it, look in Developer options for "Disable child process restrictions".

If Android closes it anyway, nothing is lost. Run `node engine.mjs start` again and it goes on where it stopped.

## Change what it looks for

Edit `~/uberbond-engine/config.json` and start again.

- Contracts: `tenderTypes` (the 8-digit numbers of the EU list of contract types), `tenderCountries` (such as `["IRL", "NLD"]`; empty means all), `tenderLanguage`, `tenderMinDays`, `tendersPerDay`.
- Websites: `areas`, `categories`, `sitesPerDay` (40, never above 200).
- `senderName`, and `tenders` or `websites` set to `false` to switch one job off.

To check your own websites, write them in `~/uberbond-engine/sites.txt`, one on each line.

## Rules built into it

- One question a day to the free map server. When the server is busy it waits three hours.
- Contracts are looked for once a day: one question, and one more for each new contract.
- At most 4 pages of a website, slowly, and only if the website's `robots.txt` allows it. A website with a possible problem is read a second time.
- It never fills in a form, signs in, or calls a number.
- The results name real businesses. It refuses to save them inside a git repository.
