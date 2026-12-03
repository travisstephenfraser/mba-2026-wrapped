"""Career personas. Scored in the browser (public/js/stats/archetype.js); the server only validates and names them.
A test keeps this list identical to the browser's."""

PERSONAS = {
    "deck_doctor": "The Deck Doctor",
    "spreadsheet_sniper": "The Spreadsheet Sniper",
    "roadmap_whisperer": "The Roadmap Whisperer",
    "garage_genius": "The Garage Genius",
    "world_fixer": "The World Fixer",
}

# What each persona means, for the copy prompt.
MEANINGS = {
    "deck_doctor": "consulting: case prep, clients, slides",
    "spreadsheet_sniper": "finance: banking, private equity, venture capital, markets",
    "roadmap_whisperer": "tech and product management",
    "garage_genius": "founder: startups, pitching, fundraising",
    "world_fixer": "impact: climate, social sector, public policy",
}
