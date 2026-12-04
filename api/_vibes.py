"""Meeting vibes: what most of your meetings with a partner in crime (or your clique) were about. Scored in the browser
(public/js/stats/crew.js); the server only validates the ids and writes copy about them. A test keeps this list
identical to the browser's."""

VIBES = {
    "group_project": {"partner": "group-project foxhole buddy", "crew": "group-project war room"},
    "recruiting": {"partner": "case-prep sparring partner", "crew": "recruiting support group"},
    "study": {"partner": "study-session co-sufferer", "crew": "study-group survivors"},
    "club": {"partner": "club co-conspirator", "crew": "club shadow cabinet"},
    "social": {"partner": "official plus-one", "crew": "party crew"},
    "coffee": {"partner": "coffee-chat regular", "crew": "standing coffee order"},
    "mystery": {"partner": "co-conspirator in meetings of mysterious purpose", "crew": "secret society"},
}

# What each vibe means, for the copy prompt.
MEANINGS = {
    "group_project": "group projects: syncs, deck reviews, deliverables",
    "recruiting": "recruiting: case prep, mock interviews, networking",
    "study": "studying: exam prep, problem sets, class",
    "club": "club leadership: board meetings, planning, committees",
    "social": "social: parties, trips, happy hours",
    "coffee": "coffee chats, lunches, catch-ups and check-ins",
    "mystery": "meetings with titles too vague to tell",
}
