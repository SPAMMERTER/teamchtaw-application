import { calendarPhase } from "../src/polls/calendar-phase";
const slots=[{startsAt:new Date("2026-12-05T16:30:00Z"),endsAt:new Date("2026-12-05T18:00:00Z")},{startsAt:new Date("2026-12-06T16:30:00Z"),endsAt:new Date("2026-12-06T18:00:00Z")}];
it.each([["2026-12-05T16:29:59Z","UPCOMING"],["2026-12-05T16:30:00Z","IN_PROGRESS"],["2026-12-05T18:00:00Z","UPCOMING"],["2026-12-06T18:00:00Z","PAST"]])("derives %s as %s across all slots",(now,phase)=>expect(calendarPhase(false,slots,Date.parse(now!))).toBe(phase));
it("fixes the reported past slot without a business-state mutation",()=>expect(calendarPhase(false,[slots[0]!],Date.parse("2026-12-06T08:00:00Z"))).toBe("PAST"));
it("preserves cancellation and uses the established legacy end fallback",()=>{
 expect(calendarPhase(true,slots,0)).toBe("CANCELLED");expect(calendarPhase(false,[],0)).toBeNull();
 expect(calendarPhase(false,[{startsAt:new Date("2026-12-05T23:00:00Z"),endsAt:null}],Date.parse("2026-12-06T00:30:00Z"))).toBe("PAST");
});
