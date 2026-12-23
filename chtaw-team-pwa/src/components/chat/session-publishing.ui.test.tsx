import React from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { ChatScreen } from "./chat-screen";
import { useCommunity } from "@/stores/community";
import { usePreferences } from "@/stores/preferences";
import { attendanceService } from "@/services/attendance.service";
import type { User, Poll } from "@/types";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
const actions = { sync: useCommunity.getState().sync, loadHistory: useCommunity.getState().loadHistory };
const actor: User = { id: "organizer", firstName: "Team", lastName: "Coach", email: "coach@example.invalid", role: "ADMIN", status: "APPROVED", joinedAt: "2026-01-01T00:00:00Z", bio: "" };

beforeEach(() => {
  usePreferences.setState({ language: "fr" });
  useCommunity.getState().clear();
  useCommunity.setState({ users: [actor], session: { userId: actor.id, mode: "real" },
    groups: ["general", "private"].map((id) => ({ id, name: id, description: "", isGeneral: id === "general", color: "#be9af5", memberIds: [actor.id] })),
    sync: vi.fn().mockResolvedValue(undefined), loadHistory: vi.fn().mockResolvedValue(undefined) });
  HTMLElement.prototype.scrollIntoView = vi.fn();
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); useCommunity.setState(actions); });

it.each([
  ["ADMIN", "general"], ["ADMIN", "private"],
  ["COLLABORATOR", "general"], ["COLLABORATOR", "private"],
] as const)("publishes a session from %s's %s conversation into that group", async (role, groupId) => {
  useCommunity.setState({ users: [{ ...actor, role }] });
  const saved: Poll = { id: "session", groupId, authorId: actor.id, question: "Séance du groupe", type: "SESSION", singleChoice: true, options: [], votes: [] };
  const create = vi.spyOn(attendanceService, "create").mockResolvedValue(saved);
  render(<ChatScreen groupId={groupId} />);
  fireEvent.click(screen.getByRole("button", { name: "Créer un sondage" }));
  expect(!!screen.queryByRole("button", { name: /Sondage classique/ })).toBe(role === "ADMIN");
  fireEvent.click(screen.getByRole("button", { name: /Sondage de séance/ }));
  const dialog = within(screen.getByRole("dialog", { name: "Créer un sondage de séance" }));
  expect(dialog.getByRole("checkbox", { name: groupId })).toHaveProperty("checked", true);
  expect(dialog.getByRole("checkbox", { name: groupId }).hasAttribute("disabled")).toBe(true);
  fireEvent.change(dialog.getByLabelText("Titre"), { target: { value: saved.question } });
  fireEvent.change(dialog.getByLabelText("Date et heure"), { target: { value: "2099-01-02T10:00" } });
  fireEvent.change(dialog.getByLabelText("Nombre maximal de participants"), { target: { value: "10" } });
  fireEvent.click(dialog.getByRole("button", { name: "Publier le sondage de séance" }));
  await waitFor(() => expect(create).toHaveBeenCalledWith(groupId, expect.objectContaining({ type: "SESSION", question: saved.question, singleChoice: true, mandatoryAttendance: false, capacities: [10], startsAt: ["2099-01-02T09:00:00.000Z"], options: ["Horaire 1"] })));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(useCommunity.getState().polls).toContainEqual(saved);
  expect(useCommunity.getState().sync).toHaveBeenCalled();
});

it("hides session and ordinary poll creation for a member", () => {
  useCommunity.setState({ users: [{ ...actor, role: "USER" }] });
  render(<ChatScreen groupId="general" />);
  expect(screen.queryByRole("button", { name: "Créer un sondage de séance" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Créer un sondage" })).toBeNull();
});

it("reuses the ordinary creation form from the unified menu",async()=>{
 const original=useCommunity.getState().publishPoll;
 const publish=vi.fn().mockResolvedValue(undefined);useCommunity.setState({publishPoll:publish});
 try{render(<ChatScreen groupId="general"/>);fireEvent.click(screen.getByRole("button",{name:"Cr\u00e9er un sondage"}));fireEvent.click(screen.getByRole("button",{name:/Sondage classique/}));
 const form=within(screen.getByRole("dialog",{name:"Cr\u00e9er un sondage"}));
 fireEvent.change(form.getByLabelText("Votre question"),{target:{value:"Quel cours pr\u00e9f\u00e9rez-vous ?"}});
 const fields=form.getAllByRole("textbox");fireEvent.change(fields[1],{target:{value:"Danse"}});fireEvent.change(fields[2],{target:{value:"Fitness"}});
 fireEvent.click(form.getByRole("checkbox",{name:"Une seule r\u00e9ponse par participation"}));fireEvent.click(form.getByRole("button",{name:"Publier le sondage"}));
 await waitFor(()=>expect(publish).toHaveBeenCalledWith(expect.objectContaining({groupId:"general",singleChoice:false,options:[{id:"0",label:"Danse"},{id:"1",label:"Fitness"}]})));
 await waitFor(()=>expect(screen.queryByRole("dialog")).toBeNull());
 }finally{useCommunity.setState({publishPoll:original});}
});
