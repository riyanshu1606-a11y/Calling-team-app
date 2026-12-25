require('dotenv').config();
const express=require('express'),session=require('express-session'),bcrypt=require('bcryptjs'),{Pool}=require('pg'),path=require('path');
const app=express(),pool=new Pool({connectionString:process.env.DATABASE_URL,ssl:process.env.DATABASE_SSL==='false'?false:{rejectUnauthorized:false}});
app.use(express.json({limit:'100kb'}));
app.use(session({name:'rynpay.sid',secret:process.env.SESSION_SECRET,resave:false,saveUninitialized:false,cookie:{httpOnly:true,sameSite:'lax',secure:process.env.NODE_ENV==='production',maxAge:8*60*60*1000}}));
app.use(express.static(path.join(__dirname)));
const clean=s=>String(s||'').trim();
async function init(){await pool.query(`CREATE TABLE IF NOT EXISTS users(id BIGSERIAL PRIMARY KEY,name TEXT NOT NULL,employee_id TEXT UNIQUE NOT NULL,password_hash TEXT NOT NULL,role TEXT NOT NULL CHECK(role IN ('admin','assistant')),created_at TIMESTAMPTZ DEFAULT NOW())`);
const id=clean(process.env.ADMIN_EMPLOYEE_ID),name=clean(process.env.ADMIN_NAME),pw=process.env.ADMIN_PASSWORD;
if(!id||!name||!pw)throw new Error('Set ADMIN_NAME, ADMIN_EMPLOYEE_ID and ADMIN_PASSWORD in environment');
const exists=await pool.query('SELECT id FROM users WHERE employee_id=$1',[id]);
if(!exists.rowCount){const hash=await bcrypt.hash(pw,12);await pool.query('INSERT INTO users(name,employee_id,password_hash,role) VALUES($1,$2,$3,$4)',[name,id,hash,'admin']);console.log('Initial admin account created:',id)}
}
function auth(req,res,next){if(!req.session.user)return res.status(401).json({error:'Please sign in again'});next()}
function admin(req,res,next){if(req.session.user?.role!=='admin')return res.status(403).json({error:'Admin access required'});next()}
app.post('/api/login',async(req,res)=>{try{const employeeId=clean(req.body.employeeId),password=String(req.body.password||'');if(!employeeId||!password)return res.status(400).json({error:'Employee ID and password required'});const q=await pool.query('SELECT id,name,employee_id,password_hash,role FROM users WHERE employee_id=$1',[employeeId]);const u=q.rows[0];if(!u||!(await bcrypt.compare(password,u.password_hash)))return res.status(401).json({error:'Incorrect Employee ID or password'});req.session.user={id:u.id,name:u.name,employeeId:u.employee_id,role:u.role};res.json({user:req.session.user})}catch(e){console.error(e);res.status(500).json({error:'Server error'})}});
app.get('/api/me',(req,res)=>res.json({user:req.session.user||null}));
app.post('/api/logout',(req,res)=>req.session.destroy(()=>res.json({ok:true})));
app.get('/api/admin/assistants',auth,admin,async(req,res)=>{const q=await pool.query("SELECT name,employee_id AS \"employeeId\" FROM users WHERE role='assistant' ORDER BY created_at DESC");res.json({assistants:q.rows})});
app.post('/api/admin/assistants',auth,admin,async(req,res)=>{try{const name=clean(req.body.name),employeeId=clean(req.body.employeeId),password=String(req.body.password||'');if(!name||!employeeId||password.length<8)return res.status(400).json({error:'Name, Employee ID and password (minimum 8 characters) are required'});const hash=await bcrypt.hash(password,12);await pool.query("INSERT INTO users(name,employee_id,password_hash,role) VALUES($1,$2,$3,'assistant')",[name,employeeId,hash]);res.status(201).json({ok:true})}catch(e){if(e.code==='23505')return res.status(409).json({error:'Employee ID already exists'});console.error(e);res.status(500).json({error:'Could not create account'})}});
const port=process.env.PORT||3000;
init().then(()=>app.listen(port,()=>console.log('Rynpay server listening on',port))).catch(e=>{console.error(e);process.exit(1)});
