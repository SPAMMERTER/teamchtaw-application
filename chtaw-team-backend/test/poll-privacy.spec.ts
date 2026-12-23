import { pollAudiencePayload } from "../src/polls/poll-privacy";
const poll = () => ({authorId:"author",question:"Choose",singleChoice:false,options:[{id:"a"},{id:"b"}],votes:[{userId:"one",optionIds:["a","b","a"]},{userId:"two",optionIds:["a"]}],participationLockedUserIds:["one","two"]});
describe("Poll transport privacy",()=>{
 it("publishes aggregate counts, unique participation and only the viewer's own selection",()=>{
  const original=poll(),result=pollAudiencePayload({items:[{poll:original}]},{id:"one",role:"USER"}) as {items:{poll:ReturnType<typeof poll>}[]};
  expect(result.items[0]!.poll).toMatchObject({participantCount:2,responseCount:3,canViewVoters:false,options:[{id:"a",voteCount:2},{id:"b",voteCount:1}],votes:[original.votes[0]],participationLockedUserIds:["one"]});
  expect(original.votes).toHaveLength(2);expect(original.options[0]).not.toHaveProperty("voteCount");
 });
 it.each([{id:"admin",role:"ADMIN"},{id:"author",role:"COLLABORATOR"}])("retains authorized organizer results for %s",viewer=>{
  expect(pollAudiencePayload(poll(),viewer)).toMatchObject({canViewVoters:true,votes:poll().votes});
 });
 it("does not expose other members or locks to foreign organizers",()=>{
  expect(pollAudiencePayload(poll(),{id:"foreign",role:"COLLABORATOR"})).toMatchObject({canViewVoters:false,votes:[],participationLockedUserIds:[]});
 });
 it("does not grant organizer privileges to a demoted author",()=>{expect(pollAudiencePayload(poll(),{id:"author",role:"USER"})).toMatchObject({canViewVoters:false,votes:[]});});
 it("is idempotent and preserves aggregate counts after redaction",()=>{
  const viewer={id:"one",role:"USER"},once=pollAudiencePayload(poll(),viewer);
  expect(pollAudiencePayload(once,viewer)).toEqual(once);
 });
 it("keeps named data private for anonymous payloads, even for administrators",()=>{
  expect(pollAudiencePayload({...poll(),anonymous:true},{id:"admin",role:"ADMIN"})).toMatchObject({canViewVoters:false,votes:[]});
 });
 it("preserves nonplain payloads",()=>{
  const date=new Date(),buffer=Buffer.from("test");expect(pollAudiencePayload(date)).toBe(date);expect(pollAudiencePayload(buffer)).toBe(buffer);
 });
 it("handles empty votes without invented percentages or identities",()=>{
  expect(pollAudiencePayload({...poll(),votes:[]})).toMatchObject({participantCount:0,responseCount:0,votes:[],options:[{voteCount:0},{voteCount:0}]});
 });
});
