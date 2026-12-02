# Design Docs & RFC Sitemap

* [G55 Įrankių Operacijų Dubliavimas (Dviejų Plokštumų CNC Apdirbimas)](cnc_g55_duplication.md) - 2026-11-06 (Approved Design)
  - **Author:** AudriusJonusevicius
  - **Components:** `cnc_analize.html`
  - **Description:** Mygtuko „Pridėti G55 ir kopijuoti“ įdiegimas, nuoseklus įrankių operacijų dubliavimas G54 -> G55, G54 koordinačių transformacija, saugus Z atitraukimas, M30/M01 suvaldymas ir tiesioginis kopijavimas į iškarpinę.
* [CNC Programos Analizatoriaus H Poslinkio Sinchronizavimas](cnc_h_offset_sync.md) - 2026-11-06 (Approved Design)
  - **Author:** AudriusJonusevicius
  - **Components:** `cnc_analize.html`
  - **Description:** H ilgio kompensavimo registrų atpažinimas, automatinis sinchronizavimas su T (H = currentToolId), komentarų apsauga ir UI perspėjimai Fanuc/Haas staklėms.
