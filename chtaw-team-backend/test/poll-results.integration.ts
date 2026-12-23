import "reflect-metadata";
import {Test} from "@nestjs/testing";
import {INestApplication} from "@nestjs/common";
import {ThrottlerStorage} from "@nestjs/throttler";
import request from "supertest";
import {randomUUID} from "node:crypto";
import {hash} from "argon2";
import {PrismaService} from "../src/prisma/prisma.module";
import {configureApp} from "../src/bootstrap";
import {io,Socket} from "socket.io-client";
import {AddressInfo} from "node:net";
type Identity={id:string;token:string};
type Poll={id:string;options:{id:string}[]};
describe("Poll results privacy, pagination and realtime on isolated PostgreSQL",()=>{
 let app:INestApplication,db:PrismaService;
 let admin:Identity,coach:Identity,otherCoach:Identity,student:Identity,outsider:Identity;
 let groups:string[];
 const api=()=>request(app.getHttpServer());
 const auth=(actor:Identity)=>({Authorization:`Bearer ${actor.token}`});
 const create=async(actor=admin,session=false):Promise<Poll> => (await api().post(`/api/v1/groups/${groups[0]}/polls`).set(auth(actor)).send({type:session?"SESSION":"ORDINARY",question:"Poll results",singleChoice:session,options:["A","B"],...(session?{groupIds:groups,capacities:[1,20],startsAt:[new Date(Date.now()+864000000).toISOString(),new Date(Date.now()+900000000).toISOString()]}:{})}).expect(201)).body;
 const vote=(p:Poll,u:Identity,options:string[],replace=false)=>api()[replace?"put":"post"](`/api/v1/polls/${p.id}/votes`).set(auth(u)).send({optionIds:options});
 const results=(p:Poll,u:Identity,query="")=>api().get(`/api/v1/polls/${p.id}/results${query}`).set(auth(u));
  beforeAll(async () => {
    const name = process.env.ISOLATED_TEST_DATABASE;
    if (!name || !/^chtaw_test_[a-f0-9]{12}$/.test(name) || new URL(process.env.TEST_DATABASE_URL!).pathname !== `/${name}`) throw Error("Use the isolated runner.");
    const { AppModule } = await import("../src/app.module");
    const module = await Test.createTestingModule({ imports: [AppModule] }).overrideProvider(ThrottlerStorage)
      .useValue({ increment: async () => ({ totalHits: 1, timeToExpire: 60, isBlocked: false, timeToBlockExpire: 0 }) }).compile();
    app = configureApp(module.createNestApplication({ bodyParser: false, logger: false }));
    await app.listen(0, "127.0.0.1"); db = app.get(PrismaService);
    const password = "Disposable-Calendar-Training-2026!", passwordHash = await hash(password);
    const identity = async (role: "ADMIN" | "COLLABORATOR" | "USER"): Promise<Identity> => {
      const user = await db.user.create({ data: { email: `${randomUUID()}@poll-results.invalid`, passwordHash, role, status: "APPROVED", emailVerified: true,
        firstName: "Calendar", lastName: "Fixture", ...(role === "COLLABORATOR" ? { activatedAt: new Date() } : {}) } });
      const login = await api().post("/api/v1/auth/login").send({ email: user.email, password }).expect(200);
      return { id: user.id, token: login.body.accessToken };
    };
    admin = await identity("ADMIN"); coach = await identity("COLLABORATOR"); otherCoach = await identity("COLLABORATOR"); student = await identity("USER"); outsider = await identity("USER");
    groups = [];
    for (let i = 0; i < 2; i++) {
      const group = await db.group.create({ data: { name: "Calendar group " + i } }); groups.push(group.id);
      await db.groupMember.createMany({ data: [coach, otherCoach, student].map(user => ({ userId: user.id, groupId: group.id })) });
    }
  });
  afterAll(async () => {
    // Do not leave fixture outbox work for unrelated suites sharing this disposable DB.
    if (db && groups) await db.notificationEvent.deleteMany({ where: { message: { groupId: { in: groups } } } });
    await app?.close();
  });


 it("retains creation and definitive ordinary multichoice rules",async()=>{
  await api().post(`/api/v1/groups/${groups[0]}/polls`).set(auth(student)).send({type:"ORDINARY",question:"Denied",options:["a","b"],singleChoice:true}).expect(403);
  await api().post(`/api/v1/groups/${groups[0]}/polls`).set(auth(coach)).send({type:"ORDINARY",question:"Denied",options:["a","b"],singleChoice:true}).expect(403);
  const p=await create();await vote(p,student,p.options.map(o=>o.id)).expect(201);await vote(p,student,[p.options[0]!.id],true).expect(409);
  const summary=(await results(p,admin).expect(200)).body;expect(summary).toMatchObject({participantCount:1,responseCount:2,totalOptions:2});expect(summary.options.map((o:{voteCount:number})=>o.voteCount)).toEqual([1,1]);
  await results(p,student).expect(403);await results(p,otherCoach).expect(403);await results(p,outsider).expect(403);
  const own=(await api().get(`/api/v1/polls/${p.id}`).set(auth(student)).expect(200)).body;
  expect(own).toMatchObject({participantCount:1,responseCount:2,canViewVoters:false});expect(own.votes.map((v:{userId:string})=>v.userId)).toEqual([student.id]);
  const messages=(await api().get(`/api/v1/groups/${groups[0]}/messages`).set(auth(otherCoach)).expect(200)).body;
  const embedded=messages.items.find((m:{poll?:Poll})=>m.poll?.id===p.id).poll;expect(embedded.votes).toEqual([]);expect(embedded.participantCount).toBe(1);
 });
 it("allows only the session creator or admin to inspect names and preserves capacity/change/withdrawal",async()=>{
  const p=await create(coach,true);
  await db.groupMember.create({data:{userId:outsider.id,groupId:groups[0]!}});
  const replies=await Promise.all([vote(p,student,[p.options[0]!.id]),vote(p,outsider,[p.options[0]!.id])]);
  expect(replies.map(reply=>reply.status).sort()).toEqual([201,409]);
  const winner=replies[0]!.status===201?student:outsider;
  await results(p,coach).expect(200);await results(p,admin).expect(200);await results(p,otherCoach).expect(403);
  const named=(await results(p,coach,`?optionId=${p.options[0]!.id}`).expect(200)).body;
  expect(named.items[0].user.id).toBe(winner.id);expect(named.items[0].user).not.toHaveProperty("email");expect(named.items[0].createdAt).toBeTruthy();
  await vote(p,winner,[p.options[1]!.id],true).expect(200);await vote(p,winner,[],true).expect(200);
  expect((await results(p,coach).expect(200)).body.participantCount).toBe(0);
 });
 it("paginates 320 members without duplicates and searches full names",async()=>{
  const p=await create();
  const ids=Array.from({length:320},()=>randomUUID());
  await db.user.createMany({data:ids.map((id,i)=>({id,passwordHash:"!disabled-bulk-fixture",email:`${id}@bulk.invalid`,firstName:i===319?"Nadia":"Member",lastName:i===319?"Ben Ali":String(i),role:"USER",status:"APPROVED",emailVerified:true}))});
  for(const userId of ids){const v=await db.pollVote.create({data:{pollId:p.id,userId}});await db.pollVoteOption.create({data:{pollId:p.id,voteId:v.id,optionId:p.options[0]!.id}});}
  let cursor:string|undefined;const found:string[]=[];
  do{const page=(await results(p,admin,`?optionId=${p.options[0]!.id}&limit=25${cursor?`&cursor=${cursor}`:""}`).expect(200)).body;expect(page.total).toBe(320);expect(page.items.length).toBeLessThanOrEqual(25);found.push(...page.items.map((v:{user:{id:string}})=>v.user.id));cursor=page.nextCursor;}while(cursor);
  expect(new Set(found).size).toBe(320);expect(found).toHaveLength(320);
  const search=(await results(p,admin,`?optionId=${p.options[0]!.id}&search=Nadia%20Ali`).expect(200)).body;expect(search.total).toBe(1);expect(search.items[0].user.firstName).toBe("Nadia");
  await results(p,admin,`?optionId=${randomUUID()}`).expect(404);await results(p,admin,"?limit=101").expect(400);
 });
 it("projects Socket.IO poll events per recipient, not per sender",async()=>{
  const p=await create();const sockets:Socket[]=[];
  const connect=async(user:Identity)=>{const socket=io(`http://127.0.0.1:${(app.getHttpServer().address() as AddressInfo).port}/community`,{auth:{token:user.token},transports:["websocket"],forceNew:true,reconnection:false});sockets.push(socket);await new Promise<void>((resolve,reject)=>{socket.once("session:ready",()=>resolve());socket.once("connect_error",reject);});await socket.timeout(5000).emitWithAck("group:join",{groupId:groups[0]});return socket;};
  try{const owner=await connect(admin),member=await connect(otherCoach);
   const next=(socket:Socket)=>new Promise<unknown>((resolve,reject)=>{const timer=setTimeout(()=>reject(Error("Missing poll event")),5000);socket.once("poll:updated",payload=>{clearTimeout(timer);resolve(payload);});});
   const ownerEvent=next(owner),memberEvent=next(member);await vote(p,student,[p.options[0]!.id]).expect(201);
   const full=await ownerEvent,publicView=await memberEvent;
   expect(JSON.stringify(full)).toContain(student.id);expect(JSON.stringify(publicView)).not.toContain(student.id);
   expect(JSON.stringify(publicView)).toContain('"participantCount":1');
  }finally{sockets.forEach(socket=>socket.disconnect());}
 });
});
