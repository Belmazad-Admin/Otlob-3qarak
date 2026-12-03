export const propertyTypes=['apartment','villa','chalet','office','retail','land','building','warehouse','factory','commercial','school','hotel','other'];
export const areas=['zayed','newcairo','october','maadi','heliopolis','alex','coast','capital','gamalon','nasrcity','dokki','tenthramadan'];
// Whole governorates a buyer can ask for ("anywhere in Cairo"), most asked first; every one exists in HubSpot's
// preferred_locations. Sellers still pick a city or area (`areas`).
export const governorateKeys=['gov_cairo','gov_giza','gov_alexandria','gov_sharkia','gov_qaliubiya','gov_matrouh','gov_redsea','gov_southsinai','gov_suez','gov_ismailia','gov_portsaid','gov_damietta','gov_dakahlia','gov_beheira','gov_gharbiya','gov_menofia','gov_kafralsheikh','gov_fayoum','gov_benisuef','gov_minya','gov_assiut','gov_sohag','gov_qena','gov_luxor','gov_aswan','gov_newvalley','gov_northsinai'];
export const buyerAreas=[...governorateKeys,...areas];
export const features=['finished','sea','parking','compound','ready','installments','corner','road','license','garden'];
// Governorate of each district, so a governorate-level buyer request matches properties inside it.
export const governorates:Record<string,string>={zayed:'giza',october:'giza',gamalon:'giza',hadayekoctober:'giza',dokki:'giza',mohandessin:'giza',haram:'giza',newcairo:'cairo',maadi:'cairo',heliopolis:'cairo',nasrcity:'cairo',zamalek:'cairo',shorouk:'cairo',badr:'cairo',madinaty:'cairo',capital:'cairo',shoubra:'cairo',tenthramadan:'sharkia',belbeis:'sharkia',coast:'matrouh',alex:'alexandria',sokhna:'suez',sahlhasheesh:'redsea',somabay:'redsea',makadi:'redsea',damanhour:'beheira',mansoura:'dakahlia'};
export const locationMatches=(wanted:string[],location:string)=>wanted.includes(location)||wanted.includes('gov_'+governorates[location])||(location==='gamalon'&&wanted.includes('october'));
export const residential=['apartment','villa','chalet'];
// Property types grouped into three categories (wizard chips, photo tiles, colour edges and icons).
export const TYPE_GROUPS=[['groupHome',['apartment','villa','chalet']],['groupBusiness',['office','retail','commercial','building','school','hotel']],['groupLand',['land','warehouse','factory','other']]] as const;
export type TypeGroup=typeof TYPE_GROUPS[number][0];
// Category of a property type (groupHome, groupBusiness or groupLand).
export const catOf=(type:string):TypeGroup=>TYPE_GROUPS.find(([,types])=>(types as readonly string[]).includes(type))?.[0]??'groupLand';
export interface PropertyRequest { intent:'buy'; type:string; locations:string[]; budgetMin:number; budgetMax:number; sizeMin:number; sizeMax:number; bedrooms:number; bathrooms:number; floor:string; features:string[]; notes:string; name:string; phone:string; consent:boolean; broker:boolean; company:string; noBudget?:boolean; noSize?:boolean; }
export const initialRequest:PropertyRequest={intent:'buy',type:'',locations:[],budgetMin:5000000,budgetMax:15000000,sizeMin:150,sizeMax:250,bedrooms:0,bathrooms:0,floor:'',features:[],notes:'',name:'',phone:'',consent:false,broker:false,company:'',noBudget:false,noSize:false};
export const validation={phone:/^(?:\+?20|0)?1[0125]\d{8}$/,maxBudget:200000000,minName:2};
// Returns the key of the first problem on a wizard step (a message in src/content.ts), or null. The same check runs
// on the server before a request is sent to HubSpot. WIZARD_FIELD maps each key to the input the wizard highlights.
export function validateStep(s:number,r:PropertyRequest,guest=false):string|null {
 const count=(n:number)=>Number.isFinite(n)&&n>=0;
 if(s===1&&!r.type)return 'typeError';
 if(s===2&&!r.locations.length)return 'locationError';
 // noBudget: the buyer has no fixed budget (shown as "Open budget"); budgetMin/budgetMax are then 0.
 if(s===3&&!r.noBudget){if(!(r.budgetMin>0))return 'budgetMinError';if(!(r.budgetMax>=r.budgetMin))return 'budgetError';}
 // noSize: any size is fine (shown as "Not specified"); sizeMin/sizeMax are then 0.
 if(s===4){if(!r.noSize){if(!(r.sizeMin>0)||!Number.isFinite(r.sizeMin))return 'sizeMinError';if(!Number.isFinite(r.sizeMax)||!(r.sizeMax>=r.sizeMin))return 'sizeMaxError';}
  if(!count(r.bedrooms))return 'bedroomsError';if(!count(r.bathrooms))return 'bathroomsError';}
 // Guests (not signed in) type their name and mobile on the contact step; signed-in buyers send their account's.
 if(s===6&&guest){if(r.name.trim().length<validation.minName)return 'nameError';if(!validation.phone.test(r.phone.replace(/[٠-٩]/g,d=>String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace(/[s-]/g,'')))return 'mobileError';if(r.broker&&r.company.trim().length<2)return 'companyError';}
 if(s===6&&!r.consent)return 'consentError';
 return null;
}
export const WIZARD_FIELD:Record<string,string>={typeError:'w-type',locationError:'w-areas',budgetMinError:'w-budget-min',budgetError:'w-budget-max',sizeMinError:'w-size-min',sizeMaxError:'w-size-max',bedroomsError:'w-bedrooms',bathroomsError:'w-bathrooms',consentError:'w-consent',nameError:'w-name',mobileError:'w-phone',companyError:'w-company'};
// Name, mobile and broker details: typed on step 6 by guests; for signed-in buyers they come from the account on the server.
// A public buyer request. Live HubSpot posts set `live`; 0 for size or max budget means "not specified" / "no upper limit".
export interface Demand {id:string;type:string;locations:string[];min:number;max:number;sizeMin:number;sizeMax:number;features:string[];matches?:number;posted:string;note:string;bedrooms?:number;bathrooms?:number;approx?:boolean;band?:string;createdAt?:string;updatedAt?:string;live?:boolean;}
export const requests:Demand[]=[
{id:'BM-26041',type:'land',locations:['zayed'],min:50000000,max:70000000,sizeMin:4000,sizeMax:5000,features:['road','license'],matches:12,posted:'posted1',note:'note1'},
{id:'BM-26040',type:'villa',locations:['newcairo'],min:18000000,max:25000000,sizeMin:350,sizeMax:500,features:['garden','compound','finished'],matches:8,posted:'posted2',note:'note2',bedrooms:4,bathrooms:3},
{id:'BM-26039',type:'office',locations:['capital','newcairo'],min:6000000,max:10000000,sizeMin:120,sizeMax:200,features:['parking','finished'],matches:6,posted:'posted3',note:'note3'},
{id:'BM-26038',type:'apartment',locations:['maadi'],min:7000000,max:12000000,sizeMin:180,sizeMax:250,features:['finished','parking'],matches:9,posted:'posted4',note:'note4',bedrooms:3,bathrooms:2},
{id:'BM-26037',type:'land',locations:['zayed','october'],min:45000000,max:68000000,sizeMin:3500,sizeMax:4500,features:['license','corner'],matches:5,posted:'posted5',note:'note5'},
{id:'BM-26036',type:'land',locations:['zayed'],min:60000000,max:85000000,sizeMin:4000,sizeMax:6000,features:['road'],matches:4,posted:'posted6',note:'note6'}];
// size: m² (the smallest when the seller gives a range); sizeMax: the largest of that range, 0 for a single size.
export interface SellerProperty {type:string;location:string;size:number;sizeMax?:number;price:number;bedrooms:number;bathrooms:number;features:string[];notes:string;}
export const defaultSeller:SellerProperty={type:'land',location:'zayed',size:4200,price:65000000,bedrooms:0,bathrooms:0,features:['road','license'],notes:''};
export function matchRequests(p:SellerProperty,demand:Demand[]=requests){return demand.map(r=>{const checks={type:r.type===p.type,location:locationMatches(r.locations,p.location),size:!r.sizeMin||(p.size<=r.sizeMax&&(p.sizeMax||p.size)>=r.sizeMin),budget:!p.price||(p.price>=r.min*(r.approx?.85:1)&&(!r.max||p.price<=r.max*(r.approx?1.15:1))),bedrooms:!r.bedrooms||p.bedrooms>=r.bedrooms,bathrooms:!r.bathrooms||p.bathrooms>=r.bathrooms};const fit=r.features.filter(f=>p.features.includes(f)).length/Math.max(1,r.features.length);const score=Math.round(Number(checks.type)*25+Number(checks.location)*25+Number(checks.size)*15+Number(checks.budget)*20+fit*10+Number(checks.bedrooms)*2.5+Number(checks.bathrooms)*2.5);return {request:r,checks,score};}).filter(x=>x.checks.type&&x.checks.location&&x.score>=65).sort((a,b)=>b.score-a.score);}
