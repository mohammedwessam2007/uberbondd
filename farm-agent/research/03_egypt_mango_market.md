# Egypt mango market and value chain (research scout, 2026-12-20)

Method: web search in English and Arabic, with a few page fetches. Several pages (elwatannews) returned HTTP 403 on fetch, so Obour figures below come from search-result snippets and are marked accordingly. Search snippets are secondary. Verify any figure before using it in a product.

## 1. Souq El-Obour: seasonality and price sources

**Season shape (Ismailia, the main source region)**
- Harvest runs roughly July to November. Trading peaks in August and September.
- Upper Egypt (Luxor, Aswan) supplies early fruit before Lower Egypt.
- Ismailia sequence: Zebda, Fass, Naomi and Teimour start mid-July to early August. Keitt and Kent run from early September to November. (Annahar, 17 Jun 2026)
- Another source says the season ends early November (2025). The older academic study puts the Ismailia harvest in mid-July to late August. These differ by variety and source.

**Price points found (wholesale, EGP/kg, sample dates)**

| Date | Variety | Price (EGP/kg) | Source |
|---|---|---|---|
| Early season 2026 | Sedeqa, Gelk, Zebda | about 22-30 | Annahar |
| Early season 2026 | Owaisy (Ewais) | up to about 50 | Annahar |
| 31 Jul 2026 | Baladi | 15-27 | Elwatan (snippet) |
| 31 Jul 2026 | Zebda | 20-35 | Elwatan (snippet) |
| 31 Jul 2026 | Sukkary | 40-60 | Elwatan (snippet) |
| 31 Jul 2026 | Ewais | headline says 100 | Elwatan (snippet) |
| 31 Aug 2026 | Ewais | 100-150 | Akhbar Elyom (snippet) |
| 31 Aug 2026 | Fass | 50-120 | Akhbar Elyom (snippet) |
| 31 Aug 2026 | Baladi | 20-35 | Akhbar Elyom (snippet) |
| (another update) | Ewais | 60-100 | snippet, no date |

**Reading the data.** The Ewais jump from about 50 EGP/kg at season start to 100-150 by the end of August suggests a strong premium on Ewais as the season matures. The sample is thin (one week of data points), so treat this as a pattern to check, not a rule. The mid-July to August glut effect (low prices for baladi/Zebda) is visible but not quantified. Prices differ between wholesale and retail reports, and some sites mix them. A "late-season premium" for Keitt is UNVERIFIED in EGP terms. I found no Keitt or Kent Obour prices.

**Published daily price sources** (all news sites, no official API found)
- Elwatan News and Akhbar Elyom publish daily "أسعار الفاكهة في سوق العبور" articles. Almal News and Elbalad also appear in results.
- The Ministry of Agriculture and Obour bulletin pages were not found in the search. UNVERIFIED whether an official machine-readable feed exists.
- Practical option: scrape or manually transcribe these daily articles into a price log. Check each site's terms first.

## 2. How mango is sold in Egypt

- **Domestic trade:** Obour, 6 October City and Upper Egypt city markets (Annahar). Fruit is sold through traders and commission agents (كلالة/تجار). The detailed commission structure was not found. UNVERIFIED.
- **Selling the crop on the tree (ضمان):** No 2025-2026 per-feddan prices found. A July 2026 Ismailia report says stable prices and good quality encouraged buyers to purchase directly from orchards (Youm7 / Akhbar Elyom, snippet only). Yield benchmarks from the same search: 3-4 t/feddan for local varieties and 8-12 t/feddan for foreign varieties. The Ministry's national average is 4.6 t/feddan (2025). Together these let a farmer sanity-check a buyer's per-feddan offer.
- **Variety use (Annahar):** Zebda and Sedeqa go to juice factories, freezing and storage. Owaisy, Hindi and Gelk are mostly sold fresh. Keitt and Kent give exporters a longer window.
- **Processing:** about 40,000 t of IQF mango exported (FreshPlaza). Pickle processors and supermarket chain buying terms were not found. UNVERIFIED.
- **Packhouses:** FreshPlaza reports most Egyptian packers switch from oranges to mangoes for the season. Packhouse locations (Ismailia, Sharqia) fit the regional map but I found no detailed list.

## 3. Exports

- Production 2025: about 1.43 million t on 328,000 feddans, 309,000 bearing (Ministry, Aug 2025, via Annahar). 2026 forecast about 1.5 million t from farmer-union sources. Exporters quoted in FreshPlaza expect at least 1.6 million t.
- **Export volume 2025 conflicts across sources.** About 126,000 t (Central Administration for Agricultural Quarantine, via Annahar). Earlier interim about 117,000 t. A Golden Harvest factsheet says 64,463 t and $122 million. Do not quote one number without noting the conflict.
- **Destinations:** Gulf (Saudi, UAE, Kuwait), Russia, Eastern Europe, also UK, Morocco and Turkey. The factsheet puts Russia at about 42.6% of exports (73 markets). New market access in 2025: South Africa, Costa Rica, Uzbekistan, India, Philippines (UNVERIFIED for mango specifically).
- **Season:** exports start late June/early July, peak August-September, late varieties through October. Keitt demand from Russia, Saudi and Lebanon, August-December. One grower claims 60-70% of Keitt went to Russia (anecdotal).
- **Prices (FOB):** 2025 averages USD 700-1,400 per tonne. Early 2025 prices fell about 15% on oversupply. Exporters called the season difficult.
- **Requirements:** international standards compliance, cold chain, packaging and presentation, consistent supply (FreshPlaza). Specific EU or Russian phytosanitary details were not found. UNVERIFIED.

## 4. Direct to consumer

- Search found only supermarket and grocery-app listings. Carrefour Egypt (about EGP 54.99/kg for one variety, snippet) and Talabat storefronts sell mango. No Cairo premium-box or farm-direct seller was found. This may mean a gap or may just reflect search limits (Instagram/Facebook sellers are poorly indexed). UNVERIFIED either way.
- **Tree adoption and pre-sale schemes:** nothing relevant found. The search returned only US crop-insurance pages (USDA mango tree insurance pilot, Tree Assistance Program). No documented crop-failure policy from an adoption scheme was found. This part is a research gap. Do not invent terms from memory.

## 5. Tools and law

**WhatsApp**
- Per-message pricing since 1 July 2025. All marketing template messages are charged.
- Egypt marketing rate figures conflict: USD 0.0740 (ManyChat, from 1 Jan 2026), 0.0644 (other sources, mid or late 2026), 0.1073 (sent.dm). Utility and authentication about USD 0.004. Service replies inside the customer window were listed as free. Verify on Meta's pricing page.
- From 15 Jan 2026, general-purpose AI chatbots are barred from the Business API (TechCrunch, 18 Oct 2025). Business-purpose bots (support, sales, order updates) remain allowed. A farm ordering assistant is business-purpose, but design it around orders and updates, not open-ended chat.
- Opt-in and bulk-messaging rules: my searches did not retrieve Meta's policy text. The standard expectation is explicit opt-in and approved templates for outbound messages. This is UNVERIFIED from this research. Read the Business Messaging Policy directly.

**Payments**
- InstaPay limits per press reports: 70,000 EGP per transaction, 120,000 per day, 400,000 per month. Fee about 0.1%, min 0.50, max 20 EGP. Press dates were inconsistent. Verify with the CBE circular.
- Vodafone Cash and merchant limits: not researched. UNVERIFIED.

**Consumer protection (Law 181/2018)**
- In force 14 Dec 2018. Distance contracts (التعاقد عن بعد) require clear pre-contract disclosure (Art. 37 onward). Fines of EGP 10,000-500,000 for violations.
- Right of withdrawal: sources conflict between 14 days and 7 days. Perishable goods may be excluded. UNVERIFIED. Nothing found on advance payment or refund rules for pre-sales. Get Egyptian legal advice before selling a future harvest.

## 6. Post-harvest losses

- No Egyptian national loss percentage was found. UNVERIFIED. Do not quote a figure.
- Egyptian studies: most decay rots are latent infections that start in the orchard and cause heavy losses in handling, marketing and cold storage (2012, Egyptian Journal of Phytopathology).
- Hot water dip reduced decay and extended shelf life (Sukkary, Zebda, Kent studies). FAO improved-chain example: 53 C for 5 min, then hydrocool 5 min. Quarantine heat treatment cited: 46 C for 65-110 min by cultivar and size. Wrong time or temperature causes shrivel. Settings are variety-specific, so follow an extension service.
- A Kent study found ozone or hot water extended marketability by about one week.
- Sap burn (latex injury) was not covered in the results. Standard practice is destemming and letting latex drain, but that is not sourced here. UNVERIFIED.
- Cold chain: remove field heat quickly and keep it continuous (UC Davis, Kader).

## Feature ideas for the orchard agent

1. **Daily Obour price log.** Pull the daily Obour articles into a table by variety and date. Chart this farm's own season against it. Alert when Ewais or Keitt crosses a farmer-set threshold.
2. **Sell/hold advisor.** Compare today's price with the same week last year and with the early-season level. Flag the July glut and suggest holding late varieties (Keitt) to the September-November window.
3. **Tree-sale (ضمان) fair-price checker.** Estimate crop from feddan count, variety and the 3-4 / 8-12 t/feddan benchmarks, then multiply by a price range to test a buyer's offer. Show the arithmetic and the uncertainty.
4. **Variety-to-buyer routing.** Map each variety to its likely channel: Zebda and Sedeqa to juice or freezing, Owaisy and Hindi to fresh, Keitt to export. Suggest a channel per block and week.
5. **Harvest-timing planner.** Use the variety calendar plus weather to suggest picking windows and flag early-season risk from heat during flowering.
6. **Offer comparison sheet.** Log offers from traders and exporters (price, payment terms, who picks, who packs). Compute net per kg after labour, crates and transport.
7. **WhatsApp order intake (business-purpose bot).** Take box orders, confirm quantity and delivery area, and send order updates through approved templates. Keep it to orders to stay within the January 2026 policy on general-purpose AI.
8. **Premium box product.** Offer 2 kg, 5 kg and 12 kg boxes (12 kg is the export carton size) with grade and variety on the label and a harvest date. Test price against Carrefour's retail level (about 55 EGP/kg for one variety, snippet).
9. **Waitlist and pre-order with a deposit.** Collect interest by WhatsApp, charge a small deposit via InstaPay link, and release boxes as fruit ripens. Cap sales below expected yield and state the shortfall rule in writing.
10. **Crop-failure rule engine.** Pre-sales need written terms: substitute variety, delay, or refund. Generate a plain Arabic terms message for each order. Have an Egyptian lawyer review the template against Law 181/2018.
11. **Payment reconciliation.** Match InstaPay and Vodafone Cash receipts to orders, flag mismatches and daily limits, and give a simple end-of-day ledger.
12. **Export-readiness checklist.** Track packhouse grade, temperature log and certificates the exporter asks for, so the farm can sell to an exporter with fewer rejections.
13. **Post-harvest SOP reminders.** Per-batch checklist: cool quickly, handle gently, sort rejects and avoid delays. Add a hot-water dip step only when the extension office confirms the temperature and time for that variety.
14. **Loss tracker.** Record kilos picked, kilos sold and kilos rejected per batch and per cause. This builds the farm's own loss number, which is missing from public data.
15. **Cash-flow forecast.** Combine expected yield, price scenarios (low glut, base, late premium) and costs into a month-by-month picture, with the sell-on-tree option as a guaranteed floor.
16. **Seconds channel.** Route cosmetic seconds to juice or pulp buyers or to a discounted "ugly box", instead of dumping them at glut prices.
17. **Customer repeat list.** Keep consenting buyers, remind them next season with a first-pick offer, and record delivery feedback.
18. **Research gap tracker.** The agent keeps a list of unverified items (loss rates, Vodafone Cash limits, withdrawal period, trader commissions) and prompts the owner to confirm them with local sources.

## Sources

- https://www.freshplaza.com/asia/article/9836319/egyptian-exporters-will-focus-more-on-late-varieties-in-the-upcoming-season/ (fetched)
- https://www.annahar.com/economy/321286/ (Annahar, 17 Jun 2026, fetched; Arabic title: مانغو مصر يدخل موسم 2026)
- https://www.elwatannews.com/news/details/8330760 (31 Jul 2026 Obour prices; snippet only, fetch 403)
- https://www.elwatannews.com/news/details/8334177 (storing mango; not read)
- https://m.akhbarelyom.com/news/NewDetails/4871345/1/ (31 Aug 2026 Obour fruit prices; snippet only)
- https://www.elwatannews.com/news/details/8117066 (16 Aug 2025 Obour prices; not read)
- https://www.youm7.com/story/2026/8/4/ (Ismailia mango capital, Aug 2026; snippet only)
- https://www.freshplaza.com/europe/article/9680223/despite-oversupply-egyptian-mango-season-is-saved-by-solid-demand-from-russia-and-saudi-arabia
- https://www.freshplaza.com/europe/article/9681256/most-egyptian-mango-exporters-were-struggling-this-season
- https://www.freshplaza.com/north-america/article/9850048/most-egyptian-packers-transition-from-oranges-to-mangoes/
- https://arabfinance.com/en/news/newdetails/golden-harvest-egypt-mango-season-in-focus
- https://techcrunch.com/2025/10/18/whatssapp-changes-its-terms-to-bar-general-purpose-chatbots-from-its-platform
- https://developers.facebook.com/documentation/business-messaging/whatsapp/pricing
- https://al-ain.com/article/instapay-transfer-limit
- https://www.wipo.int/wipolex/ar/legislation/details/19866 (Law 181/2018 text)
- https://www.masrawy.com/news/news_economy/details/2018/9/19/1429374 (return-right summary)
- https://journals.ekb.eg/article_85673_53ac0e67b0bba60e0879ffaa2a1f6dec.pdf (Egyptian hot-water study)
- https://openknowledge.fao.org/server/api/core/bitstreams/277248ea-c148-4ce7-898c-9005516c92e0/content (FAO mango chain report)
- https://www.carrefouregypt.com/mafegy/ar/mango/a-mango-kite/p/32523 (retail price reference)
