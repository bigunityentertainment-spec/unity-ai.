// UNITY AI internal sales CRM API. Admin allowlist only; never expose service-role access to browsers.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const ANON = Deno.env.get("SUPABASE_ANON_KEY") ?? Deno.env.get("SUPABASE_PUBLISHABLE_KEY") ?? "";
const SERVICE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const ALLOWLIST = (Deno.env.get("UNITY_PLATFORM_ADMIN_EMAILS") ?? "").split(",").map(x=>x.trim().toLowerCase()).filter(Boolean);
const CORS = {"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, apikey, content-type","Access-Control-Allow-Methods":"GET, POST, PATCH, OPTIONS"};
const json=(data:unknown,status=200)=>new Response(JSON.stringify(data),{status,headers:{...CORS,"Content-Type":"application/json"}});
const str=(v:unknown,max:number)=>typeof v==="string"?v.trim().slice(0,max):"";
async function admin(req:Request){
 const auth=req.headers.get("Authorization")??"";
 if(!auth.startsWith("Bearer "))throw new Error("Sign in first.");
 const res=await fetch(SUPABASE_URL+"/auth/v1/user",{headers:{apikey:ANON,Authorization:auth},signal:AbortSignal.timeout(6000)});
 if(!res.ok)throw new Error("Your session is invalid.");
 const user=await res.json();const email=String(user?.email??"").toLowerCase();
 if(!email||!ALLOWLIST.includes(email))throw new Error("You are not authorized to access the sales CRM.");
 return user;
}
const headers={apikey:SERVICE,Authorization:"Bearer "+SERVICE,"Content-Type":"application/json"};
async function rest(path:string,init:RequestInit={}){
 const res=await fetch(SUPABASE_URL+"/rest/v1/"+path,{...init,headers:{...headers,...(init.headers as Record<string,string>??{})},signal:AbortSignal.timeout(10000)});
 const data=await res.json().catch(()=>null);
 if(!res.ok)throw new Error("Sales CRM database request failed ("+res.status+").");
 return data;
}
const leadFields=["company_name","website_url","country_code","city","industry","contact_name","contact_role","public_contact_email","public_contact_phone","source_url","source_type","status","estimated_monthly_value","currency_code","owner_user_id","next_follow_up_at","notes"];
Deno.serve(async(req:Request)=>{
 if(req.method==="OPTIONS")return new Response("ok",{headers:CORS});
 if(!["GET","POST","PATCH"].includes(req.method))return json({error:"Method not allowed."},405);
 try{
  if(!SUPABASE_URL||!ANON||!SERVICE||!ALLOWLIST.length)return json({error:"Sales CRM is not configured. Add UNITY_PLATFORM_ADMIN_EMAILS to Edge Function secrets."},503);
  const user=await admin(req);
  if(req.method==="GET"){
   const url=new URL(req.url);const status=str(url.searchParams.get("status"),30);const country=str(url.searchParams.get("country"),2).toUpperCase();
   let path="platform_sales_leads?select=*&order=next_follow_up_at.asc.nullslast,created_at.desc&limit=200";
   if(status)path+="&status=eq."+encodeURIComponent(status);
   if(country)path+="&country_code=eq."+encodeURIComponent(country);
   return json({leads:await rest(path)});
  }
  let body:any;try{body=await req.json()}catch{return json({error:"Request must be valid JSON."},400)}
  if(req.method==="POST"){
   const record:any={};
   for(const key of leadFields){if(body?.[key]!==undefined)record[key]=body[key]}
   record.company_name=str(body?.company_name,180);record.country_code=str(body?.country_code,2).toUpperCase();
   record.currency_code=str(body?.currency_code,3).toUpperCase()||"KES";
   record.source_type=str(body?.source_type,30)||"manual";
   if(record.company_name.length<2||!/^[A-Z]{2}$/.test(record.country_code)||!/^[A-Z]{3}$/.test(record.currency_code))return json({error:"Company name, two-letter country code and three-letter currency code are required."},400);
   const created=await rest("platform_sales_leads?select=*",{method:"POST",headers:{Prefer:"return=representation"},body:JSON.stringify(record)});
   const lead=Array.isArray(created)?created[0]:created;
   await rest("platform_sales_activities",{method:"POST",body:JSON.stringify({lead_id:lead.id,activity_type:"research",subject:"Lead created",details:"Lead added to the UNITY AI sales pipeline.",created_by:user.id})});
   return json({lead},201);
  }
  const id=str(body?.id,64);
  if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id))return json({error:"A valid lead ID is required."},400);
  const patch:any={};
  for(const key of leadFields){if(body?.[key]!==undefined)patch[key]=body[key]}
  if(!Object.keys(patch).length)return json({error:"No lead fields were supplied."},400);
  const updated=await rest("platform_sales_leads?id=eq."+encodeURIComponent(id)+"&select=*",{method:"PATCH",headers:{Prefer:"return=representation"},body:JSON.stringify(patch)});
  const lead=Array.isArray(updated)?updated[0]:updated;
  if(!lead)return json({error:"Lead not found."},404);
  await rest("platform_sales_activities",{method:"POST",body:JSON.stringify({lead_id:id,activity_type:"status_change",subject:"Lead updated",details:"Sales record updated by an authorized platform administrator.",created_by:user.id})});
  return json({lead});
 }catch(error){
  const message=error instanceof Error?error.message:"Unexpected error.";
  const denied=message.includes("authorized")||message.includes("Sign in")||message.includes("session");
  return json({error:message},denied?403:500);
 }
});
