// Runs inside the owner's own Google account (script.google.com). For each booked call it adds an event
// with a Google Meet link to the calendar, and Google emails the invite to the client.
// It also sends the automatic email to people who send a request.
// Setup is in README.md, under "Call links".
const KEY = 'PASTE_THE_KEY_HERE';

function doPost(e) {
  const answer = o => ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
  let b; try { b = JSON.parse(e.postData.contents); } catch (x) { return answer({ error: 'bad request' }); }
  if (KEY.length < 32 || b.key !== KEY) return answer({ error: 'not allowed' });
  if (b.kind === 'reply') return answer(sendReply(b));
  const start = new Date(b.starts), minutes = Number(b.minutes);
  if (!(start > new Date()) || !(minutes >= 5 && minutes <= 240) || !/^[^\s@<>,;"]+@[^\s@<>,;"]+\.[a-z]{2,}$/i.test(b.email)) return answer({ error: 'bad request' });
  return answer({ link: makeCall(start, minutes, b.email, b.zone, b.local).link });
}

// The automatic email a visitor gets after sending a request. Answers come back to this Gmail.
function sendReply(b) {
  const mail = v => /^[^\s@<>,;"]+@[^\s@<>,;"]+\.[a-z]{2,}$/i.test(v || '');
  if (!mail(b.to) || !b.subject || !b.html || !b.text) return { error: 'bad request' };
  if (MailApp.getRemainingDailyQuota() < 10) return { error: 'daily limit' };
  MailApp.sendEmail(Object.assign({ to: b.to, subject: String(b.subject).slice(0, 150), body: b.text, htmlBody: b.html, name: 'Stephen Eze, djesfilms' }, mail(b.answer) ? { replyTo: b.answer } : {}));
  return { sent: true };
}

// The invite shows the time in the client's own time zone. Your calendar still shows it in yours.
function makeCall(start, minutes, email, zone, local) {
  const at = d => Object.assign({ dateTime: d.toISOString() }, zone ? { timeZone: zone } : {});
  let ev = Calendar.Events.insert({
    summary: 'Call with Stephen Eze, djesfilms',
    description: (local ? local + '\n\n' : '') + 'A free call about your video project. Join with the Google Meet link at the time above. To change the time, reply to this invite.',
    start: at(start), end: at(new Date(start.getTime() + minutes * 60000)),
    attendees: email ? [{ email }] : [], guestsCanInviteOthers: false,
    conferenceData: { createRequest: { requestId: Utilities.getUuid(), conferenceSolutionKey: { type: 'hangoutsMeet' } } },
  }, 'primary', { conferenceDataVersion: 1, sendUpdates: email ? 'all' : 'none' });
  // Google can take a moment to make the link.
  for (let i = 0; i < 6 && !ev.hangoutLink; i++) { Utilities.sleep(800); ev = Calendar.Events.get('primary', ev.id); }
  return { id: ev.id, link: ev.hangoutLink || '' };
}

// Run this once by hand. It makes a test call for tomorrow, checks for a link, then removes it. Nobody is invited.
function check() {
  Logger.log('Emails left today: ' + MailApp.getRemainingDailyQuota());
  const c = makeCall(new Date(Date.now() + 86400000), 30, '');
  Calendar.Events.remove('primary', c.id, { sendUpdates: 'none' });
  Logger.log(c.link ? 'It works. Test link: ' + c.link : 'Google did not give a link.');
}
