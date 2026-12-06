---
name: agewinners-deploy
description: Nasazení AgeWinners na Cloudflare, kontrola produkční verze a dohledání zdrojového commitu na GitHubu.
---

# Nasazení AgeWinners

- Před nasazením zkontroluj aktivní verzi Workeru a skutečný stav vzdálené větve na GitHubu. Ověř rozsah změn a vynech lokální data, tajné klíče a pracovní artefakty.
- Vytvoř release commit a nahraj ho na GitHub před nasazením. Ověř vzdálené SHA a sestav přesně tento commit v čistém checkoutu nebo z jeho archivu.
- Build vytvoř s produkční konfigurací `wrangler.online.jsonc`. Proveď dry-run a v poznámce k verzi nebo nasazení ulož celé Git SHA.
- U změny D1 ověř čekající migrace a plán obnovy. Po nasazení ověř obě domény a zaznamenej Git SHA, ID Workeru a aplikované migrace.
