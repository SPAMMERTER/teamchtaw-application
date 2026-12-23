import { expect,it } from "vitest";
import { calendarEntriesByDay,calendarEntryPhase } from "./calendar-day-entries";
import type { SessionCalendarEntry } from "@/services/calendar.service";
const slot=(id:string,start:string,end?:string)=>({id,label:id,startsAt:start,endsAt:end??null});
const entry=(slots:SessionCalendarEntry["slots"],status:SessionCalendarEntry["status"]="UPCOMING"):SessionCalendarEntry=>({id:"entry",sessionId:"session",userId:"coach",selectedSlotId:null,status,title:"Session",description:"",organizer:{id:"coach",firstName:"Coach",lastName:"Test"},groups:[{id:"one",name:"One"},{id:"two",name:"Two"}],slots});
it("fixes the reported 5 December session independently of saved UPCOMING state",()=>{
 const saved=entry([slot("past","2026-12-05T16:30:00Z","2026-12-05T18:00:00Z")]);
 expect(calendarEntryPhase(saved,Date.parse("2026-12-06T08:00:00Z"))).toBe("PAST");expect(saved.status).toBe("UPCOMING");
});
it("uses inclusive starts, exclusive ends, all slots and cancellation priority",()=>{
 const rows=entry([slot("first","2026-12-05T16:30:00Z","2026-12-05T18:00:00Z"),slot("last","2026-12-06T16:30:00Z","2026-12-06T18:00:00Z")]);
 for(const [now,phase] of [["2026-12-05T16:29:59Z","UPCOMING"],["2026-12-05T16:30:00Z","IN_PROGRESS"],["2026-12-05T18:00:00Z","UPCOMING"],["2026-12-06T18:00:00Z","PAST"]])expect(calendarEntryPhase(rows,Date.parse(now!))).toBe(phase);
 expect(calendarEntryPhase({...rows,status:"CANCELLED"},Date.parse("2026-12-04"))).toBe("CANCELLED");
 expect(calendarEntryPhase({...rows,status:"COMPLETED"},Date.parse("2026-12-04"))).toBe("UPCOMING");
});
it("groups unique sessions by Tunis start day, projects only matching slots and honors shared groups",()=>{
 const saved=entry([slot("nov","2026-11-30T22:59:00Z"),slot("dec","2026-11-30T23:00:00Z"),slot("second","2026-12-01T09:00:00Z"),slot("invalid","bad")]);
 const original=structuredClone(saved),days=calendarEntriesByDay([saved,saved],"two");
 expect(days.get("2026-11-30")?.[0]?.slots.map(s=>s.id)).toEqual(["nov"]);
 expect(days.get("2026-12-01")).toHaveLength(1);expect(days.get("2026-12-01")?.[0]?.slots.map(s=>s.id)).toEqual(["dec","second"]);
 expect(calendarEntriesByDay([saved],"forbidden").size).toBe(0);expect(saved).toEqual(original);
});
it("uses the existing 90-minute fallback and retains unknown dates honestly",()=>{
 expect(calendarEntryPhase(entry([slot("legacy","2026-12-05T23:00:00Z")]),Date.parse("2026-12-06T00:30:00Z"))).toBe("PAST");
 expect(calendarEntryPhase(entry([slot("bad","bad")]),Date.now())).toBeNull();
});
