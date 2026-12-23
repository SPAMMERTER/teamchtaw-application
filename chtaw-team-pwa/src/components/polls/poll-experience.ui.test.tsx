import React from "react";
import {afterEach,beforeEach,it,expect,vi} from "vitest";
import {render,screen,fireEvent,waitFor,cleanup,act} from "@testing-library/react";
import {PollCard} from "./poll-card";
import {PollVoteResults} from "../admin/poll-vote-results";
import {pollResultsService} from "@/services/poll-results.service";
import {useCommunity} from "@/stores/community";
import {usePreferences} from "@/stores/preferences";
import type {Poll,User} from "@/types";
const actor:User={id:"author",firstName:"Owner",lastName:"Fixture",email:"owner@example.invalid",role:"ADMIN",status:"APPROVED",bio:"",joinedAt:"2026-01-01"};
const poll:Poll={id:"poll",groupId:"group",authorId:actor.id,type:"ORDINARY",question:"Training preferences",singleChoice:false,options:[{id:"a",label:"Morning"},{id:"b",label:"Evening"}],votes:[]};
const voter=(id:string)=>({id,createdAt:"2026-12-01T10:00:00Z",user:{id,firstName:"Nadia",lastName:id,profilePhotoId:null}});
beforeEach(()=>{usePreferences.setState({language:"fr"});useCommunity.getState().clear();useCommunity.setState({users:[actor],session:{userId:actor.id,mode:"real"},polls:[poll]});vi.spyOn(pollResultsService,"summary").mockResolvedValue({...poll,participantCount:2,responseCount:3,totalOptions:2,options:poll.options.map(o=>({...o,voteCount:2}))});vi.spyOn(pollResultsService,"voters").mockImplementation(async(_id,_option,search,cursor)=>({optionId:"a",total:search?1:2,items:search?[voter("Match")]:cursor?[voter("One"),voter("Two")]:[voter("One")],nextCursor:!search&&!cursor?"cursor":null}));});
afterEach(()=>{cleanup();vi.restoreAllMocks();});
it("opens creator results from the card without casting a vote, paginates and searches",async()=>{
 render(<PollCard poll={poll}/>);fireEvent.click(screen.getByText(poll.question));
 expect(screen.getByRole("dialog")).toBeTruthy();expect(pollResultsService.voters).not.toHaveBeenCalled();
 const option=await screen.findByRole("button",{name:/Morning.*2/});fireEvent.click(option);
 await screen.findByText("Nadia One");fireEvent.click(screen.getByRole("button",{name:"Charger plus"}));await screen.findByText("Nadia Two");expect(screen.getAllByText("Nadia One")).toHaveLength(1);
 fireEvent.change(screen.getByRole("searchbox"),{target:{value:"Nadia"}});await screen.findByText("Nadia Match");expect(pollResultsService.voters).toHaveBeenLastCalledWith("poll","a","Nadia",undefined,expect.any(AbortSignal));
});
it("keeps expanded results live across a store update and ignores duplicate events",async()=>{
 const {rerender}=render(<PollCard poll={poll}/>);fireEvent.click(screen.getByRole("button",{name:"Voir les votes"}));fireEvent.click(await screen.findByRole("button",{name:/Morning.*2/}));await screen.findByText("Nadia One");
 const next={...poll,votes:[{userId:"student",optionIds:["a"]}]};act(()=>useCommunity.setState({polls:[next]}));rerender(<PollCard poll={next}/>);
 await waitFor(()=>expect(pollResultsService.summary).toHaveBeenCalledTimes(2));await waitFor(()=>expect(pollResultsService.voters).toHaveBeenCalledTimes(2));expect(screen.getByRole("button",{name:/Morning.*2/}).getAttribute("aria-expanded")).toBe("true");
 act(()=>useCommunity.setState({polls:[{...next}]}));await new Promise(resolve=>setTimeout(resolve,180));expect(pollResultsService.summary).toHaveBeenCalledTimes(2);
});
it("does not request names for ordinary members or on option selection",()=>{
 useCommunity.setState({users:[{...actor,role:"USER"}],session:{userId:actor.id,mode:"real"}});render(<PollCard poll={{...poll,canViewVoters:false}}/>);fireEvent.click(screen.getByText(poll.question));fireEvent.click(screen.getByRole("button",{name:"Morning"}));expect(screen.queryByRole("dialog")).toBeNull();expect(pollResultsService.summary).not.toHaveBeenCalled();expect(screen.getByRole("button",{name:"Morning"}).getAttribute("aria-pressed")).toBe("true");
});
it("offers retry after a results failure without exposing stale names",async()=>{
 vi.mocked(pollResultsService.summary).mockRejectedValueOnce(Error("offline"));render(<PollCard poll={poll}/>);fireEvent.click(screen.getByRole("button",{name:"Voir les votes"}));await screen.findByRole("alert");fireEvent.click(screen.getByRole("button",{name:"R\u00e9essayer"}));await screen.findByRole("button",{name:/Morning.*2/});
});
it("shows an explicit empty state and separates unique participants from selections",()=>{
 const {rerender}=render(<PollCard poll={poll}/>);expect(screen.getByText("Aucun vote pour le moment.")).toBeTruthy();rerender(<PollCard poll={{...poll,votes:[{userId:"one",optionIds:["a","b"]},{userId:"two",optionIds:["a"]}]}}/>);expect(screen.getByText(/2 participants/)).toBeTruthy();
 expect(screen.getByText(/3 r\u00e9ponses s\u00e9lectionn\u00e9es/)).toBeTruthy();expect(screen.getByText("2 \u00b7 100%")).toBeTruthy();expect(screen.getByText("1 \u00b7 50%")).toBeTruthy();
});

it("submits ordinary multiple answers and prevents further votes after closure",async()=>{
 const original=useCommunity.getState().vote,vote=vi.fn().mockResolvedValue(undefined);useCommunity.setState({vote,users:[{...actor,role:"USER"}]});
 try{const {rerender}=render(<PollCard poll={poll}/>);for(const name of ["Morning","Evening"])fireEvent.click(screen.getByRole("button",{name}));fireEvent.click(screen.getByRole("button",{name:"Confirmer le vote"}));await waitFor(()=>expect(vote).toHaveBeenCalledWith("poll",["a","b"],false));
 rerender(<PollCard poll={{...poll,status:"CLOSED"}}/>);expect(screen.getByRole("button",{name:"Morning"}).hasAttribute("disabled")).toBe(true);expect(screen.queryByRole("button",{name:"Confirmer le vote"})).toBeNull();
 }finally{useCommunity.setState({vote:original});}
});
it("renders empty voter lists explicitly",async()=>{
 vi.mocked(pollResultsService.voters).mockResolvedValue({optionId:"a",items:[],total:0,nextCursor:null});render(<PollCard poll={poll}/>);fireEvent.click(screen.getByRole("button",{name:"Voir les votes"}));fireEvent.click(await screen.findByRole("button",{name:/Morning.*2/}));expect(await screen.findByText("Aucun vote pour ce choix.")).toBeTruthy();
});

it("keeps aggregate results available without exposing names in the existing management view",()=>{
 useCommunity.setState({users:[{...actor,role:"COLLABORATOR",id:"other"}],session:{userId:"other",mode:"real"}});
 render(<PollVoteResults poll={{...poll,participantCount:100,options:poll.options.map(o=>({...o,voteCount:75})),canViewVoters:false}}/>);
 expect(screen.getByText("100 participants uniques")).toBeTruthy();expect(screen.getAllByText("75 \u00b7 75%")).toHaveLength(2);expect(screen.queryByText(actor.email)).toBeNull();expect(pollResultsService.summary).not.toHaveBeenCalled();
});
