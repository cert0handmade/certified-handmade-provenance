# Gallery protection toolkit

Optional, static files for artists who run their own websites. They ship in
`public/protection/` and are downloadable from the Docs page.

| File | Purpose |
| --- | --- |
| `robots.txt.example` | Search indexing + optional AI-crawler opt-outs |
| `tdmrep.json` | W3C TDMRep policy offer in ODRL JSON-LD |
| `headers.example.txt` | `TDM-Reservation`, `TDM-Policy`, basic hardening |
| `meta-tags.example.html` | HTML `<head>` declarations, including TDMRep meta |
| `rights-reservation-template.md` | Plain-language permission statement |

## What these signals are

- **robots.txt** is a voluntary crawling convention. It is not access control.
- **TDMRep** is a W3C Community Group Final Report (10 May 2024) for reserving
  text-and-data-mining rights. It is a signal, not DRM.
- **IPTC / PLUS `plus:DataMining`** is the documented XMP property for data-mining
  permissions (`http://ns.useplus.org/ldf/xmp/1.0/`).
- **CAWG `cawg.training-mining`** is a documented C2PA assertion vocabulary
  (`allowed` / `notAllowed` / `constrained`).

Certified Handmade can generate XMP and CAWG JSON for a signed usage policy
(`buildUsagePolicyXmp`, `buildCawgTrainingMiningAssertion`), but it does not
modify the caller's website or image files automatically.

## What is deliberately absent

No crawler exploits, malware, tarpits, resource-exhaustion tricks, deceptive
redirects, tracking pixels, or dataset poisoning. Those techniques are abusive,
fragile, and would harm legitimate users and search engines.

## Further reading

- <https://www.w3.org/community/reports/tdmrep/CG-FINAL-tdmrep-20240510/>
- <https://www.iptc.org/std/photometadata/documentation/userguide/>
- <https://cawg.io/training-and-data-mining/1.1/>
- <https://ns.useplus.org/LDF/ldf-XMPSpecification>
