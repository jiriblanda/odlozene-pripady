'use strict';
const {sign}=require('node:crypto');
const TOKEN_URL='https://oauth2.googleapis.com/token';
const SCOPES='https://www.googleapis.com/auth/firebase.database https://www.googleapis.com/auth/userinfo.email';
let token=null, expires=0, pending=null, legacyBlockedUntil=0;
const configured=()=>!!(process.env.FIREBASE_SERVICE_ACCOUNT&&process.env.FIREBASE_DATABASE_URL);
const b64json=x=>Buffer.from(JSON.stringify(x)).toString('base64url');
function failure(message,status){return Object.assign(new Error(message),{status});}
async function accessToken(){
 if(token&&Date.now()<expires-60000)return token;
 if(pending)return pending;
 pending=(async()=>{
  let account;
  try{account=JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT||'');}catch{throw failure('Firebase service account invalid',503);}
  if(account.type!=='service_account'||!account.client_email||!account.private_key)throw failure('Firebase service account incomplete',503);
  const iat=Math.floor(Date.now()/1000);
  const input=b64json({alg:'RS256',typ:'JWT',...(account.private_key_id?{kid:account.private_key_id}:{})})+'.'+b64json({iss:account.client_email,scope:SCOPES,aud:TOKEN_URL,iat,exp:iat+3600});
  const assertion=input+'.'+sign('RSA-SHA256',Buffer.from(input),account.private_key).toString('base64url');
  const response=await fetch(TOKEN_URL,{method:'POST',body:new URLSearchParams({grant_type:'urn:ietf:params:oauth:grant-type:jwt-bearer',assertion}),redirect:'error',signal:AbortSignal.timeout(10000)});
  if(!response.ok)throw failure('Firebase authentication failed: '+response.status,response.status);
  const data=await response.json();
  if(!data.access_token||!Number.isFinite(Number(data.expires_in)))throw failure('Firebase token response invalid',503);
  token=data.access_token;expires=Date.now()+Number(data.expires_in)*1000;return token;
 })();
 try{return await pending;}finally{pending=null;}
}
function base(){
 const u=new URL(process.env.FIREBASE_DATABASE_URL);
 if(u.protocol!=='https:'||!/(^|\.)(firebaseio\.com|firebasedatabase\.app)$/.test(u.hostname)||u.username||u.password||u.port||u.pathname!=='/'||u.search||u.hash)throw failure('Firebase database URL invalid',503);
 return u.origin;
}
const encode=s=>s.replace(/~/g,'~7E').replace(/\./g,'~2E');
const decode=s=>s.replace(/~2E/g,'.').replace(/~7E/g,'~');
function location(path){
 const parts=path.split('/');
 if(parts.some(p=>!p||!/^[a-zA-Z0-9._~-]+$/.test(p)))throw failure('Invalid storage path',400);
 return base()+'/game-v1/'+parts.map(encode).join('/')+'.json';
}
async function request(path,{method='GET',headers={},body,shallow=false}={}){
 const url=location(path)+(shallow?'?shallow=true':'');
 const auth=await accessToken();
 const response=await fetch(url,{method,headers:{Authorization:'Bearer '+auth,...headers},body,redirect:'error',signal:AbortSignal.timeout(10000)});
 if(response.status===401){token=null;expires=0;}
 if(!response.ok)throw failure('Firebase storage request failed: '+response.status,response.status);
 return response;
}
async function read(path){
 const r=await request(path,{headers:{'X-Firebase-ETag':'true'}});
 const value=await r.json(),etag=r.headers.get('etag');
 if(!etag)throw failure('Firebase storage ETag missing',503);
 return {value,etag};
}
function unpack(record,etag){
 if(!record||!['text','base64'].includes(record.format)||typeof record.data!=='string')throw failure('Firebase storage record invalid',503);
 const data=record.format==='base64'?Buffer.from(record.data,'base64'):record.data;
 return {stream:new Response(data).body,blob:{etag}};
}
async function put(path,data,opts={}){
 const binary=Buffer.isBuffer(data)||data instanceof Uint8Array;
 const record={format:binary?'base64':'text',data:binary?Buffer.from(data).toString('base64'):String(data)};
 let etag=opts.ifMatch;
 if(!etag&&!opts.allowOverwrite){
  const existing=await read(path);
  if(existing.value!==null)throw failure('Storage record already exists',412);
  etag=existing.etag;
 }
 await request(path,{method:'PUT',headers:{'Content-Type':'application/json',...(etag?{'if-match':etag}:{})},body:JSON.stringify(record)});
 return {pathname:path};
}
async function get(path){
 const current=await read(path);
 if(current.value!==null)return unpack(current.value,current.etag);
 // Only import existing office/case roots on demand. New auxiliary records never depend on Blob.
 if(!/^(office|campaign)\/[a-f0-9]{32}\.json$/.test(path)||!process.env.BLOB_READ_WRITE_TOKEN)return null;
 if(Date.now()<legacyBlockedUntil)throw failure('Legacy Blob temporarily unavailable',503);
 let previous;
 try{
  const blob=await import('@vercel/blob');
  previous=await blob.get(path,{access:'private',useCache:false});
 }catch(e){
  if(e?.status===403||/403|forbidden|suspend|quota|limit/i.test(String(e?.message||''))){legacyBlockedUntil=Date.now()+300000;throw failure('Legacy Blob temporarily unavailable',503);}
  throw e;
 }
 if(!previous?.stream)return null;
 const json=await new Response(previous.stream).text();
 JSON.parse(json);
 try{await put(path,json,{ifMatch:current.etag});}catch(e){if(e.status!==412)throw e;}
 const copied=await read(path);
 if(copied.value===null)throw failure('Legacy import not confirmed',503);
 return unpack(copied.value,copied.etag);
}
async function list({prefix,limit=100}={}){
 const end=prefix.lastIndexOf('/');
 if(end<0)throw failure('Invalid listing prefix',400);
 const parent=prefix.slice(0,end),start=prefix.slice(end+1);
 const r=await request(parent,{shallow:true}),keys=await r.json();
 return {blobs:Object.keys(keys||{}).map(decode).filter(k=>k.startsWith(start)).sort().slice(0,limit).map(k=>({pathname:parent+'/'+k}))};
}
async function health(){await read('health/check');return true;}
module.exports={configured,get,put,list,health};
