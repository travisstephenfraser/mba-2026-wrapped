// Event builders in the Task 2/7 Event shape. Times are LA local (PST, UTC-8 in Jan-Mar 7; PDT after).
let n = 0;
export function ev({ start, end, summary = "Meeting", location = "", recurring = false, allDay = false,
  attendees = [], selfResponse = "accepted" }) {
  n += 1;
  return { id: `e${n}`, iCalUID: `u${n}`, start, end, allDay, summary, location, recurring, selfResponse,
    attendees: [{ email: "me@berkeley.edu", self: true, resource: false, responseStatus: selfResponse }, ...attendees] };
}
export const who = (email) => ({ email, self: false, resource: false, responseStatus: "accepted" });
