"use client";
import { useEffect,useId,useMemo,useRef,useState } from "react";
import { ChevronDown,Search,Users } from "lucide-react";
import { Avatar } from "../shared";
import { Button } from "../ui/button";
import { useCopy } from "@/lib/i18n";
import { useCommunity } from "@/stores/community";
import { canReadPollVoters,pollStatistics } from "@/features/poll-statistics";
import { pollResultsService,type PollResultsSummary,type PollVoter } from "@/services/poll-results.service";
import type { Poll,PollOption } from "@/types";
import styles from "../admin/poll-vote-results.module.css";

function OptionVoters({pollId,option,participants,revision,search}:{pollId:string;option:PollOption&{voteCount:number};participants:number;revision:string;search:string}) {
 const {t,locale}=useCopy(),id=useId();
 const [open,setOpen]=useState(false);
 const [view,setView]=useState<{key:string;rows:PollVoter[];total:number;next:string|null;loading:boolean;error:boolean}>({key:"",rows:[],total:0,next:null,loading:false,error:false});
 const more=useRef(()=>{}),retry=useRef(()=>{});
 const key=JSON.stringify([pollId,option.id,revision,search]);
 useEffect(()=>{
  if(!open)return;
  let active=true,busy=false,rows:PollVoter[]=[],flight:AbortController|undefined;
  const load=async(cursor?:string)=>{
   if(busy)return;busy=true;flight?.abort();const controller=new AbortController();flight=controller;
   setView({key,rows:cursor?rows:[],total:0,next:null,loading:true,error:false});
   try{
    const page=await pollResultsService.voters(pollId,option.id,search,cursor,controller.signal);
    if(!active||controller.signal.aborted)return;
    rows=[...new Map([...(cursor?rows:[]),...page.items].map(row=>[row.user.id,row])).values()];
    setView({key,rows,total:page.total,next:page.nextCursor??null,loading:false,error:false});
    more.current=()=>{if(page.nextCursor)void load(page.nextCursor);};
   }catch{if(active&&!controller.signal.aborted)setView({key,rows:[],total:0,next:null,loading:false,error:true});}
   finally{busy=false;}
  };
  retry.current=()=>{void load();};const timer=setTimeout(()=>{void load();},100);
  return()=>{active=false;clearTimeout(timer);flight?.abort();};
 },[open,key,pollId,option.id,search]);
 const current=view.key===key?view:{rows:[],total:0,next:null,loading:true,error:false};
 const percent=participants?Math.round(option.voteCount/participants*100):0;
 return <section className={styles.section}>
  <h4><button className={styles.accordion} type="button" aria-expanded={open} aria-controls={id} onClick={()=>setOpen(value=>!value)}><span>{option.label}</span><span className="badge">{option.voteCount} · {percent}%</span><ChevronDown size={17} className={open?styles.expanded:undefined}/></button></h4>
  {option.startsAt&&<p className="small muted">
   {new Date(option.startsAt).toLocaleString(locale,{timeZone:"Africa/Tunis",dateStyle:"medium",timeStyle:"short"})}
   {option.endsAt&&<> – {new Date(option.endsAt).toLocaleTimeString(locale,{timeZone:"Africa/Tunis",hour:"2-digit",minute:"2-digit"})}</>}
  </p>}
  {open&&<div id={id}>
   {current.loading&&<p className="small muted" role="status">{t("Chargement…")}</p>}
   {current.error&&<div role="alert"><p>{t("Impossible de charger les votes.")}</p><Button size="sm" variant="secondary" onClick={()=>retry.current()}>{t("Réessayer")}</Button></div>}
   {!current.loading&&!current.error&&!current.rows.length&&<p className="small muted">{t(search?"Aucun votant ne correspond à cette recherche.":"Aucun vote pour ce choix.")}</p>}
   {!!current.rows.length&&<><ul className={styles.list} aria-label={t("Votants pour {choice}",{choice:option.label})}>{current.rows.map(row=><li key={row.user.id} className={styles.person}><Avatar user={row.user} size="small-avatar"/><div><strong>{row.user.firstName} {row.user.lastName}</strong>{row.createdAt&&<span>{t("Participation du {date}",{date:new Date(row.createdAt).toLocaleString(locale,{timeZone:"Africa/Tunis",dateStyle:"short",timeStyle:"short"})})}</span>}</div></li>)}</ul><p className="small muted">{t("{loaded} sur {total} votants",{loaded:current.rows.length,total:current.total})}</p></>}
   {current.next&&<Button size="sm" variant="secondary" disabled={current.loading} onClick={()=>more.current()}>{t("Charger plus")}</Button>}
  </div>}
 </section>;
}
export function PollResultsPanel({poll}:{poll:Poll}) {
 const {t}=useCopy(),store=useCommunity(),user=store.users.find(user=>user.id===store.session?.userId);
 const current=store.polls.find(item=>item.id===poll.id)??poll;
 const allowed=canReadPollVoters(current,user);
 const revision=JSON.stringify([current.id,current.status,current.options,current.votes,current.participantCount,current.responseCount]);
 const [view,setView]=useState<{identity:string;key:string;data?:PollResultsSummary;loading:boolean;error:boolean}>({identity:"",key:"",loading:true,error:false});
 const [draft,setDraft]=useState(""),[search,setSearch]=useState(""),[version,setVersion]=useState(0);
 const identity=JSON.stringify([current.id,user?.id]);
 const key=JSON.stringify([identity,revision,version]);
 useEffect(()=>{const timer=setTimeout(()=>setSearch(draft.trim()),250);return()=>clearTimeout(timer);},[draft]);
 useEffect(()=>{
  if(!allowed)return;
  const controller=new AbortController(),timer=setTimeout(()=>{
   setView(previous=>({identity,key,data:previous.identity===identity?previous.data:undefined,loading:true,error:false}));
   pollResultsService.summary(current.id,controller.signal).then(data=>{if(!controller.signal.aborted)setView({identity,key,data,loading:false,error:false});}).catch(()=>{if(!controller.signal.aborted)setView({identity,key,loading:false,error:true});});
  },100);
  return()=>{clearTimeout(timer);controller.abort();};
 },[current.id,allowed,key,identity]);
 const data=view.identity===identity?view.data:undefined,loading=view.key!==key||view.loading;
 const stats=useMemo(()=>pollStatistics(current),[current]);
 if(!allowed)return <p role="alert">{t("Résultats nominatifs réservés au créateur et aux administrateurs.")}</p>;
 return <div className={styles.results} aria-busy={loading}><h3>{current.question}</h3>
  <p className={styles.summary}><Users size={17}/>{t("{count} participants uniques",{count:stats.participantCount})} · {t("{count} options",{count:current.options.length})}</p>
  <p className="small muted">{t("Les pourcentages représentent la part des participants, pas le taux de remplissage.")}</p>
  <label className={styles.search}><Search size={17}/><span className={styles.srOnly}>{t("Rechercher un votant")}</span><input type="search" value={draft} onChange={event=>setDraft(event.target.value)} placeholder={t("Nom ou prénom")} /></label>
  {loading&&<p role="status" className="small muted">{t("Chargement…")}</p>}
  {!loading&&view.error&&<div role="alert"><p>{t("Impossible de charger les votes.")}</p><Button variant="secondary" onClick={()=>setVersion(value=>value+1)}>{t("Réessayer")}</Button></div>}
  {data?.options.map(option=><OptionVoters key={option.id} pollId={current.id} option={option} participants={data.participantCount} revision={revision} search={search}/>)}
 </div>;
}
