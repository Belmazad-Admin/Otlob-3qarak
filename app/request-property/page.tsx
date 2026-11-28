import type {Metadata} from 'next';
import Marketplace from '@/src/Marketplace';

type Props={searchParams:Promise<Record<string,string|string[]|undefined>>};

// The seller link (?for=sellers) gets its own tab title and description, also for search engines and link previews.
// The buyer view keeps the site-wide metadata from app/layout.tsx.
export async function generateMetadata({searchParams}:Props):Promise<Metadata>{
 const {for:view}=await searchParams;
 if(view!=='sellers')return {};
 return {title:'لاقي مشتري عقارك | belmazad.com',description:'العقار عندك… والمشتري عندنا. شوف طلبات المشترين الجادين الأقرب لعقارك، وابعت عرضك لفريق بالمزاد.'};
}

// ?for=sellers opens the seller view ("بتبيع"); anything else opens the buyer view.
export default async function Page({searchParams}:Props){
 const {for:view}=await searchParams;
 return <Marketplace initialAudience={view==='sellers'?'seller':'buyer'}/>;
}
