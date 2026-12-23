import {it,expect} from "vitest";
import {pollStatistics,canReadPollVoters} from "./poll-statistics";
import type {Poll} from "@/types";
const poll:Poll={id:"p",groupId:"g",authorId:"author",question:"Choose",type:"ORDINARY",singleChoice:false,options:[{id:"a",label:"A"},{id:"b",label:"B"}],votes:[{userId:"one",optionIds:["a","b","a"]},{userId:"two",optionIds:["a"]}]};
it("counts unique members separately from multiple responses",()=>{expect(pollStatistics(poll)).toMatchObject({participantCount:2,responseCount:3,choices:[{count:2,percent:100},{count:1,percent:50}]});});
it("uses public aggregates when other identities are redacted",()=>{expect(pollStatistics({...poll,participantCount:100,responseCount:150,votes:[],options:poll.options.map(o=>({...o,voteCount:75}))})).toMatchObject({participantCount:100,responseCount:150,choices:[{percent:75},{percent:75}]});});
it("has a truthful empty state",()=>{expect(pollStatistics({...poll,votes:[]})).toMatchObject({participantCount:0,responseCount:0,choices:[{percent:0},{percent:0}]});});
it("restricts names to the admin or authorized creator",()=>{expect(canReadPollVoters(poll,{id:"admin",role:"ADMIN"})).toBe(true);expect(canReadPollVoters(poll,{id:"author",role:"COLLABORATOR"})).toBe(true);for(const role of ["USER","COLLABORATOR"] as const)expect(canReadPollVoters(poll,{id:"other",role})).toBe(false);expect(canReadPollVoters({...poll,canViewVoters:false},{id:"admin",role:"ADMIN"})).toBe(false);expect(canReadPollVoters({...poll,anonymous:true},{id:"admin",role:"ADMIN"})).toBe(false);});
