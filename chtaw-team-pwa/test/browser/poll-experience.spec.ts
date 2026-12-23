import {test,expect} from "@playwright/test";
import {fixture} from "./fixtures";
import type {Poll} from "../../src/types";
for(const role of ["ADMIN","COLLABORATOR","USER"] as const)for(const theme of ["light","dark"]){
 test(`${role} cards, creation, protected results ${theme}`,async({page},info)=>{
  const en=theme==="dark";await fixture(page,role,theme,en?"en":"fr");
  await page.addInitScript(()=>Object.defineProperty(navigator,"standalone",{configurable:true,value:true}));
  const group={id:"fixture-group",name:"Team Training",description:"",color:"#be9af5",isGeneral:true,memberIds:["fixture-account"]};
  const ordinary:Poll={id:"ordinary",groupId:group.id,authorId:role==="ADMIN"?"fixture-account":"another-admin",question:"Which training would you prefer next month?",singleChoice:false,type:"ORDINARY",status:"OPEN",participantCount:320,responseCount:480,canViewVoters:role==="ADMIN",options:[{id:"a",label:"Morning training",voteCount:240},{id:"b",label:"Evening training",voteCount:240}],votes:[]};
  const session:Poll={...ordinary,id:"session",authorId:role!=="USER"?"fixture-account":"organizer",question:"Shared weekend training",type:"SESSION",singleChoice:true,participantCount:20,responseCount:20,canViewVoters:role!=="USER",groups:[{id:group.id,name:group.name},{id:"second",name:"Second group"}],options:[{id:"s1",label:"Saturday morning training",capacity:20,voteCount:20,startsAt:"2099-01-03T09:00:00Z",endsAt:"2099-01-03T10:30:00Z"},{id:"s2",label:"Sunday morning training",capacity:20,voteCount:0,startsAt:"2099-01-04T09:00:00Z",endsAt:"2099-01-04T10:30:00Z"}]};
  const polls=[ordinary,session];let resultRequests=0;
  await page.route("**/api/v1/groups",route=>route.fulfill({json:[group]}));
  await page.route("**/api/v1/polls?*",route=>route.fulfill({json:{items:polls,nextCursor:null}}));
  await page.route("**/api/v1/groups/**",route=>{const url=new URL(route.request().url());return route.fulfill({json:url.pathname.endsWith("/messages")?{items:polls.map((poll,i)=>({id:`m${i}`,groupId:group.id,authorId:poll.authorId,kind:"poll",pollId:poll.id,poll,text:"",createdAt:"2026-12-06T10:00:00Z"})),nextCursor:null}:{...group,members:[]}});});
  await page.route("**/api/v1/polls/*/results*",route=>{resultRequests++;const url=new URL(route.request().url()),p=polls.find(p=>url.pathname.includes(p.id))!;const search=url.searchParams.get("search"),cursor=url.searchParams.get("cursor");return route.fulfill({json:url.searchParams.has("optionId")?{optionId:url.searchParams.get("optionId"),total:search?1:320,items:Array.from({length:search?1:25},(_,i)=>({id:`v${i}`,user:{id:`u${cursor?i+25:i}`,firstName:search?"Nadia":"Member",lastName:search?"Ben Ali":String(cursor?i+25:i),profilePhotoId:null},createdAt:"2026-12-06T10:00:00Z"})),nextCursor:search||cursor?null:"next-page"}:{...p,totalOptions:p.options.length}});});
  await page.goto("/app/groups/fixture-group");await expect(page.locator(".poll-card")).toHaveCount(2);
  const card=page.locator(".poll-card").filter({has:page.getByRole("heading",{name:session.question})});
  await expect(card).toContainText(en?"Full":"Complet");await expect(card).toContainText("100%");await card.scrollIntoViewIfNeeded();await page.screenshot({path:info.outputPath("cards.png")});
  expect(await page.locator(".messages").evaluate(node=>node.scrollWidth-node.clientWidth)).toBeLessThanOrEqual(1);
  if(role!=="USER"){
   await page.getByRole("button",{name:en?"Create a poll":"Cr\u00e9er un sondage",exact:true}).click();
   const menu=page.getByRole("dialog");await expect(menu.getByRole("button",{name:en?/Session poll/:/Sondage de s\u00e9ance/})).toBeVisible();await expect(menu.getByRole("button",{name:en?/Ordinary poll/:/Sondage classique/})).toHaveCount(role==="ADMIN"?1:0);
   const rect=await menu.boundingBox();expect(rect!.x).toBeGreaterThanOrEqual(0);expect(rect!.x+rect!.width).toBeLessThanOrEqual(page.viewportSize()!.width+1);await page.screenshot({path:info.outputPath("creation-menu.png")});
   await menu.getByRole("button",{name:en?/Session poll/:/Sondage de s\u00e9ance/}).click();await expect(page.getByRole("dialog")).toContainText(en?"Title":"Titre");await page.getByRole("button",{name:en?"Close":"Fermer",exact:true}).click();
   await card.getByRole("button",{name:en?"View votes":"Voir les votes"}).click();const results=page.getByRole("dialog");await expect(results).toContainText(session.question);await results.getByRole("button",{name:/Saturday morning training/}).click();await expect(results.getByText("Member 0",{exact:true})).toBeVisible();await results.getByRole("button",{name:en?"Load more":"Charger plus"}).click();await expect(results.getByText("Member 25",{exact:true})).toBeVisible();
   await results.getByRole("searchbox").fill("Nadia");await expect(results.getByText("Nadia Ben Ali")).toBeVisible();expect(await results.getByRole("searchbox").evaluate(node=>getComputedStyle(node).fontSize)).toBe("16px");await page.screenshot({path:info.outputPath("results.png")});
   expect(await results.evaluate(node=>node.scrollWidth-node.clientWidth)).toBeLessThanOrEqual(1);
  }else{await expect(page.getByRole("button",{name:en?"View votes":"Voir les votes"})).toHaveCount(0);await expect(page.getByRole("button",{name:en?"Create a poll":"Cr\u00e9er un sondage"})).toHaveCount(0);expect(resultRequests).toBe(0);}
 });
}
