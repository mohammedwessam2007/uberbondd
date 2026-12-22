# Frontier AI farm agents, orchards and tree crops (research scout, 2026-12-20)

Method: 11 web searches (standard mode); only snippets and search summaries read, no page deep-fetches. Anything not seen in a source is marked UNVERIFIED. Vendor claims are labelled as such.

## 1. Commercial AI farm agents: real vs marketing
- **Farmer.CHAT (Digital Green)**: RAG chatbot, text and voice (speech recognition, translation, TTS). Deployed in Kenya, India, Ethiopia, Nigeria; 15,000+ farmers and 300,000+ queries per the 2024 paper (authors' own report). Claims high practicality for women and low-literacy users. AIEP follow-up (800 farmers, NPS about 60) shows satisfaction, not yield change. IFPRI structured testing in India and Kenya was still "pending publication" in the source I saw. Real: advisory Q&A. UNVERIFIED: any yield or income effect.
- **Microsoft FarmVibes.ai**: open-source research stack (successor to FarmBeats) fusing satellite, weather and historical data. Used with sugarcane farmers around Baramati, India, via the Agripilot.ai app. Real as open code; impact numbers are Microsoft-published.
- **Google ALU / AMED**: ALU (Oct 2024) is satellite field-boundary and land-feature delineation in India. AMED (July 2025) gives per-field activity tracking such as sowing and harvest. Offered through APIs and Earth Engine. Field-scale, built for annual crops; tree-level use UNVERIFIED.
- **Kisan e-Mitra** (Indian government chatbot): 9.3M+ queries as of Dec 2025, 11 languages. May be what "Kissan AI" means; unconfirmed.
- **Semios (orchards)**: sensors, camera pheromone traps, spray timing, mating disruption, irrigation dashboards. I found only vendor material and testimonials, with no independent water or yield numbers. Independent trap evidence from a different set of camera traps: Michigan State saw codling moth detected 3 to 7 days earlier than standard traps (brand unconfirmed).
- **Tevel flying pickers**: coverage found is 2020-2022 only; current 2025-26 status UNVERIFIED.
- **Plantix, xarvio, Taranis, Agroscout, CropX, FarmWise, Bayer E.L.Y., John Deere**: not covered by my searches. UNVERIFIED here.

## 2. Orchard and mango-specific frontier
- **Fruit counting and yield**: Stein et al. 2016 (Univ. Sydney): 522 trees, 71,609 mangoes, multi-view tracking. Anderson, Walsh et al. 2021 (Agronomy): multi-view machine vision vs packhouse counts; error 10% or less in 15 of 20 orchards in 2019-20, worse in 2020-21 because flowering was spread out; trellised orchards over-estimated. Takeaway: counting is real but needs calibration against actual packed fruit. No 2024-25 CQUniversity yield paper found.
- **Flowering/panicle**: Koirala et al. 2020 (Agronomy) classified panicle stages with YOLO/R2CNN over 994 trees, weekly counts, peak detection of flowering events. 2024-era YOLOv8 on drone RGB for inflorescence. MangiSpectra (UAV + LSTM) gave yield R2 = 0.21, which is weak. A 2026 EGU abstract targets malformed inflorescence (Fusarium) detection from Earth observation; results UNVERIFIED.
- **NIR dry matter**: Australian project MG16002: 61 farms, 6,000+ scans, F-750 handheld; useful for harvest timing alongside other indices. Predictions less reliable on fully ripe fruit. CQUniversity: classifying mature/immature directly gave 88.2% vs 55.9% threshold method. No smartphone-only NIR found. Dedicated meter needs spend.
- **Satellite**: Sentinel-2 mango phenology (Ghana) exists; tree-level yield from satellite is thin. FAO-56 ET0 x Kc plus Sentinel-2 irrigation scheduling is established for orchards and annual crops (Mediterranean citrus thesis). Free ET0 data (e.g., NASA POWER, Open-Meteo) is plausible but not checked here: UNVERIFIED.
- **Pests in Egypt**: Powdery mildew in Sharqia and Ismailia rises Feb to May, peaking in May at 43-73% incidence (Zagazig study, 2020). Peach fruit fly (Bactrocera zonata) in Ismailia: mineral particles plus insecticide gave over 90% reduction; bagging and partial bait sprays 55-83% (2025). Heavy scale and sooty mould in Ismailia orchards (2021 survey). Anthracnose and Ceratitis in Egypt: no sources found.
- **Acoustic pest detection, digital twins, causal on-farm trial platforms**: searches returned nothing usable. UNVERIFIED / RESEARCH.
- **LLM over WhatsApp/voice**: Farmer.CHAT and AIEP prototypes are the evidence base; Farmerline (GSMA) notes literacy, data cost, device ownership as constraints.

## 3. Impact evidence and failure modes
- Independent measured impact (yield, water, cost) for AI advisory or smart traps: mostly absent in what I found. Treat vendor figures as claims.
- Failure modes cited: only an enabling environment makes adoption possible (Columbia CCSI; investment fell nearly 20% to under $170M in 2025); fewer than 10% of farmers in many Sub-Saharan countries use digital ag tech (World Bank blog); digital tools alone insufficient, human intermediaries needed (CGIAR); trust, relevance, language and cost; post-pilot ownership unclear (AIEP). Technical: mango counting breaks under spread flowering; panicle detection is hard (small, camouflaged); yield models from imagery can be very weak (R2 0.21).

## 4. Edge for a single small family mango orchard (phones + WhatsApp + free data)
A generic chatbot cannot remember your trees, your dates, your photos or your outcomes. The edge is a persistent, per-tree, per-season data record (photos, spray dates, flowering dates, harvest weights) plus local calibration, scored against what actually happened. Industry tools are built for large growers and fixed sensors; a family can run cheap n-of-1 comparisons on rows and learn faster than a generic model.

## Sources
- https://arxiv.org/html/2601.11537v1 (AIEP technical learnings)
- https://arxiv.org/html/2409.08916v2 (Farmer.Chat paper)
- https://www.rural21.com/english/news/detail/article/testing-ai-advisory-services-insights-from-farmerchat-in-india-and-kenya.html
- https://pmc.ncbi.nlm.nih.gov/articles/PMC5134574 (Stein 2016)
- https://era.dpi.qld.gov.au/id/eprint/8240/1/agronomy-11-01711.pdf (Anderson/Walsh 2021)
- https://mdpi.com/2073-4395/10/1/143 (Koirala panicle stages)
- https://www.mdpi.com/1999-4907/16/6/896 (UAV inflorescence YOLOv8; confirm it is this record)
- https://meetingorganizer.copernicus.org/EGU26/EGU26-20230.html
- https://horticulture.com.au/growers/help-your-business-grow/research-reports-publications-fact-sheets-and-more/mg16002 (F-750)
- https://acquire.cqu.edu.au/articles/journal_contribution/Mango_maturity_classification_instead_of_maturity_index_estimation_A_new_approach_towards_handheld_NIR_spectroscopy/17064752
- https://era.dpi.qld.gov.au/id/eprint/6544/1/MG16002%20final%20report-543.pdf (approx.; as returned: MG15002 report)
- https://blog.google/intl/en-in/company-news/scaling-agri-resilience-from-india-to-the-world/
- https://news.microsoft.com/source/asia/features/chasing-peak-sugar-indias-sugar-cane-farmers-use-ai-to-predict-weather-fight-pests-and-optimize-harvests/
- https://www.semios.com/resources/customers/valov-brothers ; https://www.growingproduce.com/?p=151023
- https://ccsi.columbia.edu/news/enabling-smallholder-adoption-of-agricultural-ai-in-sub-saharan-africa-lessons-from-rwanda-and-nigeria/
- https://blogs.worldbank.org/en/agfood/can-ai-give-small-scale-producers-the-right-advice-
- https://www.gsma.com/solutions-and-impact/connectivity-for-good/mobile-for-development/mobile-for-development-2/agronomic-advisory-enhanced-by-ai-insights-from-farmerline/
- https://journals.ekb.eg/article_70124.html ; https://www.agricultura.mendelu.cz/wcd/w-rek-agriculturaits/fulltexts/hashem_10-2478ats-2021-0014.pdf (Egypt mildew/scale)
- https://doaj.org/article/2f583de988464e34b2625c718134522e (2025 Keitt mango)
- https://www.freshplaza.com/north-america/article/9464859/tevel-aerobotics-technologies-flying-robots-will-be-picking-fruit-24-7/

## Feature ideas for a phone-based mango orchard agent
1. **Per-tree ledger over WhatsApp** (tree ID, photos, sprays, irrigation, harvest weight), voice notes transcribed to structured records. REAL-NOW
2. **Phenology calendar from user photos**: panicle stage logged weekly, flowering-event detection by simple counts and dates. REAL-NOW (manual or VLM-assisted); automated panicle counting RESEARCH
3. **Powdery mildew alert (Feb-May)**: weather-driven risk nudges plus photo check, tuned to Ismailia/Sharqia timing. REAL-NOW
4. **Daily irrigation advice**: FAO-56 ET0 x Kc from free weather data, adjusted by owner's logged applied water. REAL-NOW (data source choice UNVERIFIED)
5. **Fruit fly trap log**: owner counts trap catches by photo or number; agent flags thresholds and spray/bait/bagging timing (cites Bactrocera results). REAL-NOW
6. **Harvest-count calibration**: photo count of fruit on sample trees, then calibrate against actual picked totals each season, report error honestly. REAL-NOW
7. **Sentinel-2 NDVI per block trends**: free imagery, change alerts per block (not per tree). REAL-NOW (tree-level RESEARCH)
8. **Row-vs-row mini trials**: agent designs a simple A/B (e.g., two fertilizer or pruning treatments), logs outcomes, reports with caveats. REAL-NOW
9. **Spray compliance and pre-harvest interval guard**: remembers products and dates, blocks harvest advice inside the PHI. REAL-NOW
10. **Maturity helper without a meter**: days from flowering, fruit shape/colour photos, taste notes; flags need to cut test fruit. REAL-NOW; handheld NIR dry-matter meter NEEDS-SPEND
11. **Voice-first Egyptian Arabic interaction**: voice notes in and spoken replies out for low-literacy workers. REAL-NOW for input; quality of dialect TTS/ASR UNVERIFIED
12. **Calibration scoreboard**: every prediction (yield, mildew onset, harvest date) is stored and scored against outcome; shows owner how reliable the agent has been. REAL-NOW
13. **Local knowledge base**: Egyptian extension and journal papers (ekb.eg) as retrieval sources with citations, "I don't know" when absent. REAL-NOW
14. **Drone flowering/fruit survey** with orthomosaic counts. NEEDS-SPEND
15. **Smart camera pheromone trap** for earlier detection. NEEDS-SPEND
16. **Soil moisture probes feeding irrigation model.** NEEDS-SPEND
17. **Yield forecasting from images plus weather**: imagery-only models were weak (R2 0.21), so expect modest accuracy. RESEARCH
18. **Digital twin of the orchard** (per-tree growth/water model). RESEARCH
19. **Acoustic pest detection.** RESEARCH
20. **Early Fusarium/malformation detection from satellite.** RESEARCH
