import express from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { createClient } from '@supabase/supabase-js';
import WebSocket from 'ws';

const app = express();
app.use(express.json({limit:'1mb'}));
app.use((req,res,next)=>{res.setHeader('Cache-Control','no-store');next();});
const env=process.env;
const supabase=createClient(env.SUPABASE_URL||'',env.SUPABASE_SERVICE_ROLE_KEY||'',{auth:{persistSession:false,autoRefreshToken:false},realtime:{transport:WebSocket}});
const secret=env.SESSION_SECRET||'';
const clean=v=>String(v??'').trim();
const money=n=>Math.round(Number(n||0)*100)/100;
const cookieOpts={httpOnly:true,sameSite:'lax',secure:true,path:'/',maxAge:8*60*60*1000};
function issue(user){return jwt.sign({sub:user.id,name:user.name,employeeId:user.employee_id,role:user.role},secret,{expiresIn:'8h'});}
function auth(req,res,next){
  try{if(!secret)throw Error('SESSION_SECRET missing');const token=(req.headers.cookie||'').split(';').map(x=>x.trim()).find(x=>x.startsWith('rynpay.sid='))?.slice(11);if(!token)throw Error('Sign in required');req.user=jwt.verify(decodeURIComponent(token),secret);next();}
  catch{return res.status(401).json({error:'Please sign in again'});}
}
const admin=(req,res,next)=>req.user?.role==='admin'?next():res.status(403).json({error:'Admin access required'});
async function db(q){const {data,error}=await q;if(error)throw error;return data;}
async function audit(userId,action,details={}){await supabase.from('audit_logs').insert({actor_id:userId,action,details});}
async function notifyIntegrations(payload){
  if(!env.SHEETS_WEBHOOK_URL||!env.SHEETS_WEBHOOK_SECRET){
    console.warn('Sheets sync skipped: SHEETS_WEBHOOK_URL or SHEETS_WEBHOOK_SECRET is missing');
    return {ok:false,error:'Sheets webhook URL/secret missing in EdgeOne'};
  }
  try{
    const url=new URL(env.SHEETS_WEBHOOK_URL);
    url.searchParams.set('key',env.SHEETS_WEBHOOK_SECRET);
    const response=await fetch(url.toString(),{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(payload)});
    const body=await response.text();
    if(!response.ok)throw Error('Webhook HTTP '+response.status+': '+body.slice(0,250));
    let parsed={};try{parsed=JSON.parse(body)}catch{}
    if(parsed.ok===false)throw Error(parsed.error||'Google Apps Script rejected the payload');
    console.info('Sheets sync success:',payload.event);
    return {ok:true};
  }catch(e){
    console.error('Sheets webhook failed:',e.message);
    return {ok:false,error:e.message};
  }
}
app.get('/health',(req,res)=>res.json({ok:true,service:'Rynpay Calling Management'}));
app.post('/admin/integrations/sheets/test',auth,admin,async(req,res)=>{const result=await notifyIntegrations({event:'connection_test',at:new Date().toISOString()});res.status(result.ok?200:503).json(result);});

app.get('/me',auth,(req,res)=>res.json({user:{id:req.user.sub,name:req.user.name,employeeId:req.user.employeeId,role:req.user.role}}));
app.post('/login',async(req,res)=>{
 try{
  if(!env.SUPABASE_URL||!env.SUPABASE_SERVICE_ROLE_KEY||!secret)return res.status(503).json({error:'Backend setup incomplete: check SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY and SESSION_SECRET in EdgeOne.'});
  const employeeId=clean(req.body?.employeeId),password=String(req.body?.password||'');
  if(!employeeId||!password)return res.status(400).json({error:'Employee ID and password are required.'});
  let u=await db(supabase.from('users').select('id,name,employee_id,password_hash,role,active').eq('employee_id',employeeId).maybeSingle());
  const bootstrapId=clean(env.ADMIN_EMPLOYEE_ID),bootstrapPassword=String(env.ADMIN_PASSWORD||'');
  if(!u&&bootstrapId&&bootstrapPassword&&employeeId===bootstrapId&&password===bootstrapPassword){
   const hash=await bcrypt.hash(password,12);
   try{
    u=await db(supabase.from('users').insert({name:clean(env.ADMIN_NAME)||'Pikachu',employee_id:bootstrapId,password_hash:hash,role:'admin',active:true}).select('id,name,employee_id,password_hash,role,active').single());
   }catch(insertError){
    if(insertError.code!=='23505')throw insertError;
    u=await db(supabase.from('users').select('id,name,employee_id,password_hash,role,active').eq('employee_id',employeeId).single());
   }
  }
  if(!u&&(!bootstrapId||!bootstrapPassword))return res.status(503).json({error:'Admin account is not initialized. Set ADMIN_EMPLOYEE_ID and ADMIN_PASSWORD in EdgeOne environment variables, then redeploy.'});
  if(!u||u.active===false||!u.password_hash||!(await bcrypt.compare(password,u.password_hash)))return res.status(401).json({error:'Incorrect Employee ID or password, or account is inactive.'});
  res.cookie('rynpay.sid',issue(u),cookieOpts);
  res.json({user:{id:u.id,name:u.name,employeeId:u.employee_id,role:u.role}});
 }catch(e){console.error('Login error:',e);res.status(500).json({error:'Login failed: '+(e.message||'database or server error')});}
});
app.post('/logout',(req,res)=>{res.clearCookie('rynpay.sid',{httpOnly:true,sameSite:'lax',secure:true,path:'/'});res.json({ok:true});});
app.get('/admin/assistants',auth,admin,async(req,res)=>{try{const rows=await db(supabase.from('users').select('id,name,employee_id,active,created_at').eq('role','assistant').order('created_at',{ascending:false}));res.json({assistants:rows});}catch(e){res.status(500).json({error:e.message});}});
app.get('/admin/assistants/:id/details',auth,admin,async(req,res)=>{
 try{
  const assistant=await db(supabase.from('users').select('id,name,employee_id,active,created_at').eq('id',req.params.id).eq('role','assistant').single());
  const calls=await db(supabase.from('call_records').select('id,phone_number,duration_seconds,outcome,notes,call_date,recording_status,base_amount,payable_amount').eq('assistant_id',assistant.id).order('call_date',{ascending:false}).limit(5000));
  res.json({assistant,calls});
 }catch(e){res.status(500).json({error:e.message});}
});
app.post('/admin/assistants',auth,admin,async(req,res)=>{try{const name=clean(req.body.name),employeeId=clean(req.body.employeeId),password=String(req.body.password||'');if(!name||!employeeId||password.length<8)return res.status(400).json({error:'Name, Employee ID and password (8+ characters) required'});const password_hash=await bcrypt.hash(password,12);const row=await db(supabase.from('users').insert({name,employee_id:employeeId,password_hash,role:'assistant',active:true}).select('id,name,employee_id,active').single());await audit(req.user.sub,'assistant_created',{assistant_id:row.id});const sheets=await notifyIntegrations({event:'assistant_created',assistant:row});res.status(201).json({assistant:row,sheets});}catch(e){res.status(e.code==='23505'?409:500).json({error:e.code==='23505'?'Employee ID already exists':e.message});}});
app.patch('/admin/assistants/:id',auth,admin,async(req,res)=>{try{const active=!!req.body.active;const row=await db(supabase.from('users').update({active}).eq('id',req.params.id).eq('role','assistant').select('id,name,employee_id,active').single());await audit(req.user.sub,'assistant_status_changed',{assistant_id:row.id,active});res.json({assistant:row});}catch(e){res.status(500).json({error:e.message});}});
app.delete('/admin/assistants/:id',auth,admin,async(req,res)=>{try{
 const row=await db(supabase.from('users').update({active:false}).eq('id',req.params.id).eq('role','assistant').select('id,name,employee_id,active').single());
 await db(supabase.from('call_number_pool').update({status:'pending',assigned_assistant_id:null,assigned_at:null,updated_at:new Date().toISOString()}).eq('assigned_assistant_id',row.id).eq('status','assigned'));
 await audit(req.user.sub,'assistant_removed',{assistant_id:row.id,history_preserved:true});
 const sheets=await notifyIntegrations({event:'assistant_removed',assistant:row});
 res.json({assistant:row,historyPreserved:true,sheets});
}catch(e){res.status(500).json({error:e.message});}});
async function getRate(seconds){const rules=await db(supabase.from('rate_rules').select('*').order('min_seconds'));return rules.find(r=>seconds>=r.min_seconds&&(r.max_seconds==null||seconds<=r.max_seconds))?.amount??0;}

app.get('/admin/numbers',auth,admin,async(req,res)=>{try{
 const rows=await db(supabase.from('call_number_pool').select('id,phone_number,status,assigned_assistant_id,last_assistant_id,attempt_count,created_at,assigned_at,completed_at,users:users!call_number_pool_assigned_assistant_id_fkey(name,employee_id)').order('created_at',{ascending:true}).limit(5000));
 const summary=rows.reduce((a,n)=>(a[n.status]=(a[n.status]||0)+1,a),{pending:0,assigned:0,completed:0,do_not_call:0});
 res.json({numbers:rows,summary});
}catch(e){res.status(500).json({error:e.message});}});
app.post('/admin/numbers',auth,admin,async(req,res)=>{try{
 if(req.body?.consentConfirmed!==true)return res.status(400).json({error:'Confirm that these contacts have consented to be called.'});
 const raw=String(req.body.numbers||'').split(/[,;]+/).flatMap(x=>x.split(String.fromCharCode(10))).map(x=>clean(x).replace(/[^+0-9]/g,'')).filter(Boolean);
 const unique=[...new Set(raw)];
 if(!unique.length)return res.status(400).json({error:'Enter at least one phone number.'});
 if(unique.length>1000)return res.status(400).json({error:'Add up to 1000 numbers per upload.'});
 const existing=await db(supabase.from('call_number_pool').select('phone_number').in('phone_number',unique));
 const seen=new Set(existing.map(x=>x.phone_number));
 const fresh=unique.filter(x=>!seen.has(x));
 if(fresh.length){const rows=fresh.map(phone_number=>({phone_number}));await db(supabase.from('call_number_pool').insert(rows));}
 await audit(req.user.sub,'call_numbers_imported',{added:fresh.length,duplicates:unique.length-fresh.length});
 res.status(201).json({added:fresh.length,duplicates:unique.length-fresh.length});
}catch(e){res.status(500).json({error:e.message});}});
app.post('/numbers/next',auth,async(req,res)=>{try{
 if(req.user.role!=='assistant')return res.status(403).json({error:'Assistant access required'});
 const rows=await db(supabase.rpc('claim_next_call_number',{p_assistant_id:req.user.sub}));
 res.json({number:rows?.[0]||null});
}catch(e){res.status(500).json({error:e.message});}});

app.get('/calls',auth,async(req,res)=>{try{let q=supabase.from('call_records').select('*,users!call_records_assistant_id_fkey(name,employee_id)').order('call_date',{ascending:false}).limit(250);if(req.user.role==='assistant')q=q.eq('assistant_id',req.user.sub);else if(req.query.assistantId)q=q.eq('assistant_id',req.query.assistantId);const calls=await db(q);res.json({calls});}catch(e){res.status(500).json({error:e.message});}});
app.post('/calls',auth,async(req,res)=>{try{const phone_number=clean(req.body.phone_number),duration_seconds=Math.max(0,Math.floor(Number(req.body.duration_seconds||0))),outcome=clean(req.body.outcome)||'successful',notes=clean(req.body.notes).slice(0,1000);if(!phone_number||!Number.isFinite(duration_seconds))return res.status(400).json({error:'Phone number and a valid duration (0 or more) are required'});if(!['successful','unsuccessful','no_answer'].includes(outcome))return res.status(400).json({error:'Invalid call outcome'});const poolId=clean(req.body.poolId);if(!poolId)return res.status(400).json({error:'Get a number from the central pool before saving a call.'});if(poolId){const pool=await db(supabase.from('call_number_pool').select('id,phone_number,status,assigned_assistant_id').eq('id',poolId).single());if(pool.status!=='assigned'||pool.assigned_assistant_id!==req.user.sub||pool.phone_number!==phone_number)return res.status(409).json({error:'This number is not currently assigned to your account.'});}const base_amount=duration_seconds>0?money(await getRate(duration_seconds)):0;const row=await db(supabase.from('call_records').insert({assistant_id:req.user.sub,phone_number,duration_seconds,outcome,notes,number_pool_id:poolId||null,call_date:req.body.call_date||new Date().toISOString(),recording_status:'missing',base_amount,payable_amount:money(base_amount*.5)}).select('*').single());if(poolId){await db(supabase.from('call_number_pool').update(duration_seconds>=1?{status:'completed',assigned_assistant_id:null,completed_at:new Date().toISOString(),updated_at:new Date().toISOString()}:{status:'pending',assigned_assistant_id:null,last_assistant_id:req.user.sub,assigned_at:null,updated_at:new Date().toISOString()}).eq('id',poolId));}const sheets=await notifyIntegrations({event:'call_recorded',call:row,assistant:{id:req.user.sub,name:req.user.name,employee_id:req.user.employeeId}});res.status(201).json({call:row,sheets,numberStatus:poolId?(duration_seconds>=1?'completed':'retry_pending'):null});}catch(e){res.status(500).json({error:e.message});}});
app.post('/recordings/upload-url',auth,async(req,res)=>{try{const call=await db(supabase.from('call_records').select('id,assistant_id,recording_status').eq('id',req.body.callId).single());if(req.user.role!=='admin'&&call.assistant_id!==req.user.sub)return res.status(403).json({error:'Not your call'});const ext=String(req.body.extension||'m4a').toLowerCase().replace(/[^a-z0-9]/g,'').slice(0,6)||'m4a';const path=`${call.assistant_id}/${call.id}/recording.${ext}`;const {data,error}=await supabase.storage.from('call-recordings').createSignedUploadUrl(path,{upsert:true});if(error)throw error;res.json({path,token:data.token,signedUrl:data.signedUrl});}catch(e){res.status(500).json({error:e.message});}});
app.post('/recordings/confirm',auth,async(req,res)=>{try{const call=await db(supabase.from('call_records').select('*').eq('id',req.body.callId).single());if(req.user.role!=='admin'&&call.assistant_id!==req.user.sub)return res.status(403).json({error:'Not your call'});const {data:files,error}=await supabase.storage.from('call-recordings').list(call.assistant_id+'/'+call.id);if(error)throw error;if(!files?.length)return res.status(400).json({error:'Recording file not found in storage'});const recording_path=call.assistant_id+'/'+call.id+'/'+files[0].name;const recordingDuration=Math.max(0,Math.floor(Number(req.body.recordingDurationSeconds||0)));if(!recordingDuration)return res.status(400).json({error:'A valid recording duration is required'});const durationDifference=Math.abs(recordingDuration-Number(call.duration_seconds||0));const durationMatch=durationDifference<=5;const pointsPercent=durationMatch?100:50;const updated=await db(supabase.from('call_records').update({recording_path,recording_status:'pending',recording_duration_seconds:recordingDuration,duration_match:durationMatch,points_percent:pointsPercent,payable_amount:money(Number(call.base_amount||0)*pointsPercent/100)}).eq('id',call.id).select('*').single());await audit(req.user.sub,'recording_uploaded',{call_id:call.id});const telegram=await sendTelegram(recording_path,updated);res.json({call:updated,telegram});}catch(e){res.status(500).json({error:e.message});}});
async function sendTelegram(path,call){
 if(!env.TELEGRAM_BOT_TOKEN||!env.TELEGRAM_CHAT_ID){
  console.warn('Telegram delivery skipped: TELEGRAM_BOT_TOKEN or TELEGRAM_CHAT_ID is missing');
  return {ok:false,configured:false,error:'Set TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID in EdgeOne environment variables.'};
 }
 try{
  const {data,error}=await supabase.storage.from('call-recordings').createSignedUrl(path,3600);
  if(error)throw error;
  const fileResponse=await fetch(data.signedUrl);
  if(!fileResponse.ok)throw Error('Could not download recording from secure storage: HTTP '+fileResponse.status);
  const fileBytes=await fileResponse.arrayBuffer();
  if(fileBytes.byteLength>50*1024*1024)throw Error('Recording exceeds Telegram Bot API 50 MB upload limit.');
  const filename=String(path.split('/').pop()||'call-recording.m4a').replace(/[^a-zA-Z0-9._-]/g,'_');
  const form=new FormData();
  form.set('chat_id',env.TELEGRAM_CHAT_ID);
  form.set('document',new Blob([fileBytes],{type:'application/octet-stream'}),filename);
  form.set('caption','CALL RECORDING\\nNumber: '+String(call.phone_number||'')+'\\nCall duration: '+Number(call.duration_seconds||0)+' sec\\nRecording duration: '+Number(call.recording_duration_seconds||0)+' sec\\nAssistant ID: '+String(call.assistant_id||''));
  const response=await fetch('https://api.telegram.org/bot'+env.TELEGRAM_BOT_TOKEN+'/sendDocument',{method:'POST',body:form});
  const result=await response.json().catch(()=>({ok:false,description:'Telegram returned an invalid response'}));
  if(!response.ok||!result.ok)throw Error(result.description||'Telegram rejected the recording (HTTP '+response.status+')');
  console.info('Telegram recording delivered:',call.id,'message',result.result?.message_id);
  return {ok:true,messageId:result.result?.message_id};
 }catch(e){
  console.error('Telegram send failed:',e.message);
  return {ok:false,configured:true,error:e.message};
 }
}
app.get('/admin/recordings',auth,admin,async(req,res)=>{try{const rows=await db(supabase.from('call_records').select('*,users:assistant_id(name,employee_id)').eq('recording_status','pending').order('call_date',{ascending:false}));res.json({recordings:rows});}catch(e){res.status(500).json({error:e.message});}});
app.post('/admin/recordings/:id/approve',auth,admin,async(req,res)=>{try{const call=await db(supabase.from('call_records').select('id,base_amount,points_percent').eq('id',req.params.id).single());const pointsPercent=Number(call.points_percent||50);const updated=await db(supabase.from('call_records').update({recording_status:'uploaded',payable_amount:money(Number(call.base_amount||0)*pointsPercent/100)}).eq('id',call.id).select('*').single());await audit(req.user.sub,'recording_approved',{call_id:call.id});res.json({call:updated});}catch(e){res.status(500).json({error:e.message});}});
app.post('/admin/recordings/:id/reject',auth,admin,async(req,res)=>{try{const call=await db(supabase.from('call_records').select('id,base_amount').eq('id',req.params.id).single());const updated=await db(supabase.from('call_records').update({recording_status:'rejected',payable_amount:money(call.base_amount*.5)}).eq('id',call.id).select('*').single());await audit(req.user.sub,'recording_rejected',{call_id:call.id,reason:clean(req.body.reason)});res.json({call:updated});}catch(e){res.status(500).json({error:e.message});}});
app.get('/reports',auth,async(req,res)=>{try{let q=supabase.from('call_records').select('assistant_id,duration_seconds,recording_status,base_amount,payable_amount,call_date,users:assistant_id(name,employee_id)').order('call_date',{ascending:false}).limit(2000);if(req.user.role==='assistant')q=q.eq('assistant_id',req.user.sub);const rows=await db(q);const total=rows.reduce((a,c)=>({calls:a.calls+1,seconds:a.seconds+c.duration_seconds,earnings:a.earnings+Number(c.payable_amount||0),pending:a.pending+(c.recording_status==='pending'?1:0)}),{calls:0,seconds:0,earnings:0,pending:0});res.json({summary:total,rows});}catch(e){res.status(500).json({error:e.message});}});
app.get('/admin/rates',auth,admin,async(req,res)=>{try{res.json({rates:await db(supabase.from('rate_rules').select('*').order('min_seconds'))});}catch(e){res.status(500).json({error:e.message});}});
app.put('/admin/rates',auth,admin,async(req,res)=>{try{const rates=req.body.rates;if(!Array.isArray(rates)||!rates.length)return res.status(400).json({error:'Rates required'});for(const r of rates){if(Number(r.min_seconds)<0||Number(r.amount)<0)return res.status(400).json({error:'Invalid rate'});await db(supabase.from('rate_rules').update({amount:Number(r.amount)}).eq('id',r.id));}res.json({rates:await db(supabase.from('rate_rules').select('*').order('min_seconds'))});}catch(e){res.status(500).json({error:e.message});}});
export default app;
