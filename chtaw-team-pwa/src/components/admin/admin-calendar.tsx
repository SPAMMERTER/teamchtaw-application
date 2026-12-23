"use client";
import { PersonalCalendar } from "../personal-calendar";
export function AdminCalendar({ initialWeek = "" }: { initialWeek?: string }) { return <PersonalCalendar initialWeek={initialWeek} />; }
