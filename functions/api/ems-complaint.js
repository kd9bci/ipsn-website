const counties = new Set(["Adams County", "Allen County", "Bartholomew County", "Benton County", "Blackford County", "Boone County", "Brown County", "Carroll County", "Cass County", "Clark County", "Clay County", "Clinton County", "Crawford County", "Daviess County", "Dearborn County", "Decatur County", "DeKalb County", "Delaware County", "Dubois County", "Elkhart County", "Fayette County", "Floyd County", "Fountain County", "Franklin County", "Fulton County", "Gibson County", "Grant County", "Greene County", "Hamilton County", "Hancock County", "Harrison County", "Hendricks County", "Henry County", "Howard County", "Huntington County", "Jackson County", "Jasper County", "Jay County", "Jefferson County", "Jennings County", "Johnson County", "Knox County", "Kosciusko County", "LaGrange County", "Lake County", "LaPorte County", "Lawrence County", "Madison County", "Marion County", "Marshall County", "Martin County", "Miami County", "Monroe County", "Montgomery County", "Morgan County", "Newton County", "Noble County", "Ohio County", "Orange County", "Owen County", "Parke County", "Perry County", "Pike County", "Porter County", "Posey County", "Pulaski County", "Putnam County", "Randolph County", "Ripley County", "Rush County", "St. Joseph County", "Scott County", "Shelby County", "Spencer County", "Starke County", "Steuben County", "Sullivan County", "Switzerland County", "Tippecanoe County", "Tipton County", "Union County", "Vanderburgh County", "Vermillion County", "Vigo County", "Wabash County", "Warren County", "Warrick County", "Washington County", "Wayne County", "Wells County", "White County", "Whitley County"]);
/* Cloudflare Pages Function. Only non-identifying complaints are permitted.
   No complaint logs or persistent complaint storage; email recipient is fixed. */
const RECIPIENT = 'info@indianapublicintegrity.com';
const HOSTS = new Set(['indianapublicsafety.com','www.indianapublicsafety.com']);
const CATEGORIES = new Set(['Delayed response','No ambulance available','Inadequate level of care','Failure to provide appropriate treatment','Lack of ALS or paramedic availability','Delayed patient transport','Refusal to transport','Unprofessional conduct','Patient safety concerns','Equipment or staffing concerns','Billing concerns','Possible contract noncompliance','Communication or dispatch concerns','Other']);
const CARE = new Set(['','BLS — Basic Life Support','AEMT — Advanced EMT care','ALS — Advanced Life Support','Both BLS and ALS','No EMS care provided','Unknown / unsure']);
const TRANSPORT = new Set(['Yes — by responding EMS agency','Yes — by another EMS agency','Yes — by medical helicopter','Yes — by private vehicle','No — patient declined transport','No — other or unknown reason','Unknown / unsure']);
const respond=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store, private','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'}});
const fail=(status,message)=>respond({ok:false,message},status);
// Return an explicit, non-5xx JSON response for failures in email delivery.
// A 502 can be replaced by Cloudflare's branded HTML error page. Only allow
// known provider error identifiers and numeric codes; never relay raw text,
// complaint fields, request credentials or email-service response bodies.
const SAFE_EMAIL_ERRORS = new Set([
 'email.sending.error.invalid_request_schema',
 'email.sending.error.email.invalid',
 'email.sending.error.email.no_content_length',
 'email.sending.error.email.too_big',
 'email.sending.error.email.recipient_suppressed',
 'email.sending.error.email.sending_disabled',
 'email.sending.error.email.sender_not_configured',
 'email.sending.error.email.account_suspended',
 'email.sending.error.email.recipient_plan_restricted',
 'email.sending.error.email.sending_not_ready'
]);
function emailFailure(code,details=''){
 const reference=code+(details?' / '+details:'');
 console.warn('IPSN email service failure:',reference);
 return respond({ok:false,diagnostic:reference,message:'Email delivery could not be confirmed. Diagnostic: '+reference+'. Please contact IPSN; do not resend repeatedly.'},424);
}
function safeEmailDetails(payload){
 const details=[];
 if(Array.isArray(payload?.errors)){
  for(const error of payload.errors.slice(0,3)){
   if(Number.isInteger(error?.code)&&error.code>=0&&error.code<=999999999)details.push(String(error.code));
   if(SAFE_EMAIL_ERRORS.has(error?.message))details.push(error.message);
  }
 }
 return [...new Set(details)].join(', ');
}
const configured=env=>env.EMS_COMPLAINTS_ENABLED==='true'&&Boolean(env.CF_EMAIL_ACCOUNT_ID&&env.CF_EMAIL_API_TOKEN&&env.CF_EMAIL_FROM&&env.TURNSTILE_SITE_KEY&&env.TURNSTILE_SECRET_KEY);
function today(){
 const p=new Intl.DateTimeFormat('en-US',{timeZone:'America/Indiana/Indianapolis',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());
 const get=t=>p.find(x=>x.type===t).value;
 return get('year')+'-'+get('month')+'-'+get('day');
}
const single=(v,max)=>typeof v==='string'&&v.length<=max&&!/[\x00-\x1f\x7f]/.test(v)?v.trim():null;
const multi=(v,max)=>typeof v==='string'&&v.length<=max&&!/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(v)?v.trim():null;
function validDate(value){
 if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value))return false;
 const parsed=new Date(value+'T00:00:00.000Z');
 return Number.isFinite(parsed.getTime())&&parsed.toISOString().slice(0,10)===value&&value<=(today());
}
// Reject oversized requests before accumulating arbitrarily large bodies.
async function readBody(request){
 const reader=request.body?.getReader();
 if(!reader)throw Error('Missing body');
 const chunks=[];let bytes=0;
 try{
  while(true){const {done,value}=await reader.read();if(done)break;bytes+=value.length;if(bytes>24000){await reader.cancel();throw Error('Oversized');}chunks.push(value);}
 }finally{reader.releaseLock();}
 const combined=new Uint8Array(bytes);let offset=0;for(const c of chunks){combined.set(c,offset);offset+=c.length;}
 return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(combined));
}
export async function onRequest({request,env}){
 const url=new URL(request.url);
 if(url.protocol!=='https:'||!HOSTS.has(url.hostname))return request.method==='GET'?respond({enabled:false}):fail(403,'Submission unavailable.');
 const enabled=configured(env);
 if(request.method==='GET')return respond({enabled:Boolean(enabled),revision:'2026-12-23-email-diagnostics-v2',...(enabled?{sitekey:env.TURNSTILE_SITE_KEY}:{})});
 if(request.method!=='POST')return fail(405,'Method not allowed.');
 if(!enabled)return fail(503,'Online complaint submission is not available yet.');
 if(request.headers.get('Origin')!==url.origin)return fail(403,'Please submit the form from the IPSN website.');
 if(!/^application\/json(?:\s*;|$)/i.test(request.headers.get('Content-Type')||''))return fail(415,'Unsupported submission format.');
 let data;
 try{data=await readBody(request);}catch{return fail(400,'Invalid submission or report too long.');}
 if(!data||typeof data!=='object'||Array.isArray(data))return fail(400,'Invalid submission.');
 const provider=single(data.provider,180), description=multi(data.description,5000), other=single(data.other??'',250);
 const name=data.reporting==='anonymous'?'Anonymous':single(data.reporterName,120);
 const categories=Array.isArray(data.categories)?[...new Set(data.categories)]:[];
 const token=single(data.token,2048);
 if(!['anonymous','named'].includes(data.reporting)||!name||!validDate(data.incidentDate)||!counties.has(data.county)||!provider||!description||other===null||!categories.length||categories.some(c=>!CATEGORIES.has(c))||(categories.includes('Other')&&!other)||!CARE.has(data.care)||!TRANSPORT.has(data.transport)||data.privacy!==true||data.website!==''||!token)return fail(400,'Please complete all required fields, select at least one complaint category, and confirm the privacy warning.');
 // Validate the Turnstile response on the server, including expected host and action.
 try{
  const verification=await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({secret:env.TURNSTILE_SECRET_KEY,response:token})});
  if(!verification.ok)return fail(503,'Security verification is temporarily unavailable.');
  const check=await verification.json();
  if(!check.success||check.hostname!==url.hostname||check.action!=='ems_complaint')return fail(400,'Security check expired or failed. Please complete it again.');
 }catch{return fail(503,'Security verification is temporarily unavailable.');}
 const id='IPSN-EMS-'+crypto.randomUUID().toUpperCase();
 const message=[
  'Indiana Public Safety Network — EMS complaint',
  'Unverified allegation for review; not a regulatory finding.',
  'Complaint ID: '+id,
  'Submitted by: '+name,
  'Submission date (Eastern Indiana): '+today(),
  'Incident date: '+data.incidentDate,
  'County: '+data.county,
  'EMS provider: '+provider,
  'Nature: '+categories.join('; '),
  ...(categories.includes('Other')?['Other concern: '+other]:[]),
  'Level of care: '+(data.care||'Not provided'),
  'Patient transported: '+data.transport,
  'Patient privacy acknowledgment: Confirmed',
  '',
  'Description:',
  description,
  '',
  'Do not publish or forward identifying information. Review and redact if necessary.'
 ].join('\n');
 // Only Cloudflare Email Service receives the report; no mailto, attachments, reply-to or user-supplied recipient.
 try{
  const email=await fetch('https://api.cloudflare.com/client/v4/accounts/'+encodeURIComponent(env.CF_EMAIL_ACCOUNT_ID)+'/email/sending/send',{method:'POST',headers:{Authorization:'Bearer '+env.CF_EMAIL_API_TOKEN,'Content-Type':'application/json'},body:JSON.stringify({to:RECIPIENT,from:env.CF_EMAIL_FROM,subject:'IPSN EMS Complaint — '+data.county+' — '+provider,text:message})});
  let reply;
  try{reply=await email.json();}catch{return emailFailure('EMAIL-NONJSON-'+email.status);}
  if(!email.ok||reply?.success!==true)return emailFailure('EMAIL-HTTP-'+email.status,safeEmailDetails(reply));
  // An API success envelope alone does not mean the recipient was accepted.
  const outcome=reply.result;
  if(Array.isArray(outcome?.suppressed_recipients)&&outcome.suppressed_recipients.length)return emailFailure('EMAIL-SUPPRESSED');
  if(Array.isArray(outcome?.permanent_bounces)&&outcome.permanent_bounces.length)return emailFailure('EMAIL-BOUNCED');
  if(!outcome?.message_id)return emailFailure('EMAIL-MISSING-MESSAGE-ID');
  if(![outcome?.delivered,outcome?.queued].some(list=>Array.isArray(list)&&list.some(address=>String(address).toLowerCase()===RECIPIENT.toLowerCase())))return emailFailure('EMAIL-RECIPIENT-NOT-ACCEPTED');
 }catch{return emailFailure('EMAIL-TRANSPORT');}
 return respond({ok:true,id});
}
