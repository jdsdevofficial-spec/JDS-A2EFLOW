import { NextResponse } from "next/server";
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { signedInUser, serviceDb } from "@/lib/redeem/server";

export const dynamic = "force-dynamic";
export const maxDuration = 20;
const DESTINATION = "https://a2eflow-jdsdev.vercel.app/";
const fail = (error: string, status: number) => NextResponse.json({ error }, { status });

function publicIp(ip: string) {
  if (ip.includes(":")) {
    const v = ip.toLowerCase();
    return !(v === "::1" || v === "::" || v.startsWith("fc") || v.startsWith("fd") || v.startsWith("fe8") || v.startsWith("fe9") || v.startsWith("fea") || v.startsWith("feb") || v.startsWith("::ffff:127.") || v.startsWith("::ffff:10.") || v.startsWith("::ffff:192.168."));
  }
  const p = ip.split(".").map(Number);
  if (p.length !== 4) return false;
  const [a,b] = p;
  return !(a===0 || a===10 || a===127 || a>=224 || (a===169&&b===254) || (a===172&&b>=16&&b<=31) || (a===192&&b===168) || (a===100&&b>=64&&b<=127));
}
async function safePublicUrl(raw: string) {
  let url: URL;
  try { url = new URL(raw); } catch { throw new Error("Enter a valid public URL."); }
  if (!["http:","https:"].includes(url.protocol) || url.username || url.password || !url.hostname || url.hostname.endsWith(".local")) throw new Error("Only public HTTP or HTTPS pages are accepted.");
  const host = url.hostname.replace(/^\[|\]$/g,"");
  if (host === "localhost" || host.endsWith(".localhost")) throw new Error("Private network URLs are not allowed.");
  const version = isIP(host);
  const addresses = version ? [{address:host}] : await lookup(host,{all:true,verbatim:true});
  if (!addresses.length || addresses.some(item => !publicIp(item.address))) throw new Error("The submitted page must resolve only to public IP addresses.");
  url.hash = "";
  return url;
}
async function fetchPublicPage(start: URL) {
  let url = start;
  for (let i=0;i<4;i++) {
    await safePublicUrl(url.toString());
    const response = await fetch(url,{redirect:"manual",signal:AbortSignal.timeout(9000),headers:{"user-agent":"A2EFlow-BacklinkVerifier/1.0","accept":"text/html,application/xhtml+xml"}});
    if ([301,302,303,307,308].includes(response.status)) {
      const location=response.headers.get("location");
      if (!location) throw new Error("The post redirects without a valid destination.");
      url=new URL(location,url);
      continue;
    }
    if (!response.ok) throw new Error("The public post could not be reached.");
    const type=response.headers.get("content-type")||"";
    if (!/text\/html|application\/xhtml\+xml/i.test(type)) throw new Error("The submitted URL must return an HTML page.");
    const declared=Number(response.headers.get("content-length")||0);
    if (declared>1_500_000) throw new Error("The post page is too large to verify.");
    const reader=response.body?.getReader();
    if (!reader) throw new Error("The page did not return readable HTML.");
    const chunks:Uint8Array[]=[]; let size=0;
    while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>1_500_000){await reader.cancel();throw new Error("The post page is too large to verify.");}chunks.push(value);}
    const bytes=new Uint8Array(size);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.byteLength;}
    return new TextDecoder().decode(bytes);
  }
  throw new Error("The post redirected too many times.");
}
function hasBacklink(html:string, pageUrl:URL) {
  const anchors=html.match(/<a\b[^>]*>/gi)||[];
  return anchors.some(tag=>{
    const match=tag.match(/\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i);
    const href=match?.[1]??match?.[2]??match?.[3];
    if(!href)return false;
    try { const url=new URL(href,pageUrl);return ["a2eflow-jdsdev.vercel.app"].includes(url.hostname.toLowerCase()) && ["http:","https:"].includes(url.protocol); } catch{return false;}
  });
}
export async function GET(){
  const user=await signedInUser();if(!user)return fail("Sign in to view campaign submissions.",401);
  const db=serviceDb();
  const [{data:submissions,error},{data:balance}] = await Promise.all([
    db.from("seo_backlink_submissions").select("id,submitted_url,status,reward_credits,verification_note,created_at,checked_at").eq("user_id",user.id).order("created_at",{ascending:false}).limit(50),
    db.from("seo_campaign_credit_balances").select("balance,lifetime_earned").eq("user_id",user.id).maybeSingle()
  ]);
  if(error)return fail("Could not load campaign history.",503);
  return NextResponse.json({submissions:submissions||[],balance:Number(balance?.balance||0),lifetimeEarned:Number(balance?.lifetime_earned||0),rewardCredits:50,cooldownHours:24,destination:DESTINATION});
}
export async function POST(request:Request){
  const user=await signedInUser();if(!user)return fail("Sign in before submitting a backlink.",401);
  let input:any;try{input=await request.json();}catch{return fail("Invalid JSON body.",400);}
  if(typeof input.url!=="string"||input.url.length>2048)return fail("Enter a valid public post URL.",400);
  let url:URL;try{url=await safePublicUrl(input.url.trim());}catch(error:any){return fail(error.message||"Invalid public URL.",400);}
  if(url.hostname.toLowerCase()==="a2eflow-jdsdev.vercel.app")return fail("Submit a page that links to A2EFlow, not the A2EFlow website itself.",400);
  const db=serviceDb();
  const submitted=await db.rpc("submit_seo_backlink",{p_user_id:user.id,p_url:url.toString()});
  if(submitted.error)return fail("Could not register the submission.",503);
  if(!submitted.data?.ok)return NextResponse.json({error:submitted.data?.error||"Submission not accepted.",nextAt:submitted.data?.nextAt},{status:409});
  const id=submitted.data.submissionId as string;
  try{
    const html=await fetchPublicPage(url);
    const valid=hasBacklink(html,url);
    const result=await db.rpc("finish_seo_backlink",{p_submission_id:id,p_approved:valid,p_note:valid?"Clickable A2EFlow backlink verified.":"No clickable A2EFlow backlink was found."});
    if(result.error)throw result.error;
    return NextResponse.json({submissionId:id,status:valid?"approved":"rejected",credits:valid?50:0,message:valid?"Backlink verified. 50 credits added.":"No clickable A2EFlow backlink was found. No credits were awarded."},{status:valid?201:422});
  }catch(error:any){
    await db.rpc("finish_seo_backlink",{p_submission_id:id,p_approved:false,p_note:"Verification failed: "+String(error?.message||"unavailable").slice(0,180)});
    return fail("The public page could not be verified. No credits were awarded.",422);
  }
}
