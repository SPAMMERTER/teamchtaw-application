"use client";
import { useRef,useState } from "react";
import { CalendarPlus,ChartNoAxesColumn } from "lucide-react";
import { Modal } from "../ui/dialog";
import { useCopy } from "@/lib/i18n";
import styles from "./poll-dialog.module.css";
export function PollCreationMenu({role,onChoose}:{role:"ADMIN"|"COLLABORATOR";onChoose:(kind:"poll"|"session")=>void}) {
 const {t}=useCopy(),button=useRef<HTMLButtonElement>(null),launching=useRef(false);
 const [open,setOpen]=useState(false),[position,setPosition]=useState({left:12,bottom:80});
 const choose=(kind:"poll"|"session")=>{launching.current=true;setOpen(false);onChoose(kind);};
 return <><button ref={button} type="button" className="icon-button" title={t("Créer un sondage")} aria-label={t("Créer un sondage")} aria-haspopup="dialog" aria-expanded={open} onClick={()=>{
  const rect=button.current!.getBoundingClientRect();launching.current=false;setPosition({left:Math.max(12,Math.min(rect.left,innerWidth-342)),bottom:innerHeight-rect.top+8});setOpen(true);
 }}><ChartNoAxesColumn size={21}/></button>
 <Modal open={open} title={t("Créer un sondage")} onClose={()=>setOpen(false)} className={`${styles.sheet} ${styles.menu}`} overlayClassName={styles.menuOverlay} contentRef={node=>{if(node){node.style.setProperty("--poll-menu-left",`${position.left}px`);node.style.setProperty("--poll-menu-bottom",`${position.bottom}px`);}}} onCloseAutoFocus={event=>{event.preventDefault();if(!launching.current)button.current?.focus();}}>
  <div className={styles.choices}>
   {role==="ADMIN"&&<button type="button" className={styles.choice} onClick={()=>choose("poll")}><ChartNoAxesColumn size={25}/><span><strong>{t("Sondage classique")}</strong><small>{t("Poser une question aux membres du groupe.")}</small></span></button>}
   <button type="button" className={styles.choice} onClick={()=>choose("session")}><CalendarPlus size={25}/><span><strong>{t("Sondage de séance")}</strong><small>{t("Organiser une séance avec plusieurs créneaux.")}</small></span></button>
  </div>
 </Modal></>;
}
