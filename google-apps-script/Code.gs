const SPREADSHEET_ID = '1grLxZy5Fh3tejV2DAV4GDJ2jRdSr0U1tjxcJ45n-zk0';
const HEADERS = {
  'Assistants': ['Assistant ID','Name','Employee ID','Status','Updated At'],
  'Call Records': ['Call ID','Assistant ID','Assistant Name','Employee ID','Phone Number','Duration (sec)','Outcome','Call Date','Recording Status','Base Amount','Payable Amount','Notes'],
  'Daily Summary': ['Date','Calls','Duration (sec)','Payable Amount'],
  'Monthly Summary': ['Month','Calls','Duration (sec)','Payable Amount']
};

function doGet() {
  return ContentService.createTextOutput(JSON.stringify({ok:true,service:'Rynpay Sheets webhook'}))
    .setMimeType(ContentService.MimeType.JSON);
}

function doPost(e) {
  try {
    const expected = PropertiesService.getScriptProperties().getProperty('WEBHOOK_SECRET');
    const supplied = e && e.parameter ? e.parameter.key : '';
    if (!expected || supplied !== expected) {
      return json({ok:false,error:'Unauthorized webhook'});
    }
    const payload = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    const ss = SpreadsheetApp.openById(SPREADSHEET_ID);
    ensureSheets_(ss);

    if (payload.event === 'connection_test') {
      return json({ok:true,message:'Connection verified'});
    }
    if (payload.event === 'assistant_created' || payload.event === 'assistant_removed') {
      upsertAssistant_(ss, payload.assistant || {});
      return json({ok:true,event:payload.event});
    }
    if (payload.event === 'call_recorded') {
      appendCall_(ss, payload.call || {}, payload.assistant || {});
      rebuildSummaries_(ss);
      return json({ok:true,event:payload.event});
    }
    return json({ok:false,error:'Unknown event: ' + payload.event});
  } catch (err) {
    console.error(err);
    return json({ok:false,error:String(err && err.message || err)});
  }
}

function json(value) {
  return ContentService.createTextOutput(JSON.stringify(value))
    .setMimeType(ContentService.MimeType.JSON);
}

function ensureSheets_(ss) {
  Object.keys(HEADERS).forEach(name => {
    let sh = ss.getSheetByName(name);
    if (!sh) sh = ss.insertSheet(name);
    if (sh.getLastRow() === 0) sh.appendRow(HEADERS[name]);
  });
}

function upsertAssistant_(ss, assistant) {
  if (!assistant.id) throw new Error('Assistant ID missing');
  const sh = ss.getSheetByName('Assistants');
  const values = sh.getDataRange().getValues();
  const row = [assistant.id, assistant.name || '', assistant.employee_id || '',
    assistant.active === false ? 'Removed / Inactive' : 'Active', new Date()];
  const index = values.findIndex((r,i) => i > 0 && String(r[0]) === String(assistant.id));
  if (index >= 1) sh.getRange(index + 1, 1, 1, row.length).setValues([row]);
  else sh.appendRow(row);
}

function appendCall_(ss, call, assistant) {
  if (!call.id) throw new Error('Call ID missing');
  const sh = ss.getSheetByName('Call Records');
  const values = sh.getDataRange().getValues();
  if (values.slice(1).some(r => String(r[0]) === String(call.id))) return;
  sh.appendRow([
    call.id, call.assistant_id || assistant.id || '', assistant.name || '',
    assistant.employee_id || '', call.phone_number || '', Number(call.duration_seconds || 0),
    call.outcome || '', call.call_date ? new Date(call.call_date) : new Date(),
    call.recording_status || '', Number(call.base_amount || 0),
    Number(call.payable_amount || 0), call.notes || ''
  ]);
}

function rebuildSummaries_(ss) {
  const rows = ss.getSheetByName('Call Records').getDataRange().getValues().slice(1);
  const daily = {}, monthly = {};
  rows.forEach(r => {
    if (!r[7]) return;
    const d = new Date(r[7]);
    if (isNaN(d.getTime())) return;
    const day = Utilities.formatDate(d, Session.getScriptTimeZone(), 'yyyy-MM-dd');
    const month = Utilities.formatDate(d, Session.getScriptTimeZone(), 'yyyy-MM');
    [[daily,day],[monthly,month]].forEach(([bucket,key]) => {
      if (!bucket[key]) bucket[key] = {calls:0,seconds:0,payable:0};
      bucket[key].calls += 1;
      bucket[key].seconds += Number(r[5] || 0);
      bucket[key].payable += Number(r[10] || 0);
    });
  });
  writeSummary_(ss.getSheetByName('Daily Summary'), 'Date', daily);
  writeSummary_(ss.getSheetByName('Monthly Summary'), 'Month', monthly);
}

function writeSummary_(sh, firstHeader, data) {
  const header = [firstHeader,'Calls','Duration (sec)','Payable Amount'];
  sh.clearContents();
  sh.getRange(1,1,1,header.length).setValues([header]);
  const rows = Object.keys(data).sort().map(key => [
    key, data[key].calls, data[key].seconds, Math.round(data[key].payable * 100) / 100
  ]);
  if (rows.length) sh.getRange(2,1,rows.length,4).setValues(rows);
}