import { notFound } from 'next/navigation';
export default function MobileReview(){
 if(process.env.NODE_ENV!=='development')notFound();
 return <main style={{padding:25,display:'flex',justifyContent:'center',background:'#e5e9dc',minHeight:'100vh'}}><iframe title="WBOS at a 390 pixel mobile width" src="/login" style={{width:390,height:844,maxWidth:'100%',border:'1px solid #b7c1a9',borderRadius:20,background:'#fbfbf6'}}/></main>;
}
