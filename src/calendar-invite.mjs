// Prepare an invitation from the saved organizer event, never from unsaved edits.
// The email client requires a user action to send. BCC keeps attendees private.
export function calendarInvitation(event,origin){
 if(!event||!event.title||!event.date||!event.time)throw Error('Save the event before preparing invitations.');
 const recipients=Array.isArray(event.attendees)?event.attendees:[];
 if(!recipients.length)throw Error('Save at least one attendee first.');
 if(recipients.some(v=>typeof v!=='string'||!v.includes('@')||/[\r\n,;]/.test(v)))throw Error('Invalid attendee address.');
 const link=/^\/[0-9]{8}$/.test(event.link||'')?new URL(event.link,origin).href:'';
 const subject='Invitation: '+String(event.title).replace(/[\r\n]+/g,' ');
 const body=['You are invited to '+event.title+'.','Date: '+event.date,'Time: '+event.time.slice(0,5)+' (organizer local time; confirm time zone)','Duration: '+event.duration+' minutes',link?'Join meeting: '+link:'','Please reply to the organizer to confirm attendance.'].filter(Boolean).join('\r\n');
 return {subject,body,mailto:'mailto:?bcc='+recipients.map(encodeURIComponent).join(',')+'&subject='+encodeURIComponent(subject)+'&body='+encodeURIComponent(body)};
}
