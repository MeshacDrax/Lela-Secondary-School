import { get, put, list, del } from "@vercel/blob";
import { randomBytes, publicEncrypt, createCipheriv, timingSafeEqual, createHash } from "node:crypto";
import { gzipSync } from "node:zlib";
import type { RequestHandler } from "express";
import { backupText } from "./data/database";

const recipient = `
-----BEGIN PUBLIC KEY-----
MIIBojANBgkqhkiG9w0BAQEFAAOCAY8AMIIBigKCAYEAxLjjbWYgUuyWiUIybF/F
v5QTjL+tUcurN8Sy5MO+k3tnwJK6XeERl5ST9o23jIIe0w/V7IuBrPs93Gh4wyfp
eSoFNN3kO1pS6UT91ZIlwx55RTKAxTtgS4OF7Kdfrt+CJ0hOQpaTub11ZcHsHDb3
7nHmxn7gAo0dZvM03ZM/3Q7kgGy6qWGSd39wuhPLQdV59x6zZSjQt/SJkz08LtCJ
t0YTx0eUOYbKsknUX81BYeHu9TGNPz0yet7EifthEdEpSTPuk6tNUgTIYZjJebGq
wxtSbirA9Q1KJQMkk2FFHME0uRD3oL5rvFyH6/UIt1UntKoLfuf3plq3ObNb0SlZ
mfYEPsv2PQYd6vGVA5cUtkhjvOayi+IjW5UG+QQMg2GRTgiDzGCoWMKaLRksrCoK
mSWziNm6yBN5TrAsPszfsMVATmezXz2FZrl8rpKLoV4kF7ZC2gfygDTx/+6skVxA
0k5B2rNRCZADOo/7tRL9B+1boUkqsjbVj8CaSDHhqrhTAgMBAAE=
-----END PUBLIC KEY-----
`;
const prefix="lela/v1/";
const digest=(b:Buffer|string)=>createHash("sha256").update(b).digest("hex");
function encrypt(payload:string) {
  const key=randomBytes(32), iv=randomBytes(12);
  const cipher=createCipheriv("aes-256-gcm",key,iv);
  const wrapped=publicEncrypt({key:recipient.trim(),oaepHash:"sha256"},key);
  const plain=JSON.stringify({version:1,created:new Date(),sha256:digest(payload),payload});
  const body=Buffer.concat([cipher.update(gzipSync(plain)),cipher.final()]);
  return Buffer.concat([Buffer.from("LELA01"),wrapped,iv,cipher.getAuthTag(),body]);
}

export const backup: RequestHandler = async (req,res)=>{
  res.set("Cache-Control","private, no-store");
  const secret=process.env.CRON_SECRET;
  const actual=Buffer.from(req.headers.authorization??""), expected=Buffer.from("Bearer "+secret);
  if(!secret || req.method!=="GET" || actual.length!==expected.length || !timingSafeEqual(actual,expected)){
    res.sendStatus(401); return;
  }
  const scheduled=req.get("user-agent")==="vercel-cron/1.0";
  const startedAt=new Date().toISOString();
  let step="snapshot";
  try {
    const archive=encrypt(await backupText());
    const path=prefix+new Date().toISOString().replace(/[:.]/g,"-")+"-"+randomBytes(6).toString("hex")+".enc";
    step="upload";
    await put(path,archive,{access:"private",contentType:"application/octet-stream",addRandomSuffix:false,allowOverwrite:false});
    step="verify";
    const saved=await get(path,{access:"private",useCache:false});
    if(saved?.statusCode!==200) throw Error("Unreadable archive");
    const copy=Buffer.from(await new Response(saved.stream).arrayBuffer());
    if(!copy.equals(archive)) throw Error("Archive mismatch");
    step="retention";
    const files=await list({prefix,limit:1000});
    const backups=files.blobs.filter(b=>/^lela\/v1\/\d{4}-\d\d-\d\dT[\d-]+Z-[a-f0-9]{12}\.enc$/.test(b.pathname));
    const cutoff=Date.now()-30*86400000;
    const old=backups.filter(b=>b.uploadedAt.getTime()<cutoff);
    if(old.length && backups.length-old.length>=7) await del(old.map(b=>b.pathname));
    if(scheduled){
      step="receipt";
      await put(receipt,JSON.stringify({startedAt,path,size:copy.length,verifiedAt:new Date().toISOString()}),
        {access:"private",contentType:"application/json",addRandomSuffix:false,allowOverwrite:true});
    }
    console.info("Offsite backup verified",path,digest(copy),scheduled?"scheduled":"manual");
    if(req.query.download==="1") res.type("application/octet-stream").send(copy);
    else res.json({verified:true,path,sha256:digest(copy)});
  } catch(e) {
    console.error("Offsite backup failure",step,e instanceof Error?e.name:"unknown");
    res.status(503).json({verified:false,step});
  }
};

// Only authenticated Vercel cron requests that finished read-back and retention
// advance this marker. Never expose the archive URL, key, hash or contents.
const receipt="lela/monitor/last-scheduled.json";
export const backupStatus:RequestHandler=async (_req,res)=>{
  res.set("Cache-Control","no-store");
  try {
    const saved=await get(receipt,{access:"private",useCache:false});
    if(!saved) {res.json({verified:false,reason:"no scheduled receipt"});return}
    if(saved.statusCode!==200) throw Error();
    const {startedAt,verifiedAt,path,size}=await new Response(saved.stream).json();
    if(typeof path!=="string" || !path.startsWith(prefix) || !(size>418) ||
       !Number.isFinite(Date.parse(startedAt)) || !(Date.parse(verifiedAt)>=Date.parse(startedAt))) throw Error();
    const files=await list({prefix:path,limit:1});
    if(!files.blobs.some(b=>b.pathname===path && b.size===size)) throw Error();
    res.json({verified:true,startedAt,verifiedAt});
  } catch {
    res.status(503).json({verified:false,reason:"unable to confirm archive"});
  }
};
